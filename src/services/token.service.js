import jwt from 'jsonwebtoken';
import env from '../config/env.js';

export const AUTH_COOKIE = 'eh_token';

// A JWT is a signed (not encrypted) string. Anyone can read its payload, but
// only someone with JWT_SECRET can create one that passes verification.
// So we put only an id and role in it, never personal data.
export function signToken(user) {
  return jwt.sign({ sub: user.id, role: user.role }, env.jwtSecret, { expiresIn: env.jwtExpiresIn });
}

export function verifyToken(token) {
  return jwt.verify(token, env.jwtSecret); // throws if tampered with or expired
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
