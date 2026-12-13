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
