import { LISTING_VALIDITY_DAYS, PROPERTY_STATUS as S } from '../config/property.js';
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
//   approved / paused ──mark_sold──▶ sold          any ──remove (admin)──▶ removed
//   editing an approved/paused listing ──▶ submitted (re-review, FR-048)

const ACTIONS = {
  // Owner / agent actions
  submit: { from: [S.DRAFT, S.CHANGES_REQUESTED], to: S.SUBMITTED, label: 'submit' },
  pause: { from: [S.APPROVED], to: S.PAUSED, label: 'pause' },
  resume: { from: [S.PAUSED], to: S.APPROVED, label: 'resume' },
  mark_sold: { from: [S.APPROVED, S.PAUSED], to: S.SOLD, label: 'mark as sold' },

  // Moderator actions
  start_review: { from: [S.SUBMITTED], to: S.UNDER_REVIEW, label: 'start reviewing' },
  approve: { from: [S.SUBMITTED, S.UNDER_REVIEW], to: S.APPROVED, label: 'approve' },
  reject: { from: [S.SUBMITTED, S.UNDER_REVIEW], to: S.REJECTED, label: 'reject' },
  request_changes: { from: [S.SUBMITTED, S.UNDER_REVIEW], to: S.CHANGES_REQUESTED, label: 'request changes to' },
  admin_pause: { from: [S.APPROVED], to: S.PAUSED, label: 'pause' },
  remove: { from: Object.values(S).filter((s) => s !== S.REMOVED), to: S.REMOVED, label: 'remove' },
};

export const OWNER_ACTIONS = ['submit', 'pause', 'resume', 'mark_sold'];
export const MODERATOR_ACTIONS = ['start_review', 'approve', 'reject', 'request_changes', 'pause', 'remove'];
export const REASON_REQUIRED = ['reject', 'request_changes', 'pause', 'remove']; // FR-064

// Statuses in which the owner may edit. Submitted/under review are locked so the
// moderator reviews exactly what the owner sent. Sold/rejected/removed are final.
export const EDITABLE_STATUSES = [S.DRAFT, S.CHANGES_REQUESTED, S.APPROVED, S.PAUSED];
const LIVE_STATUSES = [S.APPROVED, S.PAUSED];

const addDays = (date, days) => new Date(date.getTime() + days * 24 * 60 * 60 * 1000);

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

  property.status = rule.to;
  return { from, to: rule.to };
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
