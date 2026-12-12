import { Router } from 'express';
import { listUsers } from '../controllers/admin.controller.js';
import { authenticate, requirePermission } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { listUsersQuery } from '../validators/admin.validators.js';
import { PERMISSIONS } from '../config/roles.js';

const router = Router();

router.use(authenticate);

router.get('/users', requirePermission(PERMISSIONS.USER_VIEW), validate({ query: listUsersQuery }), listUsers);

export default router;
