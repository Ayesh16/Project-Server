import crypto from 'node:crypto';
import User, { USER_STATUS } from '../models/User.js';
import Property from '../models/Property.js';
import Enquiry from '../models/Enquiry.js';
import Favourite from '../models/Favourite.js';
import Notification from '../models/Notification.js';
import { CLOSED_ACCOUNT_NAME, CLOSURE_RULES, REMOVED_MESSAGE, closedEmail } from '../config/account.js';
import { ENQUIRY_STATUS, OPEN_ENQUIRY_STATUSES } from '../config/enquiry.js';
import { PROPERTY_STATUS as S } from '../config/property.js';
import { removeAllImageFiles } from '../controllers/image.controller.js';
import { recordAudit } from './audit.service.js';
import AppError from '../utils/AppError.js';

// Closing an account (FR-036) happens in two steps.
//
// 1. CLOSE: one atomic update to the user document. From that moment the
//    account cannot log in, every session is dead, and the name, email, phone
//    and password are gone. If two "close" requests race, only one matches
//    `status: active`, so everything below runs once.
//
// 2. ERASE: clean up the records that point at the person (listings,
//    enquiries, favourites, notifications). These live in other collections,
//    and without a replica set MongoDB can't wrap them all in one transaction.
//    So every step is written to be safe to run again: if the server stops
//    halfway, finishPendingClosures() repeats the whole erase later and the
//    steps already done simply find nothing left to do. `closure.dataErasedAt`
//    records that it finished.
//
// What is KEPT, and why (DPDP Act s.8(7) allows keeping data that another law
// requires, or that is needed to deal with a dispute):
//   - the user document itself, as an anonymous shell: the same _id keeps
//     old audit entries, reports and enquiries pointing at "Closed account"
//     instead of at nothing;
//   - consent records (what was agreed to and when; no personal data);
//   - the audit log, which is never edited (FR-068);
//   - reports the person sent or that were made about them, so moderators can
//     still finish them, and safety evidence isn't destroyed by leaving;
//   - sold, rejected and removed listings, minus their photos and address.
// How long those are kept is BRD open question 8, still to be decided.

// Listings that are not finished yet. Closing withdraws them; drafts, which
// nobody but the owner has ever seen, are deleted outright.
const WITHDRAWABLE = [S.SUBMITTED, S.UNDER_REVIEW, S.CHANGES_REQUESTED, S.APPROVED, S.PAUSED, S.EXPIRED];

/**
 * What closing would affect, so the person can decide knowing the
 * consequences (shown on the "Close account" page before they confirm).
 */
export async function closureSummary(user) {
  const [listings, drafts, enquiriesSent, enquiriesReceived, favourites] = await Promise.all([
    Property.countDocuments({ listedBy: user._id, status: { $in: WITHDRAWABLE } }),
    Property.countDocuments({ listedBy: user._id, status: S.DRAFT }),
    Enquiry.countDocuments({ buyer: user._id, status: { $in: OPEN_ENQUIRY_STATUSES } }),
    Enquiry.countDocuments({ recipient: user._id, status: { $in: OPEN_ENQUIRY_STATUSES } }),
    Favourite.countDocuments({ user: user._id }),
  ]);
  return { listings, drafts, openEnquiriesSent: enquiriesSent, openEnquiriesReceived: enquiriesReceived, favourites };
}

/**
 * Step 1. Closes the account and returns { before, user }: `before` holds the
 * name and email as they were, for the goodbye email (sent by the caller).
 */
export async function closeAccount(user, { reason, now = new Date() } = {}) {
  // A real bcrypt hash of 32 random bytes nobody knows. Simply deleting the
  // hash would make the field invalid; this keeps the document valid while
  // guaranteeing no password can ever match it again.
  const unusableHash = await User.hashPassword(crypto.randomBytes(32).toString('hex'));

  const closed = await User.findOneAndUpdate(
    { _id: user._id, status: USER_STATUS.ACTIVE },
    {
      $set: {
        status: USER_STATUS.CLOSED,
        name: CLOSED_ACCOUNT_NAME,
        email: closedEmail(user._id),
        passwordHash: unusableHash,
        emailNotifications: false,
        closure: { closedAt: now, reason },
      },
      $unset: { phone: 1, passwordReset: 1, lastLoginAt: 1 },
      $inc: { sessionVersion: 1 }, // ends every login, on every device
    },
    { returnDocument: 'after' },
  );
  if (!closed) throw new AppError(409, 'ALREADY_CLOSED', 'This account is already closed.');

  // `user` is the copy loaded before closing, so it still has the real details
  // and the role the person acted in.
  await recordAudit({ actor: user, action: 'user.close', target: closed, metadata: { reason } });
  return { before: { name: user.name, email: user.email, role: user.role }, user: closed };
}

/**
 * Step 2. Removes or anonymises everything that points at the closed account.
 * Safe to run any number of times. Returns counts of what it changed.
 */
export async function eraseAccountData(userId, { now = new Date() } = {}) {
  const user = await User.findById(userId);
  if (!user || user.status !== USER_STATUS.CLOSED) return null; // never erase a live account

  const [favourites, notifications] = await Promise.all([
    Favourite.deleteMany({ user: userId }),
    Notification.deleteMany({ user: userId }),
  ]);

  // Enquiries the person SENT. The lister keeps a record that an enquiry came
  // in (and its reference, if a dispute ever needs it), but not who sent it or
  // what it said. Open ones are closed: there is nobody left to reply to.
  const sentClosed = await Enquiry.updateMany(
    { buyer: userId, status: { $in: OPEN_ENQUIRY_STATUSES } },
    { $set: { status: ENQUIRY_STATUS.CLOSED, statusChangedAt: now } },
  );
  await Enquiry.updateMany(
    { buyer: userId, message: { $ne: REMOVED_MESSAGE } },
    { $set: { 'contact.name': CLOSED_ACCOUNT_NAME, message: REMOVED_MESSAGE }, $unset: { 'contact.email': 1, 'contact.phone': 1 } },
  );

  // Enquiries the person RECEIVED as a lister: closed, so each buyer's list
  // shows the conversation has ended. The buyers' own details are theirs, not
  // the closing person's, so they are left alone.
  const receivedClosed = await Enquiry.updateMany(
    { recipient: userId, status: { $in: OPEN_ENQUIRY_STATUSES } },
    { $set: { status: ENQUIRY_STATUS.CLOSED, statusChangedAt: now } },
  );

  // Listings. None will ever be shown again, so their photos and private
  // address go; unfinished ones become "withdrawn", drafts are deleted.
  let withdrawn = 0;
  let draftsDeleted = 0;
  for await (const property of Property.find({ listedBy: userId }).cursor()) {
    await removeAllImageFiles(property); // ignores files already gone

    if (property.status === S.DRAFT) {
      await Property.deleteOne({ _id: property._id });
      draftsDeleted += 1;
      continue;
    }

    const withdraw = WITHDRAWABLE.includes(property.status);
    // updateOne with a status condition: if a moderator acted on the listing a
    // moment ago, the condition no longer matches and their decision stands.
    const res = await Property.updateOne(
      { _id: property._id, status: property.status },
      {
        $set: { images: [], ...(withdraw && { status: S.WITHDRAWN }) },
        $unset: { 'location.addressLine': 1, ...(withdraw && { pausedBy: 1 }) },
        $inc: { __v: 1 }, // so any edit loaded earlier fails instead of overwriting this
      },
    );
    if (withdraw && res.modifiedCount === 1) {
      withdrawn += 1;
      await recordAudit({
        actor: user,
        action: 'property.withdraw',
        target: property,
        reason: 'The lister closed their account.',
        metadata: { fromStatus: property.status, toStatus: S.WITHDRAWN, reference: property.reference },
      });
    }
  }

  await User.updateOne({ _id: userId }, { $set: { 'closure.dataErasedAt': new Date() } });

  return {
    favourites: favourites.deletedCount,
    notifications: notifications.deletedCount,
    enquiriesSentClosed: sentClosed.modifiedCount,
    enquiriesReceivedClosed: receivedClosed.modifiedCount,
    listingsWithdrawn: withdrawn,
    draftsDeleted,
  };
}

/**
 * Finishes closures whose erase step never completed (e.g. the server restarted
 * mid-way). Run by the housekeeping job. Returns how many it finished.
 */
export async function finishPendingClosures({ now = new Date() } = {}) {
  const before = new Date(now.getTime() - CLOSURE_RULES.retryAfterMinutes * 60 * 1000);
  const pending = await User.find({
    status: USER_STATUS.CLOSED,
    'closure.closedAt': { $lte: before },
    'closure.dataErasedAt': { $exists: false },
  }).select('_id');

  let finished = 0;
  for (const { _id } of pending) {
    try {
      await eraseAccountData(_id, { now });
      finished += 1;
    } catch (err) {
      console.error(`Could not finish closing account ${_id}: ${err.message}`); // next run tries again
    }
  }
  return { finished };
}
