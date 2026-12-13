import User from '../models/User.js';
import env from '../config/env.js';
import { clearAuthCookie } from '../services/token.service.js';
import { sendEmailInBackground } from '../services/email.service.js';
import { accountClosedEmail } from '../emails/templates.js';
import { closeAccount, closureSummary, eraseAccountData } from '../services/accountClosure.service.js';
import AppError from '../utils/AppError.js';

// GET /api/v1/users/me
export function getMe(req, res) {
  res.json({ success: true, data: { user: req.user } });
}

// PATCH /api/v1/users/me — only fields allowed by updateMeSchema reach here.
export async function updateMe(req, res) {
  const { name, phone, emailNotifications } = req.body;
  if (name !== undefined) req.user.name = name;
  if (phone !== undefined) req.user.phone = phone ?? undefined; // null → remove
  if (emailNotifications !== undefined) req.user.emailNotifications = emailNotifications;
  await req.user.save();
  res.json({ success: true, data: { user: req.user } });
}

// GET /api/v1/users/me/closure: what closing the account would affect.
export async function getClosureSummary(req, res) {
  res.json({ success: true, data: { summary: await closureSummary(req.user) } });
}

// POST /api/v1/users/me/close  { password, reason?, confirm: true }  (FR-036)
export async function closeMyAccount(req, res) {
  const { password, reason } = req.body;

  // Ask for the password again even though the person is logged in: closing
  // can't be undone, and a logged-in browser isn't proof of who is using it.
  const withHash = await User.findById(req.user._id).select('+passwordHash');
  if (!(await withHash.checkPassword(password))) {
    // 400, not 401: the session is fine, only this answer is wrong. (A 401
    // would make the website think the person had been logged out.)
    throw new AppError(400, 'WRONG_PASSWORD', 'That password is not correct.', [
      { field: 'password', message: 'That password is not correct.' },
    ]);
  }

  const { before } = await closeAccount(req.user, { reason });
  clearAuthCookie(res);
  sendEmailInBackground({
    to: before.email,
    ...accountClosedEmail({ name: before.name, signUpLink: `${env.customerWebUrl}/register` }),
  });

  // The account is closed whatever happens next. If erasing the related records
  // fails part-way, the housekeeping job finishes it (finishPendingClosures),
  // so the person is still told their account is closed.
  try {
    await eraseAccountData(req.user._id);
  } catch (err) {
    console.error(`Erasing data for closed account ${req.user._id} failed; it will be retried: ${err.message}`);
  }

  res.json({ success: true, data: { message: 'Your account is closed.' } });
}
