import 'dotenv/config';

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
};

export default env;
