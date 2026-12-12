import env from './config/env.js';
import { connectDB } from './config/db.js';
import app from './app.js';

app.listen(env.port, () => {
  console.log(`EstateHub API running on http://localhost:${env.port} (${env.nodeEnv})`);
});

// The API starts even if MongoDB is not running yet; /api/v1/health reports the DB state.
connectDB().catch((err) => {
  console.error(`MongoDB connection failed: ${err.message}`);
});
