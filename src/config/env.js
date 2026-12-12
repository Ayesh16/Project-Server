import dotenv from 'dotenv';

// Load .env into process.env. Values already set (e.g. by the test runner or
// the hosting platform) are NOT overwritten.
dotenv.config({ quiet: true });

// Central place to read environment variables, so the rest of the code
// never touches process.env directly.
const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: Number(process.env.PORT) || 4000,
  mongodbUri: process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/estatehub',
  jwtSecret: process.env.JWT_SECRET,
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '1d',
  corsOrigins: (process.env.CORS_ORIGINS || '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean),
  customerWebUrl: process.env.CUSTOMER_WEB_URL,
  uploadDir: process.env.UPLOAD_DIR || 'uploads',
  // How often the API expires listings past their date. 0 turns it off (for
  // when the hosting platform runs `npm run expire-listings` on a schedule).
  expiryJobIntervalMinutes: Number(process.env.EXPIRY_JOB_INTERVAL_MINUTES ?? 60),
};

// Public base URL of this API, used to build image URLs.
env.publicUrl = (process.env.API_PUBLIC_URL || `http://localhost:${env.port}`).replace(/\/$/, '');

env.isProduction = env.nodeEnv === 'production';
env.isTest = env.nodeEnv === 'test';

// Fail fast: better to refuse to start than to run with forgeable login tokens.
if (!env.jwtSecret || env.jwtSecret.length < 32) {
  throw new Error('JWT_SECRET must be set to a random string of at least 32 characters (see .env.example).');
}

export default env;
