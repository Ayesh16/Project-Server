import { z } from 'zod';
import { ROLES } from '../config/roles.js';
import { USER_STATUS } from '../models/User.js';

// Query-string values always arrive as strings; z.coerce converts "2" -> 2.
export const listUsersQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  role: z.enum(Object.values(ROLES)).optional(),
  status: z.enum(Object.values(USER_STATUS)).optional(),
  q: z.string().trim().max(100).optional(), // search by name or email
});
