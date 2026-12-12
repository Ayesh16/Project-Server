import Property, { toSearchKey } from '../models/Property.js';
import { PERMISSIONS, hasPermission } from '../config/roles.js';
import { PROPERTY_STATUS } from '../config/property.js';
import { applyAction, onOwnerEdit } from '../services/listingWorkflow.js';
import AppError from '../utils/AppError.js';

const LISTER_FIELDS = 'name role';
const notFound = () => new AppError(404, 'NOT_FOUND', 'Property not found.');

// Loads a listing the current user owns. Someone else's listing gives 404, not
// 403: "forbidden" would confirm that the listing exists.
async function findOwnProperty(req) {
  const property = await Property.findById(req.params.id);
  if (!property || !property.listedBy.equals(req.user._id)) throw notFound();
  return property;
}

// ── Public ──────────────────────────────────────────────────────────────────

// GET /api/v1/properties  (FR-010 to FR-014)
export async function searchProperties(req, res) {
  const q = req.validated.query;

  // Only live listings, ever (BR-06): approved AND not yet expired.
  const filter = { status: PROPERTY_STATUS.APPROVED, expiresAt: { $gt: new Date() } };
  if (q.city) filter['location.cityKey'] = toSearchKey(q.city);
  if (q.locality) filter['location.localityKey'] = toSearchKey(q.locality);
  if (q.category) filter.category = q.category;
  if (q.minPrice != null || q.maxPrice != null) {
    filter.price = {};
    if (q.minPrice != null) filter.price.$gte = q.minPrice;
    if (q.maxPrice != null) filter.price.$lte = q.maxPrice;
  }
  if (q.minBedrooms != null) filter['specs.bedrooms'] = { $gte: q.minBedrooms };
  if (q.minArea != null || q.maxArea != null) {
    // Plots are measured by plot area; everything else by built-up area.
    const field = q.category === 'plot' ? 'specs.plotArea' : 'specs.builtUpArea';
    filter[field] = {};
    if (q.minArea != null) filter[field].$gte = q.minArea;
    if (q.maxArea != null) filter[field].$lte = q.maxArea;
  }

  // _id as a tie-breaker keeps the order stable, so pages never repeat or skip items.
  const sort = {
    newest: { publishedAt: -1, _id: -1 },
    price_asc: { price: 1, _id: 1 },
    price_desc: { price: -1, _id: -1 },
  }[q.sort];

  const [properties, total] = await Promise.all([
    Property.find(filter).sort(sort).skip((q.page - 1) * q.limit).limit(q.limit).populate('listedBy', LISTER_FIELDS),
    Property.countDocuments(filter),
  ]);

  res.json({
    success: true,
    data: { properties: properties.map((p) => p.toPublic()) },
    meta: { page: q.page, limit: q.limit, total, totalPages: Math.ceil(total / q.limit) },
  });
}

// GET /api/v1/properties/:id
// The same URL serves three audiences:
//   - the public sees live listings only, without private fields;
//   - the owner sees their own listing in any status (preview, FR-045);
//   - moderators see any listing in full (FR-062).
export async function getProperty(req, res) {
  const property = await Property.findById(req.params.id).populate('listedBy', LISTER_FIELDS);
  if (!property) throw notFound();

  const user = req.user;
  const isOwner = user && property.listedBy._id.equals(user._id);
  const isModerator = user && hasPermission(user.role, PERMISSIONS.MODERATION_REVIEW);

  if (isOwner || isModerator) return res.json({ success: true, data: { property } });
  if (property.isPublic()) return res.json({ success: true, data: { property: property.toPublic() } });
  throw notFound();
}

// ── Owner / agent ───────────────────────────────────────────────────────────

// POST /api/v1/properties: always starts as a draft (FR-042).
export async function createProperty(req, res) {
  const property = await Property.create({ ...req.body, listedBy: req.user._id, listerRole: req.user.role });
  res.status(201).json({ success: true, data: { property } });
}

// PATCH /api/v1/properties/:id
export async function updateProperty(req, res) {
  const property = await findOwnProperty(req);
  onOwnerEdit(property); // checks the status allows editing; live listings go back to review

  const { location, specs, ...simpleFields } = req.body;
  property.set(simpleFields);
  // Merge nested groups so sending { specs: { bedrooms: 3 } } keeps the other specs.
  if (location) property.location = { ...property.location.toObject(), ...location };
  if (specs) property.specs = { ...property.specs.toObject(), ...specs };

  await property.save();
  res.json({ success: true, data: { property } });
}

// DELETE /api/v1/properties/:id: only drafts. Anything that has been
// submitted is kept for the moderation and audit history; pause it or mark it sold instead.
export async function deleteProperty(req, res) {
  const property = await findOwnProperty(req);
  if (property.status !== PROPERTY_STATUS.DRAFT) {
    throw new AppError(409, 'INVALID_STATUS', 'Only drafts can be deleted. Pause the listing or mark it sold instead.');
  }
  await property.deleteOne();
  res.status(204).end();
}

// POST /api/v1/properties/:id/{submit|pause|resume|mark-sold}
// One handler for all owner status actions; the workflow decides what is allowed.
export function ownerAction(action) {
  return async (req, res) => {
    const property = await findOwnProperty(req);
    applyAction(property, action);
    await property.save();
    res.json({ success: true, data: { property } });
  };
}

// GET /api/v1/owner/properties: the user's own listings in every status.
export async function listMyProperties(req, res) {
  const { status, page, limit } = req.validated.query;
  const filter = { listedBy: req.user._id };
  if (status) filter.status = status;

  const [properties, total] = await Promise.all([
    Property.find(filter).sort({ updatedAt: -1 }).skip((page - 1) * limit).limit(limit),
    Property.countDocuments(filter),
  ]);

  res.json({
    success: true,
    data: { properties },
    meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
  });
}
