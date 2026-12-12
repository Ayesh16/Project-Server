import { Router } from 'express';
import {
  createProperty,
  deleteProperty,
  getProperty,
  ownerAction,
  searchProperties,
  updateProperty,
} from '../controllers/property.controller.js';
import { authenticate, optionalAuthenticate, requirePermission } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { PERMISSIONS } from '../config/roles.js';
import { createPropertySchema, searchQuery, updatePropertySchema } from '../validators/property.validators.js';

const router = Router();
const canManage = [authenticate, requirePermission(PERMISSIONS.PROPERTY_MANAGE_OWN)];

// Public
router.get('/', validate({ query: searchQuery }), searchProperties);
router.get('/:id', optionalAuthenticate, getProperty);

// Owner / agent
router.post('/', authenticate, requirePermission(PERMISSIONS.PROPERTY_CREATE), validate({ body: createPropertySchema }), createProperty);
router.patch('/:id', ...canManage, validate({ body: updatePropertySchema }), updateProperty);
router.delete('/:id', ...canManage, deleteProperty);
router.post('/:id/submit', ...canManage, ownerAction('submit'));
router.post('/:id/pause', ...canManage, ownerAction('pause'));
router.post('/:id/resume', ...canManage, ownerAction('resume'));
router.post('/:id/mark-sold', ...canManage, ownerAction('mark_sold'));

export default router;
