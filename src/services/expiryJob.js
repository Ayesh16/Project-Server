import Property from '../models/Property.js';
import { PROPERTY_STATUS as S } from '../config/property.js';
import { applyAction } from './listingWorkflow.js';
import { SYSTEM_ACTOR, recordAudit } from './audit.service.js';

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
 * Runs expireListings() now and then every `intervalMinutes`, inside the API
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
      const { expired, skipped } = await expireListings();
      if (expired || skipped) log(`Expiry job: ${expired} listing(s) expired, ${skipped} skipped.`);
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
