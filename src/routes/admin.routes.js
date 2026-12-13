import { Router } from 'express';
import { dashboardStats, listAudit, listUsers, updateUserStatus } from '../controllers/admin.controller.js';
import {
  listAllProperties, moderationQueue, propertyHistory, recordDecision,
} from '../controllers/moderation.controller.js';
import { reportCase, reportQueue, resolveReports } from '../controllers/report.controller.js';
import { authenticate, requirePermission } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { adminPropertiesQuery, auditQuery, listUsersQuery, userStatusSchema } from '../validators/admin.validators.js';
import { reportQueueQuery, reportTargetParams, resolveReportsSchema } from '../validators/report.validators.js';
import { decisionSchema, moderationQueueQuery } from '../validators/property.validators.js';
import { PERMISSIONS } from '../config/roles.js';

const router = Router();
const canModerate = requirePermission(PERMISSIONS.MODERATION_REVIEW);

// Every admin route needs a logged-in user whose role may use the admin portal;
// each route then checks its own, narrower permission.
router.use(authenticate, requirePermission(PERMISSIONS.ADMIN_PORTAL));

router.get('/stats', dashboardStats);

router.get('/users', requirePermission(PERMISSIONS.USER_VIEW), validate({ query: listUsersQuery }), listUsers);
router.patch(
  '/users/:id/status',
  requirePermission(PERMISSIONS.USER_MANAGE),
  validate({ body: userStatusSchema }),
  updateUserStatus,
);

router.get('/moderation', canModerate, validate({ query: moderationQueueQuery }), moderationQueue);
router.get('/properties', canModerate, validate({ query: adminPropertiesQuery }), listAllProperties);
router.get('/properties/:id/history', canModerate, propertyHistory);
router.post('/properties/:id/decision', canModerate, validate({ body: decisionSchema }), recordDecision);

const canReview = requirePermission(PERMISSIONS.REPORT_REVIEW);
router.get('/reports', canReview, validate({ query: reportQueueQuery }), reportQueue);
router.get('/reports/:targetType/:targetId', canReview, validate({ params: reportTargetParams }), reportCase);
router.post(
  '/reports/:targetType/:targetId/resolve',
  canReview,
  validate({ params: reportTargetParams, body: resolveReportsSchema }),
  resolveReports,
);

router.get('/audit', requirePermission(PERMISSIONS.AUDIT_VIEW), validate({ query: auditQuery }), listAudit);

export default router;
