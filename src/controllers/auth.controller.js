import bcrypt from 'bcryptjs';
import User, { USER_STATUS } from '../models/User.js';
import { LEGAL_VERSIONS } from '../config/legal.js';
import { permissionsFor } from '../config/roles.js';
import { signToken, setAuthCookie, clearAuthCookie } from '../services/token.service.js';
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

// GET /api/v1/auth/me — who is logged in? The frontend calls this on page load.
export function me(req, res) {
  res.json({ success: true, data: authPayload(req.user) });
}
