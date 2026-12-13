import Notification from '../models/Notification.js';
import AppError from '../utils/AppError.js';

// Every query below includes { user: req.user._id }: a user can only ever see
// or change their own notifications. Someone else's id simply isn't found (404).

const unreadFilter = (userId) => ({ user: userId, readAt: { $exists: false } });

// GET /api/v1/notifications?page=&limit=&unread=true
export async function listNotifications(req, res) {
  const { page, limit, unread } = req.validated.query;
  const filter = unread ? unreadFilter(req.user._id) : { user: req.user._id };

  const [notifications, total, unreadCount] = await Promise.all([
    Notification.find(filter).sort({ createdAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit),
    Notification.countDocuments(filter),
    Notification.countDocuments(unreadFilter(req.user._id)),
  ]);

  res.json({
    success: true,
    data: { notifications },
    meta: { page, limit, total, totalPages: Math.ceil(total / limit), unreadCount },
  });
}

// GET /api/v1/notifications/unread-count: small and cheap, because the website
// asks every minute to keep the number on the bell up to date.
export async function unreadCount(req, res) {
  const count = await Notification.countDocuments(unreadFilter(req.user._id));
  res.json({ success: true, data: { count } });
}

// POST /api/v1/notifications/:id/read
export async function markRead(req, res) {
  // $exists:false in the filter keeps the FIRST read time if it's called twice.
  await Notification.updateOne({ _id: req.params.id, user: req.user._id, readAt: { $exists: false } }, { readAt: new Date() });
  const notification = await Notification.findOne({ _id: req.params.id, user: req.user._id });
  if (!notification) throw new AppError(404, 'NOT_FOUND', 'Notification not found.');
  res.json({ success: true, data: { notification } });
}

// POST /api/v1/notifications/read-all
export async function markAllRead(req, res) {
  const result = await Notification.updateMany(unreadFilter(req.user._id), { readAt: new Date() });
  res.json({ success: true, data: { updated: result.modifiedCount } });
}
