import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import User, { USER_STATUS } from '../models/User.js';
import env from '../config/env.js';
import { LEGAL_VERSIONS } from '../config/legal.js';
import { RESET_REQUEST_COOLDOWN_SECONDS, RESET_TOKEN_TTL_MINUTES } from '../config/auth.js';
import { permissionsFor } from '../config/roles.js';
import { signToken, setAuthCookie, clearAuthCookie } from '../services/token.service.js';
import { sendEmailInBackground } from '../services/email.service.js';
import { passwordChangedEmail, passwordResetEmail } from '../emails/templates.js';
import AppError from '../utils/AppError.js';

// Express 5 forwards errors thrown in async handlers to the error handler
// automatically, so controllers need no try/catch blocks or asyncHandler wrappers.

// The user object returned to the frontend, plus what it may do (so the UI can
// show/hide buttons; the server still checks every request itself).
const authPayload = (user) => ({ user, permissions: permissionsFor(user.role) });

// A real bcrypt hash of a random string, used to keep login timing constant.
const DUMMY_HASH = bcrypt.hashSync('timing-equaliser-not-a-real-password', 12);

// POST /api/v1/auth/register
export async function register(req, res) {
  const { name, email, phone, password, role, marketingOptIn } = req.body; // already validated by Zod

  const user = new User({
    name,
    email,
    phone,
    role,
    consents: [
      { type: 'terms', version: LEGAL_VERSIONS.terms, accepted: true },
      { type: 'privacy', version: LEGAL_VERSIONS.privacy, accepted: true },
      { type: 'marketing', version: LEGAL_VERSIONS.marketing, accepted: marketingOptIn },
    ],
  });
  await user.setPassword(password);

  try {
    await user.save();
  } catch (err) {
    if (err.code === 11000) throw new AppError(409, 'EMAIL_TAKEN', 'An account with this email already exists.');
    throw err;
  }

  setAuthCookie(res, signToken(user));
  res.status(201).json({ success: true, data: authPayload(user) });
}

// POST /api/v1/auth/login
export async function login(req, res) {
  const { email, password } = req.body;
  const user = await User.findOne({ email }).select('+passwordHash');

  // Always run a bcrypt comparison, even for unknown emails. Otherwise "no such
  // user" answers instantly and "wrong password" takes about 250 ms, and an
  // attacker could use that difference to discover which emails are registered.
  const passwordOk = await bcrypt.compare(password, user?.passwordHash ?? DUMMY_HASH);

  // Same message for both cases, for the same reason.
  if (!user || !passwordOk) throw new AppError(401, 'INVALID_CREDENTIALS', 'Incorrect email or password.');

  if (user.status !== USER_STATUS.ACTIVE) {
    throw new AppError(403, 'ACCOUNT_DISABLED', 'This account is not active. Please contact support.');
  }

  user.lastLoginAt = new Date();
  await user.save();

  setAuthCookie(res, signToken(user));
  res.json({ success: true, data: authPayload(user) });
}

// POST /api/v1/auth/logout
export function logout(req, res) {
  clearAuthCookie(res);
  res.json({ success: true, data: { message: 'Logged out.' } });
}

// ── Password reset ──────────────────────────────────────────────────────────
//
// 1. POST /auth/forgot-password { email }
//    We create a random token, store only its SHA-256 hash, and email the user
//    a link containing the token itself. Knowing the link = owning the mailbox.
// 2. POST /auth/reset-password { token, password }
//    We hash the token from the link and look for a user holding that hash
//    whose link hasn't expired. If found: new password, link used up, every
//    existing login ended.

// SHA-256 rather than bcrypt: the token is 32 random bytes, far too many
// possibilities to guess, so a fast hash is safe here, and it lets us find the
// user with a normal indexed query. (Passwords need bcrypt because people
// choose guessable ones.)
const hashToken = (token) => crypto.createHash('sha256').update(token).digest('hex');

const FORGOT_MESSAGE =
  `If an account exists for that email, we have sent it a link to reset the password. ` +
  `The link works for ${RESET_TOKEN_TTL_MINUTES} minutes.`;

// POST /api/v1/auth/forgot-password
export async function forgotPassword(req, res) {
  const { email } = req.body;
  const user = await User.findOne({ email }).select('+passwordReset');
  const now = Date.now();
  const recentlySent = user?.passwordReset?.requestedAt > now - RESET_REQUEST_COOLDOWN_SECONDS * 1000;

  // Suspended or closed accounts get no link: they couldn't log in anyway.
  if (user && user.status === USER_STATUS.ACTIVE && !recentlySent) {
    const token = crypto.randomBytes(32).toString('hex'); // 64 characters, unguessable
    // A new request replaces any older link, so only the latest email works.
    user.passwordReset = {
      tokenHash: hashToken(token),
      expiresAt: new Date(now + RESET_TOKEN_TTL_MINUTES * 60 * 1000),
      requestedAt: new Date(now),
    };
    await user.save();

    // The token goes after "#", not "?": the part after # stays in the browser.
    // It is never sent to any server, so it can't end up in server logs or in
    // the Referer header of requests the page makes.
    const link = `${env.customerWebUrl}/reset-password#token=${token}`;
    // Not awaited: sending can take a second or more, and making the response
    // wait only when the account exists would reveal that it exists.
    sendEmailInBackground({ to: user.email, ...passwordResetEmail({ name: user.name, link, minutes: RESET_TOKEN_TTL_MINUTES }) });
  }

  // The same answer whether or not the email is registered (see login above).
  res.json({ success: true, data: { message: FORGOT_MESSAGE } });
}

// POST /api/v1/auth/reset-password
export async function resetPassword(req, res) {
  const { token, password } = req.body;
  const passwordHash = await User.hashPassword(password);

  // One atomic "find the link AND use it up" step. Two requests with the same
  // link at the same moment can't both succeed: MongoDB applies them one after
  // the other, and the second no longer finds a matching token.
  const user = await User.findOneAndUpdate(
    {
      'passwordReset.tokenHash': hashToken(token),
      'passwordReset.expiresAt': { $gt: new Date() },
      status: USER_STATUS.ACTIVE,
    },
    { $set: { passwordHash, passwordChangedAt: new Date() }, $inc: { sessionVersion: 1 }, $unset: { passwordReset: 1 } },
    { returnDocument: 'after' },
  );
  if (!user) {
    throw new AppError(400, 'INVALID_RESET_LINK', 'This reset link is invalid, already used or expired. Please request a new one.');
  }

  clearAuthCookie(res); // this browser too: log in again with the new password
  sendEmailInBackground({ to: user.email, ...passwordChangedEmail({ name: user.name, loginLink: `${env.customerWebUrl}/login` }) });
  res.json({ success: true, data: { message: 'Your password has been changed. Please log in with your new password.' } });
}

// GET /api/v1/auth/me — who is logged in? The frontend calls this on page load.
export function me(req, res) {
  res.json({ success: true, data: authPayload(req.user) });
}
