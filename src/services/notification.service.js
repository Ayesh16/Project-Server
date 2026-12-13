import Notification from '../models/Notification.js';
import User, { USER_STATUS } from '../models/User.js';
import env from '../config/env.js';
import { sendEmailInBackground } from './email.service.js';
import { notificationEmail } from '../emails/templates.js';

// One function for "tell this user something": notify(userOrId, message).
//
//   1. saves an in-app notification (the bell on the website), always;
//   2. emails the same message, unless the user turned emails off in their
//      profile, or the account is no longer active.
//
// Callers describe WHAT happened (title, body, link); this file decides HOW the
// user hears about it. Adding SMS or WhatsApp later means changing only this file.
//
// A notification must never undo or fail the action that caused it: by the time
// we notify, the moderator's decision or the buyer's enquiry is already saved.
// So errors here are logged, not thrown.

export async function notify(userOrId, { type, title, body, link, linkLabel }) {
  try {
    const user =
      userOrId instanceof User ? userOrId : await User.findById(userOrId).select('name email status emailNotifications');
    // A closed account gets nothing, not even an in-app notification: nobody
    // can read it, and keeping new messages would undo the account's erasure.
    if (!user || user.status === USER_STATUS.CLOSED) return;

    await Notification.create({ user: user._id, type, title, body, link });

    if (user.status === USER_STATUS.ACTIVE && user.emailNotifications !== false) {
      sendEmailInBackground({
        to: user.email,
        ...notificationEmail({
          name: user.name,
          title,
          body,
          link: link && `${env.customerWebUrl}${link}`,
          linkLabel,
          settingsLink: `${env.customerWebUrl}/account/profile`,
        }),
      });
    }
  } catch (err) {
    console.error(`Notification "${type}" failed: ${err.message}`);
  }
}

// Dates in messages are shown in Indian time, e.g. "13 Mar 2027".
export const formatDateIN = (date) =>
  new Date(date).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });

// ── The messages ────────────────────────────────────────────────────────────
// Kept together so the wording is easy to review in one place.

const named = (property) => `"${property.title}" (${property.reference})`;

// A moderator's decision on a listing (FR-065). Returns null for actions the
// owner doesn't need to hear about (e.g. "start review").
export function moderationMessage(action, property, reason) {
  const link = `/portal/listings/${property._id}`;
  const why = reason ? `\n\nReason from the EstateHub team: ${reason}` : '';
  switch (action) {
    case 'approve':
      return {
        type: 'listing.approved',
        title: 'Your listing is live',
        body: `${named(property)} was approved and buyers can now find it. It stays on the site until ${formatDateIN(property.expiresAt)}.`,
        link,
        linkLabel: 'View your listing',
      };
    case 'reject':
      return {
        type: 'listing.rejected',
        title: 'Your listing was not approved',
        body: `${named(property)} was not approved.${why}`,
        link,
        linkLabel: 'View your listing',
      };
    case 'request_changes':
      return {
        type: 'listing.changes_requested',
        title: 'Changes needed before your listing can go live',
        body: `${named(property)} needs a few changes. Edit it and submit it again.${why}`,
        link,
        linkLabel: 'Edit your listing',
      };
    case 'pause':
      return {
        type: 'listing.paused',
        title: 'Your listing was paused by EstateHub',
        body: `${named(property)} is hidden from buyers for now.${why}`,
        link,
        linkLabel: 'View your listing',
      };
    case 'remove':
      return {
        type: 'listing.removed',
        title: 'Your listing was removed',
        body: `${named(property)} was removed from EstateHub.${why}`,
        link,
        linkLabel: 'View your listing',
      };
    default:
      return null;
  }
}

export function expiringMessage(property, daysLeft) {
  return {
    type: 'listing.expiring',
    title: `Your listing expires in ${daysLeft} day${daysLeft === 1 ? '' : 's'}`,
    body:
      `${named(property)} stops being shown to buyers on ${formatDateIN(property.expiresAt)}. ` +
      'Renew it now to keep it live for another 90 days; the days you have left are kept.',
    link: '/portal',
    linkLabel: 'Renew in your portal',
  };
}

export function expiredMessage(property) {
  return {
    type: 'listing.expired',
    title: 'Your listing has expired',
    body: `${named(property)} is no longer shown to buyers. Renew it to put it back on the site, or mark it as sold.`,
    link: '/portal',
    linkLabel: 'Go to your portal',
  };
}

// FR-072. The buyer agreed to share their contact details with this lister,
// so their name and message may appear in the lister's email.
export function enquiryMessage(enquiry, property) {
  const isVisit = enquiry.type === 'visit_request';
  const preview = enquiry.message.length > 300 ? `${enquiry.message.slice(0, 300)}…` : enquiry.message;
  const visit = isVisit && enquiry.visit ? `\nPreferred visit: ${enquiry.visit.preferredDate}, ${enquiry.visit.timeSlot}.` : '';
  return {
    type: 'enquiry.received',
    title: `New ${isVisit ? 'visit request' : 'enquiry'} for ${property.reference}`,
    body: `${enquiry.contact.name} wrote about ${named(property)}:\n"${preview}"${visit}`,
    link: '/portal/enquiries',
    linkLabel: 'Open your inbox',
  };
}

// Tells the person who reported something what came of it (FR-066). It says
// THAT action was taken, never WHAT: the other person's account or listing is
// their own business. The moderator's note is internal and is not included.
export function reportResolvedMessage(report, outcome) {
  const about =
    report.targetType === 'Property'
      ? `the listing "${report.propertyTitle}" (${report.propertyReference})`
      : `the buyer who sent you enquiry ${report.enquiryReference}`;
  const body =
    outcome === 'actioned'
      ? `We reviewed your report ${report.reference} about ${about} and took action. ` +
        'Thank you for helping keep EstateHub trustworthy.'
      : `We reviewed your report ${report.reference} about ${about} and found that it does not break EstateHub's rules. ` +
        'If you have more information, you are welcome to report it again.';
  return { type: 'report.resolved', title: 'Update on your report', body };
}
