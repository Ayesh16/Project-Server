import { z } from 'zod';
import { PUBLIC_ROLES } from '../config/roles.js';
import { CLOSURE_REASONS } from '../config/account.js';

// Zod schemas describe the exact shape a request must have. z.object() strips
// any field not listed, so a client cannot sneak in e.g. { role: 'super_admin' }
// or { status: 'active' } that the controller never meant to accept.

const name = z.string().trim().min(2, 'Name must be at least 2 characters').max(100);
const email = z.string().trim().toLowerCase().pipe(z.email('Enter a valid email address'));

// Indian mobile number: 10 digits starting 6-9. An optional +91 / 0 prefix is removed.
// Exported: enquiries reuse it.
export const phone = z
  .string()
  .trim()
  .transform((v) => v.replace(/[\s-]/g, '').replace(/^(\+91|0)/, ''))
  .pipe(z.string().regex(/^[6-9]\d{9}$/, 'Enter a valid 10-digit Indian mobile number'));

// bcrypt only uses the first 72 bytes of a password, so longer ones are rejected
// rather than silently truncated.
const password = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .max(72, 'Password must be at most 72 characters')
  .regex(/[A-Za-z]/, 'Password must contain a letter')
  .regex(/\d/, 'Password must contain a number');

export const registerSchema = z.object({
  name,
  email,
  phone: phone.optional(),
  password,
  role: z.enum(PUBLIC_ROLES).default('buyer'),
  acceptTerms: z.literal(true, { error: 'You must accept the Terms of Use' }),
  acceptPrivacy: z.literal(true, { error: 'You must accept the Privacy Policy' }),
  marketingOptIn: z.boolean().default(false),
});

export const loginSchema = z.object({
  email,
  password: z.string().min(1, 'Password is required').max(200),
});

export const forgotPasswordSchema = z.object({ email });

// The token is checked against the database, not its format: a mangled link
// gets the same "invalid or expired" answer as an old one.
export const resetPasswordSchema = z.object({
  token: z.string().trim().min(1, 'The reset link is incomplete').max(200),
  password,
});

// POST /users/me/close. The password proves it is really the account holder,
// not someone using a computer they left logged in. `confirm` makes the API
// refuse a request that didn't come from a deliberate "yes, close it".
export const closeAccountSchema = z.object({
  password: z.string().min(1, 'Enter your password to confirm').max(200),
  reason: z.enum(CLOSURE_REASONS).optional(),
  confirm: z.literal(true, { error: 'Tick the box to confirm you understand this cannot be undone' }),
});

// Only these fields may be changed through PATCH /users/me. Email changes need a
// verification flow and role/status changes are admin actions, so they are excluded.
export const updateMeSchema = z
  .object({
    name: name.optional(),
    phone: phone.nullable().optional(), // null removes the phone number
    emailNotifications: z.boolean().optional(),
  })
  .refine((v) => Object.keys(v).length > 0, { message: 'Provide at least one field to update' });
