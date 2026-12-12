import { rateLimit } from 'express-rate-limit';
import env from '../config/env.js';

const tooMany = (message) => (req, res) =>
  res.status(429).json({ success: false, error: { code: 'RATE_LIMITED', message } });

// Slows down password guessing and sign-up spam: at most 10 attempts per IP
// address per 15 minutes on login/register. Disabled in automated tests.
export const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  skip: () => env.isTest,
  handler: tooMany('Too many attempts. Please try again in a few minutes.'),
});

// Short-term burst limit on sending enquiries: 5 per 10 minutes per ACCOUNT.
// It runs after authenticate, so it can count by user id instead of IP address:
// many people can share one IP (an office, a mobile network), and one spammer
// can switch IPs, but not accounts, as easily. The longer daily limit is
// counted in the database (see enquiry.controller.js).
export const enquiryLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  limit: 5,
  keyGenerator: (req) => req.user.id,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  skip: () => env.isTest,
  handler: tooMany('You are sending enquiries too quickly. Please wait a few minutes.'),
});
