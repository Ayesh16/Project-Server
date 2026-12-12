import { Router } from 'express';
import { listMyProperties } from '../controllers/property.controller.js';
import { listReceivedEnquiries, updateEnquiryStatus } from '../controllers/enquiry.controller.js';
import { authenticate, requirePermission } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { PERMISSIONS } from '../config/roles.js';
import { ownerListQuery } from '../validators/property.validators.js';
import { receivedEnquiriesQuery, updateEnquiryStatusSchema } from '../validators/enquiry.validators.js';

// Owner/agent portal endpoints.
const router = Router();
router.use(authenticate);

const canManageListings = requirePermission(PERMISSIONS.PROPERTY_MANAGE_OWN);
const canManageEnquiries = requirePermission(PERMISSIONS.ENQUIRY_MANAGE_RECEIVED);

router.get('/properties', canManageListings, validate({ query: ownerListQuery }), listMyProperties);

router.get('/enquiries', canManageEnquiries, validate({ query: receivedEnquiriesQuery }), listReceivedEnquiries);
router.patch('/enquiries/:id', canManageEnquiries, validate({ body: updateEnquiryStatusSchema }), updateEnquiryStatus);

export default router;
