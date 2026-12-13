import { LISTING_VALIDITY_DAYS, PROPERTY_STATUS as S, RENEWAL_WINDOW_DAYS } from '../config/property.js';
import AppError from '../utils/AppError.js';

// The listing lifecycle as a state machine (BRD 8.2, 8.3).
//
// Every status change in the app goes through applyAction(). Each action lists
// the statuses it may start from, so impossible jumps such as "approve a draft"
// or "resubmit a rejected listing" are refused in one place instead of being
// re-checked (or forgotten) in every controller.
//
//   draft ──submit──▶ submitted ──start_review──▶ under_review
//                        │                            │
//                        ├──────── approve ───────────┼──▶ approved ⇄ paused
//                        ├──── request_changes ───────┼──▶ changes_requested ──submit──▶ submitted
//                        └──────── reject ────────────┴──▶ rejected (final)
//   approved / paused / expired ──mark_sold──▶ sold          any ──remove (admin)──▶ removed
//   any unfinished listing ──lister closes their account──▶ withdrawn (see accountClosure.service.js)
//   approved / paused ──expire (system, after expiresAt)──▶ expired ──renew──▶ approved
//   editing an approved/paused listing ──▶ submitted (re-review, FR-048)
//
// `to` is usually a status. For renew it is a function of the current status:
// renewing a live or paused listing only extends it, renewing an expired one
// puts it back on the site.

const ACTIONS = {
  // Owner / agent actions
  submit: { from: [S.DRAFT, S.CHANGES_REQUESTED], to: S.SUBMITTED, label: 'submit' },
  pause: { from: [S.APPROVED], to: S.PAUSED, label: 'pause' },
  resume: { from: [S.PAUSED], to: S.APPROVED, label: 'resume' },
  mark_sold: { from: [S.APPROVED, S.PAUSED, S.EXPIRED], to: S.SOLD, label: 'mark as sold' },
  renew: {
    from: [S.APPROVED, S.PAUSED, S.EXPIRED],
    to: (from) => (from === S.EXPIRED ? S.APPROVED : from),
    label: 'renew',
  },

  // Done by the scheduled expiry job (services/expiryJob.js), never by a person.
  expire: { from: [S.APPROVED, S.PAUSED], to: S.EXPIRED, label: 'expire' },

  // Moderator actions
  start_review: { from: [S.SUBMITTED], to: S.UNDER_REVIEW, label: 'start reviewing' },
  approve: { from: [S.SUBMITTED, S.UNDER_REVIEW], to: S.APPROVED, label: 'approve' },
  reject: { from: [S.SUBMITTED, S.UNDER_REVIEW], to: S.REJECTED, label: 'reject' },
  request_changes: { from: [S.SUBMITTED, S.UNDER_REVIEW], to: S.CHANGES_REQUESTED, label: 'request changes to' },
  admin_pause: { from: [S.APPROVED], to: S.PAUSED, label: 'pause' },
  remove: { from: Object.values(S).filter((s) => s !== S.REMOVED && s !== S.WITHDRAWN), to: S.REMOVED, label: 'remove' },
};

export const OWNER_ACTIONS = ['submit', 'pause', 'resume', 'mark_sold', 'renew'];
export const MODERATOR_ACTIONS = ['start_review', 'approve', 'reject', 'request_changes', 'pause', 'remove'];
export const REASON_REQUIRED = ['reject', 'request_changes', 'pause', 'remove']; // FR-064

// Statuses in which the owner may edit. Submitted/under review are locked so the
// moderator reviews exactly what the owner sent. Sold/rejected/removed are final.
export const EDITABLE_STATUSES = [S.DRAFT, S.CHANGES_REQUESTED, S.APPROVED, S.PAUSED];
const LIVE_STATUSES = [S.APPROVED, S.PAUSED];

const addDays = (date, days) => new Date(date.getTime() + days * 24 * 60 * 60 * 1000);

// Has the listing's validity period ended? (A listing with no expiry date has
// never been approved, so it cannot have expired.)
export const isPastExpiry = (property, now = new Date()) => Boolean(property.expiresAt) && property.expiresAt <= now;

// May the owner renew now? From RENEWAL_WINDOW_DAYS before expiry onwards.
export const canRenewYet = (property, now = new Date()) =>
  Boolean(property.expiresAt) && property.expiresAt <= addDays(now, RENEWAL_WINDOW_DAYS);

/**
 * Changes property.status according to `action`, with its side effects.
 * Does not save: the caller saves, so the change and any edits are stored together.
 * Returns { from, to } for audit logging.
 */
export function applyAction(property, action, { reason, now = new Date() } = {}) {
  const rule = ACTIONS[action];
  const from = property.status;

  if (!rule.from.includes(from)) {
    throw new AppError(409, 'INVALID_STATUS', `Cannot ${rule.label} a listing that is ${from.replace('_', ' ')}.`);
  }

  switch (action) {
    case 'submit': {
      const missing = property.missingFieldsForSubmit();
      if (missing.length) {
        throw new AppError(
          400,
          'INCOMPLETE_LISTING',
          'Please complete the listing before submitting.',
          missing.map((field) => ({ field, message: 'Required before submission' })),
        );
      }
      property.moderation.submittedAt = now;
      break;
    }
    case 'pause':
      property.pausedBy = 'owner';
      break;
    case 'resume':
      // An owner may not undo a pause imposed by a moderator.
      if (property.pausedBy === 'admin') {
        throw new AppError(403, 'PAUSED_BY_ADMIN', 'This listing was paused by EstateHub. Please contact support.');
      }
      // Resuming after the expiry date would show "Live" for a listing the
      // public cannot see. Renewing first gives it a new validity period.
      if (isPastExpiry(property, now)) {
        throw new AppError(409, 'LISTING_EXPIRED', 'This listing has passed its expiry date. Renew it to put it back on the site.');
      }
      property.pausedBy = undefined;
      break;
    case 'renew':
      // A moderator's pause stands until EstateHub lifts it; renewing must not get round it.
      if (property.pausedBy === 'admin') {
        throw new AppError(403, 'PAUSED_BY_ADMIN', 'This listing was paused by EstateHub. Please contact support.');
      }
      if (!canRenewYet(property, now)) {
        throw new AppError(
          409,
          'RENEWAL_TOO_EARLY',
          `A listing can be renewed from ${RENEWAL_WINDOW_DAYS} days before it expires.`,
        );
      }
      // Add a full period to whatever is left, or start a new one from today.
      property.expiresAt = addDays(isPastExpiry(property, now) ? now : property.expiresAt, LISTING_VALIDITY_DAYS);
      break;
    case 'expire':
      // The job never expires a listing a moderator paused (see expiryJob.js),
      // but refuse here too, so the rule holds whoever calls this.
      if (property.pausedBy === 'admin') {
        throw new AppError(409, 'INVALID_STATUS', 'A listing paused by EstateHub is not expired automatically.');
      }
      if (!isPastExpiry(property, now)) {
        throw new AppError(409, 'INVALID_STATUS', 'This listing has not reached its expiry date.');
      }
      property.pausedBy = undefined;
      break;
    case 'approve':
      property.publishedAt ??= now;
      // A new approval starts the validity period; re-approving an edit of a
      // still-valid listing keeps its existing expiry date.
      if (!property.expiresAt || property.expiresAt <= now) property.expiresAt = addDays(now, LISTING_VALIDITY_DAYS);
      property.pausedBy = undefined;
      break;
    case 'admin_pause':
      property.pausedBy = 'admin';
      break;
    default:
      break;
  }

  if (['approve', 'reject', 'request_changes', 'admin_pause', 'remove'].includes(action)) {
    property.moderation.lastAction = action === 'admin_pause' ? 'pause' : action;
    property.moderation.reason = reason;
    property.moderation.decidedAt = now;
  }

  const to = typeof rule.to === 'function' ? rule.to(from) : rule.to;
  property.status = to;
  return { from, to };
}

export const isLive = (property) => LIVE_STATUSES.includes(property.status);

export function assertEditable(property) {
  if (!EDITABLE_STATUSES.includes(property.status)) {
    throw new AppError(409, 'INVALID_STATUS', `A listing that is ${property.status.replace('_', ' ')} cannot be edited.`);
  }
}

// Called when an owner adds or changes content (text, specs, new photos).
// Doing so on a live listing sends it back to moderation, so unreviewed content
// never appears publicly (FR-048). Reordering or deleting already-reviewed
// photos adds nothing new, so those only call assertEditable().
export function onOwnerEdit(property, now = new Date()) {
  assertEditable(property);
  if (isLive(property)) {
    property.status = S.SUBMITTED;
    property.pausedBy = undefined;
    property.moderation.submittedAt = now;
  }
}
