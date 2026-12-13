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

// "Forgot password" sends an email, so it gets its own, tighter limit: 5 per
// 15 minutes per IP. (Each account is also limited to one email a minute; see
// RESET_REQUEST_COOLDOWN_SECONDS.)
export const forgotPasswordLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  skip: () => env.isTest,
  handler: tooMany('Too many reset requests. Please try again in a few minutes.'),
});

// Closing an account asks for the password, so it could be used to guess one
// on a computer someone left logged in: 5 tries per 15 minutes per account.
export const closeAccountLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  keyGenerator: (req) => req.user.id,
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
