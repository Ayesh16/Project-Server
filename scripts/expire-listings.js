// Expires every listing whose 90 days have ended, then exits.
//
//   npm run expire-listings
//
// The API already does this every hour by itself (EXPIRY_JOB_INTERVAL_MINUTES).
// Use this script when that is turned off, for example with several API
// servers, by having the hosting platform's scheduler (a cron job) run it.
import mongoose from 'mongoose';
import { connectDB } from '../src/config/db.js';
import { expireListings } from '../src/services/expiryJob.js';

try {
  await connectDB();
  const { expired, skipped } = await expireListings();
  console.log(`${expired} listing(s) expired, ${skipped} skipped.`);
  if (skipped) process.exitCode = 1; // lets the scheduler flag the run for a look
} catch (err) {
  console.error(`Failed: ${err.message}`);
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}
