import User, { USER_STATUS } from '../models/User.js';
import { hasPermission } from '../config/roles.js';
import { AUTH_COOKIE, isStaleSession, verifyToken } from '../services/token.service.js';
import AppError from '../utils/AppError.js';

function readToken(req) {
  // Browsers send the cookie; API clients/tests may send "Authorization: Bearer <token>".
  if (req.cookies?.[AUTH_COOKIE]) return req.cookies[AUTH_COOKIE];
  const header = req.get('authorization');
  if (header?.startsWith('Bearer ')) return header.slice(7);
  return null;
}

// "Who are you?" Rejects the request with 401 unless a valid token is present.
// The user is re-loaded from the database on every request, so a suspended
// account or changed role takes effect immediately, not when the token expires.
export async function authenticate(req, res, next) {
  const token = readToken(req);
  if (!token) throw new AppError(401, 'UNAUTHENTICATED', 'Please log in to continue.');

  let payload;
  try {
    payload = verifyToken(token);
  } catch {
    throw new AppError(401, 'INVALID_TOKEN', 'Your session has expired. Please log in again.');
  }

  const user = await User.findById(payload.sub);
  if (!user || user.status !== USER_STATUS.ACTIVE || isStaleSession(payload, user)) {
    throw new AppError(401, 'INVALID_TOKEN', 'Your session is no longer valid. Please log in again.');
  }

  req.user = user;
  next();
}

// For public pages that show more to logged-in users (e.g. an owner previewing
// their own draft). Sets req.user if a valid session exists, never rejects.
export async function optionalAuthenticate(req, res, next) {
  const token = readToken(req);
  if (token) {
    try {
      const payload = verifyToken(token);
      const user = await User.findById(payload.sub);
      if (user?.status === USER_STATUS.ACTIVE && !isStaleSession(payload, user)) req.user = user;
    } catch {
      // Invalid or expired token: carry on as an anonymous visitor.
    }
  }
  next();
}

// "Are you allowed?" Use after authenticate. 403 = logged in, but not permitted.
export function requirePermission(...permissions) {
  return (req, res, next) => {
    const allowed = permissions.every((p) => hasPermission(req.user.role, p));
    if (!allowed) throw new AppError(403, 'FORBIDDEN', 'You do not have permission to do this.');
    next();
  };
}
