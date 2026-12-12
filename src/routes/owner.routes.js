import { Router } from 'express';
import { listMyProperties } from '../controllers/property.controller.js';
import { authenticate, requirePermission } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { PERMISSIONS } from '../config/roles.js';
import { ownerListQuery } from '../validators/property.validators.js';

// Owner/agent portal endpoints.
const router = Router();

router.use(authenticate, requirePermission(PERMISSIONS.PROPERTY_MANAGE_OWN));

router.get('/properties', validate({ query: ownerListQuery }), listMyProperties);

export default router;
