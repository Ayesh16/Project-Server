import { Router } from 'express';
import { createEnquiry, getEnquiry, listMyEnquiries } from '../controllers/enquiry.controller.js';
import { authenticate, requirePermission } from '../middleware/auth.js';
import { enquiryLimiter } from '../middleware/rateLimit.js';
import { validate } from '../middleware/validate.js';
import { PERMISSIONS } from '../config/roles.js';
import { createEnquirySchema, myEnquiriesQuery } from '../validators/enquiry.validators.js';

// Enquiries require an account (BRD open decision 1, decided for the MVP):
// it gives every enquiry a verified email, a consent record, and an account
// to rate-limit, and lets the buyer follow its status (FR-035).
const router = Router();
router.use(authenticate);

router.post('/', requirePermission(PERMISSIONS.ENQUIRY_CREATE), enquiryLimiter, validate({ body: createEnquirySchema }), createEnquiry);
router.get('/mine', requirePermission(PERMISSIONS.ENQUIRY_VIEW_OWN), validate({ query: myEnquiriesQuery }), listMyEnquiries);
// After /mine, otherwise Express would treat "mine" as an :id.
// No permission check here: the controller only shows the enquiry to its two parties.
router.get('/:id', getEnquiry);

export default router;
