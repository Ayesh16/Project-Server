import { z } from 'zod';
import { ROLES } from '../config/roles.js';
import { PROPERTY_STATUS } from '../config/property.js';
import { USER_STATUS } from '../models/User.js';

// Query-string values always arrive as strings; z.coerce converts "2" -> 2.
const page = z.coerce.number().int().min(1).default(1);

export const listUsersQuery = z.object({
  page,
  limit: z.coerce.number().int().min(1).max(100).default(20),
  role: z.enum(Object.values(ROLES)).optional(),
  status: z.enum(Object.values(USER_STATUS)).optional(),
  q: z.string().trim().max(100).optional(), // search by name or email
});

// PATCH /admin/users/:id/status. Closing an account is a separate, later
// feature (data retention rules apply), so only these two are allowed here.
export const userStatusSchema = z.object({
  status: z.enum([USER_STATUS.ACTIVE, USER_STATUS.SUSPENDED]),
  reason: z.string().trim().min(5, { error: 'Give a reason (at least 5 characters)' }).max(1000),
});

// GET /admin/properties: every listing, any status.
export const adminPropertiesQuery = z.object({
  page,
  limit: z.coerce.number().int().min(1).max(50).default(20),
  status: z.enum(Object.values(PROPERTY_STATUS)).optional(),
  q: z.string().trim().max(100).optional(), // a reference (EH000012) or words from the title
  city: z.string().trim().max(100).optional(),
});

// GET /admin/audit
export const auditQuery = z.object({
  page,
  limit: z.coerce.number().int().min(1).max(100).default(50),
  targetType: z.enum(['Property', 'User']).optional(),
  targetId: z.string().regex(/^[a-f\d]{24}$/i, { error: 'Not a valid id' }).optional(),
  action: z.string().trim().max(50).optional(), // exact, e.g. "property.approve", or a prefix like "user."
});
