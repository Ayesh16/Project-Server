import { Router } from 'express';
import { listUsers } from '../controllers/admin.controller.js';
import { moderationQueue, recordDecision } from '../controllers/moderation.controller.js';
import { authenticate, requirePermission } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { listUsersQuery } from '../validators/admin.validators.js';
import { decisionSchema, moderationQueueQuery } from '../validators/property.validators.js';
import { PERMISSIONS } from '../config/roles.js';

const router = Router();
const canModerate = requirePermission(PERMISSIONS.MODERATION_REVIEW);

router.use(authenticate);

router.get('/users', requirePermission(PERMISSIONS.USER_VIEW), validate({ query: listUsersQuery }), listUsers);

router.get('/moderation', canModerate, validate({ query: moderationQueueQuery }), moderationQueue);
router.post('/properties/:id/decision', canModerate, validate({ body: decisionSchema }), recordDecision);

export default router;
