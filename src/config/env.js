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
  // Outgoing email. With no SMTP_HOST, development uses Ethereal (fake inbox).
  smtp: {
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT) || 587,
    user: process.env.SMTP_USER,
    pass: process.env.SMTP_PASS,
  },
  emailFrom: process.env.EMAIL_FROM || 'EstateHub <no-reply@estatehub.local>',
};

// Public base URL of this API, used to build image URLs.
env.publicUrl = (process.env.API_PUBLIC_URL || `http://localhost:${env.port}`).replace(/\/$/, '');

env.isProduction = env.nodeEnv === 'production';
env.isTest = env.nodeEnv === 'test';

// Fail fast: better to refuse to start than to run with forgeable login tokens.
if (!env.jwtSecret || env.jwtSecret.length < 32) {
  throw new Error('JWT_SECRET must be set to a random string of at least 32 characters (see .env.example).');
}

// Password-reset links point at the customer website, and in production the
// emails must really be delivered.
if (env.isProduction && (!env.smtp.host || !env.customerWebUrl)) {
  throw new Error('In production, SMTP_HOST (and SMTP_USER/SMTP_PASS) and CUSTOMER_WEB_URL must be set (see .env.example).');
}
env.customerWebUrl = (env.customerWebUrl || 'http://localhost:5173').replace(/\/$/, '');

export default env;
