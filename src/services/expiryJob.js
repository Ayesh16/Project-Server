import Property from '../models/Property.js';
import { PROPERTY_STATUS as S, RENEWAL_WINDOW_DAYS } from '../config/property.js';
import { applyAction } from './listingWorkflow.js';
import { SYSTEM_ACTOR, recordAudit } from './audit.service.js';
import { expiredMessage, expiringMessage, notify } from './notification.service.js';
import { finishPendingClosures } from './accountClosure.service.js';

const DAY_MS = 24 * 60 * 60 * 1000;

// Listing expiry (BRD open decision 9: listings stay live for 90 days).
//
// Visitors stop seeing an expired listing at the exact moment it expires,
// because public search and the property page already check expiresAt.
// This job does the bookkeeping that follows: it changes the status to
// "expired", so the owner's portal and the admin app say what happened, and
// it records each change in the audit log.
//
// It is safe to run often, late, or on several servers at once:
//   - it only picks listings whose expiry date has passed, so a second run
//     finds nothing left to do;
//   - each change goes through the listing workflow, the same rules as
//     every other status change;
//   - if someone saves the same listing at the same moment, optimistic
//     concurrency makes one save fail; that listing is skipped and picked up
//     by the next run if it still needs expiring.

// Listings a moderator paused are left alone: expiring them would clear the
// moderator's pause, and the owner could then renew their way round it.
const dueFilter = (now) => ({
  status: { $in: [S.APPROVED, S.PAUSED] },
  pausedBy: { $ne: 'admin' },
  expiresAt: { $lte: now },
});

/**
 * Expires every listing whose validity has ended.
 * Returns { expired, skipped } counts.
 */
export async function expireListings({ now = new Date() } = {}) {
  let expired = 0;
  let skipped = 0;

  // A cursor reads the matches a few at a time, so even thousands of
  // listings expiring on the same day never sit in memory at once.
  for await (const property of Property.find(dueFilter(now)).cursor()) {
    try {
      const { from, to } = applyAction(property, 'expire', { now });
      await property.save();
      await recordAudit({
        actor: SYSTEM_ACTOR,
        action: 'property.expire',
        target: property,
        metadata: { fromStatus: from, toStatus: to, reference: property.reference },
      });
      await notify(property.listedBy, expiredMessage(property));
      expired += 1;
    } catch (err) {
      // Changed by someone else since we read it (VersionError), or no longer
      // due. Leave it for the next run rather than stop the whole batch.
      skipped += 1;
      console.warn(`Expiry job skipped ${property.reference}: ${err.message}`);
    }
  }

  return { expired, skipped };
}

/**
 * Warns owners whose live listings expire within RENEWAL_WINDOW_DAYS (the
 * days in which they can renew), once per expiry date. Returns { reminded }.
 *
 * "Once" must hold even if two servers run this at the same moment. So each
 * listing is first CLAIMED with one atomic update: "set expiryReminderFor to
 * this date, but only if it isn't already". Only the run whose update actually
 * changed the document (modifiedCount === 1) sends the reminder.
 */
export async function sendExpiryReminders({ now = new Date() } = {}) {
  let reminded = 0;
  const windowEnd = new Date(now.getTime() + RENEWAL_WINDOW_DAYS * DAY_MS);
  const due = {
    status: { $in: [S.APPROVED, S.PAUSED] },
    pausedBy: { $ne: 'admin' },
    expiresAt: { $gt: now, $lte: windowEnd },
    // $expr compares two fields of the same document.
    $expr: { $ne: ['$expiryReminderFor', '$expiresAt'] },
  };

  for await (const property of Property.find(due).cursor()) {
    const claim = await Property.updateOne(
      { _id: property._id, expiresAt: property.expiresAt, expiryReminderFor: { $ne: property.expiresAt } },
      { $set: { expiryReminderFor: property.expiresAt } },
    );
    if (claim.modifiedCount !== 1) continue; // another run got there first

    const daysLeft = Math.max(1, Math.ceil((property.expiresAt - now) / DAY_MS));
    await notify(property.listedBy, expiringMessage(property, daysLeft));
    reminded += 1;
  }
  return { reminded };
}

// Both halves of the scheduled job: expire what's overdue, warn what's close.
export async function runExpiryJob({ now = new Date() } = {}) {
  const { expired, skipped } = await expireListings({ now });
  const { reminded } = await sendExpiryReminders({ now });
  return { expired, skipped, reminded };
}

/**
 * Runs runExpiryJob() (expire + remind) now and then every `intervalMinutes`, inside the API
 * process. Returns a function that stops it.
 *
 * Fine for one server. With several servers each would run it too, which is
 * harmless (see above) but wasteful: then set EXPIRY_JOB_INTERVAL_MINUTES=0
 * and let the hosting platform's scheduler run `npm run expire-listings`.
 */
export function startExpiryJob({ intervalMinutes, log = console.log }) {
  let running = false;

  async function tick() {
    if (running) return; // a slow run must not overlap the next one
    running = true;
    try {
      const { expired, skipped, reminded } = await runExpiryJob();
      if (expired || skipped || reminded) {
        log(`Expiry job: ${expired} listing(s) expired, ${skipped} skipped, ${reminded} reminder(s) sent.`);
      }
      // Same timer, other housekeeping: finish any account closure whose clean-up was interrupted.
      const { finished } = await finishPendingClosures();
      if (finished) log(`Housekeeping: finished erasing ${finished} closed account(s).`);
    } catch (err) {
      console.error(`Expiry job failed: ${err.message}`); // try again next time
    } finally {
      running = false;
    }
  }

  tick();
  const timer = setInterval(tick, intervalMinutes * 60 * 1000);
  timer.unref(); // the timer alone should not keep Node running
  return () => clearInterval(timer);
}
