import { Router } from 'express';
import { getMe, updateMe } from '../controllers/user.controller.js';
import { authenticate, requirePermission } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { updateMeSchema } from '../validators/auth.validators.js';
import { PERMISSIONS } from '../config/roles.js';

const router = Router();

// Every route in this file needs a logged-in user.
router.use(authenticate);

router.get('/me', getMe);
router.patch('/me', requirePermission(PERMISSIONS.PROFILE_MANAGE_OWN), validate({ body: updateMeSchema }), updateMe);

export default router;
