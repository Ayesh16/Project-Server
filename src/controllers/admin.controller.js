import User from '../models/User.js';

// Escape characters that have special meaning in regular expressions, so a
// search for "a.b" matches a literal dot and "(" cannot crash the query.
const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// GET /api/v1/admin/users?page=1&limit=20&role=agent&status=active&q=priya
export async function listUsers(req, res) {
  const { page, limit, role, status, q } = req.validated.query;

  const filter = {};
  if (role) filter.role = role;
  if (status) filter.status = status;
  if (q) {
    const rx = new RegExp(escapeRegex(q), 'i');
    filter.$or = [{ name: rx }, { email: rx }];
  }

  // Run the page query and the total count in parallel.
  const [users, total] = await Promise.all([
    User.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit),
    User.countDocuments(filter),
  ]);

  res.json({
    success: true,
    data: { users },
    meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
  });
}
