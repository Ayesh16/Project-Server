import env from './config/env.js';
import { connectDB } from './config/db.js';
import app from './app.js';
import { startExpiryJob } from './services/expiryJob.js';

app.listen(env.port, () => {
  console.log(`EstateHub API running on http://localhost:${env.port} (${env.nodeEnv})`);
});

// The API starts even if MongoDB is not running yet; /api/v1/health reports the DB state.
// Scheduled jobs start only once the database is reachable.
connectDB()
  .then(() => {
    if (env.expiryJobIntervalMinutes > 0) {
      startExpiryJob({ intervalMinutes: env.expiryJobIntervalMinutes });
      console.log(`Listing expiry job: every ${env.expiryJobIntervalMinutes} min`);
    }
  })
  .catch((err) => {
    console.error(`MongoDB connection failed: ${err.message}`);
  });
