import Property from '../models/Property.js';
import AppError from '../utils/AppError.js';

// Loads the listing in :id into req.property, if the logged-in user owns it.
// Someone else's listing gives 404, not 403: "forbidden" would confirm it exists.
//
// It runs BEFORE the file-upload middleware, so a stranger's upload is refused
// before any image is received or processed.
export async function loadOwnProperty(req, res, next) {
  const property = await Property.findById(req.params.id);
  if (!property || !property.listedBy.equals(req.user._id)) {
    throw new AppError(404, 'NOT_FOUND', 'Property not found.');
  }
  req.property = property;
  next();
}
