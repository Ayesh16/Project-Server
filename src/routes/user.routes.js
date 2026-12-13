import { Router } from 'express';
import { closeMyAccount, getClosureSummary, getMe, updateMe } from '../controllers/user.controller.js';
import { listFavouriteIds, listFavourites } from '../controllers/favourite.controller.js';
import { authenticate, requirePermission } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { closeAccountLimiter } from '../middleware/rateLimit.js';
import { closeAccountSchema, updateMeSchema } from '../validators/auth.validators.js';
import { favouritesQuery } from '../validators/favourite.validators.js';
import { PERMISSIONS } from '../config/roles.js';

const router = Router();

// Every route in this file needs a logged-in user.
router.use(authenticate);

router.get('/me', getMe);
router.patch('/me', requirePermission(PERMISSIONS.PROFILE_MANAGE_OWN), validate({ body: updateMeSchema }), updateMe);

const canClose = requirePermission(PERMISSIONS.ACCOUNT_CLOSE_OWN);
router.get('/me/closure', canClose, getClosureSummary);
router.post('/me/close', canClose, closeAccountLimiter, validate({ body: closeAccountSchema }), closeMyAccount);

const canFavourite = requirePermission(PERMISSIONS.FAVOURITE_MANAGE);
router.get('/me/favourites', canFavourite, validate({ query: favouritesQuery }), listFavourites);
router.get('/me/favourites/ids', canFavourite, listFavouriteIds);

export default router;
