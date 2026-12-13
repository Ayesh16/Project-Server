import { Router } from 'express';
import { listNotifications, markAllRead, markRead, unreadCount } from '../controllers/notification.controller.js';
import { authenticate } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { notificationsQuery } from '../validators/notification.validators.js';

// Any logged-in user has notifications (buyers, listers, staff), so no extra
// permission is needed: the controller only ever touches the user's own.
const router = Router();
router.use(authenticate);

router.get('/', validate({ query: notificationsQuery }), listNotifications);
router.get('/unread-count', unreadCount);
router.post('/read-all', markAllRead);
router.post('/:id/read', markRead); // a malformed id becomes 400 INVALID_ID (errorHandler)

export default router;
