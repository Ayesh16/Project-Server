// Expires every listing whose 90 days have ended, warns owners whose listings
// expire within 7 days, finishes any interrupted account closure, then exits.
//
//   npm run expire-listings
//
// The API already does this every hour by itself (EXPIRY_JOB_INTERVAL_MINUTES).
// Use this script when that is turned off, for example with several API
// servers, by having the hosting platform's scheduler (a cron job) run it.
import mongoose from 'mongoose';
import { connectDB } from '../src/config/db.js';
import { runExpiryJob } from '../src/services/expiryJob.js';
import { finishPendingClosures } from '../src/services/accountClosure.service.js';

try {
  await connectDB();
  const { expired, skipped, reminded } = await runExpiryJob();
  console.log(`${expired} listing(s) expired, ${skipped} skipped, ${reminded} reminder(s) sent.`);
  const { finished } = await finishPendingClosures(); // interrupted account closures
  if (finished) console.log(`Finished erasing ${finished} closed account(s).`);
  if (skipped) process.exitCode = 1; // lets the scheduler flag the run for a look
} catch (err) {
  console.error(`Failed: ${err.message}`);
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}
