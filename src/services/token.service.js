import jwt from 'jsonwebtoken';
import env from '../config/env.js';

export const AUTH_COOKIE = 'eh_token';

// A JWT is a signed (not encrypted) string. Anyone can read its payload, but
// only someone with JWT_SECRET can create one that passes verification.
// So we put only an id and role in it, never personal data.
export function signToken(user) {
  return jwt.sign({ sub: user.id, role: user.role, ver: user.sessionVersion ?? 0 }, env.jwtSecret, {
    expiresIn: env.jwtExpiresIn,
  });
}

export function verifyToken(token) {
  return jwt.verify(token, env.jwtSecret); // throws if tampered with or expired
}

// A JWT can't be "taken back": it stays valid until it expires. To end old
// sessions after a password reset, each token records the user's sessionVersion
// (`ver`) when it was issued; raising user.sessionVersion makes all of them stale.
// (Comparing the token's issue time with passwordChangedAt also works, but
// `iat` is in whole seconds, so a token from the same second would slip through.)
export function isStaleSession(payload, user) {
  return (payload.ver ?? 0) !== (user.sessionVersion ?? 0);
}

// The token travels in an httpOnly cookie: browser JavaScript cannot read it,
// so an XSS bug cannot steal it (unlike localStorage). sameSite=lax stops other
// sites from sending it on cross-site POST/PATCH requests (basic CSRF defence).
export function setAuthCookie(res, token) {
  const { exp } = jwt.decode(token);
  res.cookie(AUTH_COOKIE, token, {
    httpOnly: true,
    secure: env.isProduction, // HTTPS-only in production
    sameSite: 'lax',
    expires: new Date(exp * 1000),
    path: '/',
  });
}

export function clearAuthCookie(res) {
  res.clearCookie(AUTH_COOKIE, { httpOnly: true, secure: env.isProduction, sameSite: 'lax', path: '/' });
}
