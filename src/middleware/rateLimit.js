import { rateLimit } from 'express-rate-limit';
import env from '../config/env.js';

// Slows down password guessing and sign-up spam: at most 10 attempts per IP
// address per 15 minutes on login/register. Disabled in automated tests.
export const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  skip: () => env.isTest,
  handler: (req, res) =>
    res.status(429).json({
      success: false,
      error: { code: 'RATE_LIMITED', message: 'Too many attempts. Please try again in a few minutes.' },
    }),
});
