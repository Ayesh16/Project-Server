import { Router } from 'express';
import { createReport } from '../controllers/report.controller.js';
import { authenticate, requirePermission } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { PERMISSIONS } from '../config/roles.js';
import { createReportSchema } from '../validators/report.validators.js';

// Reporting needs an account, for the same reasons as enquiries: it can be
// rate-limited, the reporter can be told the outcome, and a moderator can tell
// one person's complaint from many. The reported person never learns who it was.
const router = Router();
router.use(authenticate);

router.post('/', requirePermission(PERMISSIONS.REPORT_CREATE), validate({ body: createReportSchema }), createReport);

export default router;
