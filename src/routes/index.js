import { Router } from 'express';
import { dbStatus } from '../config/db.js';
import authRoutes from './auth.routes.js';
import userRoutes from './user.routes.js';
import adminRoutes from './admin.routes.js';
import propertyRoutes from './property.routes.js';
import ownerRoutes from './owner.routes.js';
import enquiryRoutes from './enquiry.routes.js';
import notificationRoutes from './notification.routes.js';
import reportRoutes from './report.routes.js';

// Everything mounted here lives under /api/v1 (see app.js). A future breaking
// change can ship as /api/v2 while old clients keep working.
const router = Router();

// Health check: confirms the API is up and whether MongoDB is reachable.
router.get('/health', (req, res) => {
  res.json({ success: true, data: { status: 'ok', db: dbStatus() } });
});

router.use('/auth', authRoutes);
router.use('/users', userRoutes);
router.use('/properties', propertyRoutes);
router.use('/enquiries', enquiryRoutes);
router.use('/owner', ownerRoutes);
router.use('/notifications', notificationRoutes);
router.use('/reports', reportRoutes);
router.use('/admin', adminRoutes);

export default router;
