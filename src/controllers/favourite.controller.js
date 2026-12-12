import Favourite from '../models/Favourite.js';
import Property from '../models/Property.js';
import { FAVOURITE_RULES } from '../config/enquiry.js';
import AppError from '../utils/AppError.js';

// PUT /api/v1/properties/:id/favourite
//
// PUT, not POST, because saving is IDEMPOTENT: doing it twice leaves the same
// result as doing it once. A double-click or a retried request on a flaky
// mobile connection must not fail or create a second copy.
// Response: 201 if newly saved, 200 if it was already saved.
export async function addFavourite(req, res) {
  const property = await Property.findById(req.params.id);
  // Only live listings can be saved; drafts and others look like they don't exist.
  if (!property || !property.isPublic()) throw new AppError(404, 'NOT_FOUND', 'Property not found.');

  const user = req.user._id;
  const already = await Favourite.exists({ user, property: property._id });
  if (already) return res.json({ success: true, data: { favourited: true } });

  if ((await Favourite.countDocuments({ user })) >= FAVOURITE_RULES.maxPerUser) {
    throw new AppError(400, 'FAVOURITES_LIMIT', `You can save up to ${FAVOURITE_RULES.maxPerUser} properties. Remove some first.`);
  }

  try {
    await Favourite.create({ user, property: property._id });
  } catch (err) {
    // A parallel request saved it a moment ago: the outcome is what was asked for.
    if (err.code !== 11000) throw err;
  }
  res.status(201).json({ success: true, data: { favourited: true } });
}

// DELETE /api/v1/properties/:id/favourite
// Also idempotent: removing something that isn't saved is not an error. It
// works whatever the listing's status, so buyers can clean up sold listings.
export async function removeFavourite(req, res) {
  await Favourite.deleteOne({ user: req.user._id, property: req.params.id });
  res.status(204).end();
}

// GET /api/v1/users/me/favourites
// Listings that are no longer live (sold, expired, paused) stay in the list
// with available: false, so the buyer understands why they can't open them.
export async function listFavourites(req, res) {
  const { page, limit } = req.validated.query;
  const filter = { user: req.user._id };

  const [favourites, total] = await Promise.all([
    Favourite.find(filter).sort({ createdAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit).populate('property'),
    Favourite.countDocuments(filter),
  ]);

  const items = favourites
    .filter((f) => f.property) // the listing no longer exists at all
    .map((f) => ({ savedAt: f.createdAt, property: f.property.toSummary() }));

  res.json({
    success: true,
    data: { favourites: items },
    meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
  });
}

// GET /api/v1/users/me/favourites/ids
// Just the ids, so a search results page can show filled hearts on saved
// listings with one small request instead of one request per card.
export async function listFavouriteIds(req, res) {
  const ids = await Favourite.find({ user: req.user._id }).distinct('property');
  res.json({ success: true, data: { propertyIds: ids.map(String) } });
}
