import { Router } from 'express';
import {
  createProperty,
  deleteProperty,
  getProperty,
  ownerAction,
  searchProperties,
  updateProperty,
} from '../controllers/property.controller.js';
import { addImages, deleteImage, reorderImages } from '../controllers/image.controller.js';
import { addFavourite, removeFavourite } from '../controllers/favourite.controller.js';
import { authenticate, optionalAuthenticate, requirePermission } from '../middleware/auth.js';
import { loadOwnProperty } from '../middleware/ownProperty.js';
import { uploadPropertyImages } from '../middleware/upload.js';
import { validate } from '../middleware/validate.js';
import { PERMISSIONS } from '../config/roles.js';
import {
  createPropertySchema,
  reorderImagesSchema,
  searchQuery,
  updatePropertySchema,
} from '../validators/property.validators.js';

const router = Router();

// Logged in, allowed to manage listings, and this listing is theirs (else 404).
const ownListing = [authenticate, requirePermission(PERMISSIONS.PROPERTY_MANAGE_OWN), loadOwnProperty];

// Public
router.get('/', validate({ query: searchQuery }), searchProperties);
router.get('/:id', optionalAuthenticate, getProperty);

// Owner / agent
router.post('/', authenticate, requirePermission(PERMISSIONS.PROPERTY_CREATE), validate({ body: createPropertySchema }), createProperty);
router.patch('/:id', ...ownListing, validate({ body: updatePropertySchema }), updateProperty);
router.delete('/:id', ...ownListing, deleteProperty);
router.post('/:id/submit', ...ownListing, ownerAction('submit'));
router.post('/:id/pause', ...ownListing, ownerAction('pause'));
router.post('/:id/resume', ...ownListing, ownerAction('resume'));
router.post('/:id/mark-sold', ...ownListing, ownerAction('mark_sold'));
router.post('/:id/renew', ...ownListing, ownerAction('renew'));

// Images (FR-044). The ownership check runs before multer reads the upload.
router.post('/:id/images', ...ownListing, uploadPropertyImages, addImages);
router.put('/:id/images/order', ...ownListing, validate({ body: reorderImagesSchema }), reorderImages);
router.delete('/:id/images/:imageId', ...ownListing, deleteImage);

// Favourites (FR-034), for buyers
const canFavourite = [authenticate, requirePermission(PERMISSIONS.FAVOURITE_MANAGE)];
router.put('/:id/favourite', ...canFavourite, addFavourite);
router.delete('/:id/favourite', ...canFavourite, removeFavourite);

export default router;
