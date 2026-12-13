import Enquiry from '../models/Enquiry.js';
import Property from '../models/Property.js';
import { LEGAL_VERSIONS } from '../config/legal.js';
import { ENQUIRY_RULES, ENQUIRY_TRANSITIONS, OPEN_ENQUIRY_STATUSES } from '../config/enquiry.js';
import { enquiryMessage, notify } from '../services/notification.service.js';
import AppError from '../utils/AppError.js';

const DAY_MS = 24 * 60 * 60 * 1000;
const notFound = () => new AppError(404, 'NOT_FOUND', 'Enquiry not found.');
const pageMeta = (page, limit, total) => ({ page, limit, total, totalPages: Math.ceil(total / limit) });

const duplicate = (reference) =>
  new AppError(
    409,
    'DUPLICATE_ENQUIRY',
    `You already have an open enquiry${reference ? ` (${reference})` : ''} for this property. The lister will contact you.`,
  );

// The same enquiry is shown differently to its two parties (FR-074).
// The property is always reduced to a summary: populate() loads the FULL listing,
// including the private address line, which must never reach the buyer.
function buyerView(enquiry) {
  const json = enquiry.toJSON();
  json.property = enquiry.property?.toSummary() ?? null;
  json.lister = enquiry.recipient ? { name: enquiry.recipient.name, role: enquiry.recipient.role } : null;
  delete json.recipient;
  delete json.buyer;
  return json;
}

function listerView(enquiry) {
  const json = enquiry.toJSON();
  json.property = enquiry.property?.toSummary() ?? null;
  delete json.recipient; // that's the lister themselves
  return json;
}

const WITH_PROPERTY = { path: 'property' };
const WITH_LISTER = { path: 'recipient', select: 'name role' };

// ── Buyer ───────────────────────────────────────────────────────────────────

// POST /api/v1/enquiries  (FR-025, FR-070 to FR-075)
export async function createEnquiry(req, res) {
  const { propertyId, type, message, phone, visit } = req.body;
  const buyer = req.user;

  // Only live listings accept enquiries. Anything else looks like it doesn't exist.
  const property = await Property.findById(propertyId);
  if (!property || !property.isPublic()) throw new AppError(404, 'NOT_FOUND', 'Property not found.');
  if (property.listedBy.equals(buyer._id)) {
    throw new AppError(400, 'OWN_LISTING', 'You cannot send an enquiry about your own listing.');
  }

  // Spam control (FR-075): a daily cap per account, counted in the database so it
  // survives restarts and works across several server instances.
  const sentToday = await Enquiry.countDocuments({ buyer: buyer._id, createdAt: { $gte: new Date(Date.now() - DAY_MS) } });
  if (sentToday >= ENQUIRY_RULES.dailyLimitPerBuyer) {
    throw new AppError(429, 'ENQUIRY_LIMIT', `You can send up to ${ENQUIRY_RULES.dailyLimitPerBuyer} enquiries a day. Please try again tomorrow.`);
  }

  // Duplicate handling (FR-075): one open enquiry per buyer per property.
  const open = await Enquiry.findOne({ buyer: buyer._id, property: property._id, status: { $in: OPEN_ENQUIRY_STATUSES } });
  if (open) throw duplicate(open.reference);

  let enquiry;
  try {
    enquiry = await Enquiry.create({
      property: property._id,
      propertyReference: property.reference,
      buyer: buyer._id,
      recipient: property.listedBy,
      type,
      message,
      visit,
      contact: { name: buyer.name, email: buyer.email, phone: phone ?? buyer.phone },
      consent: { version: LEGAL_VERSIONS.enquiryContact, at: new Date() },
    });
  } catch (err) {
    // Two identical requests at the same instant both pass the findOne above;
    // the unique partial index stops the second one.
    if (err.code === 11000 && err.keyPattern?.buyer) throw duplicate();
    throw err;
  }

  // FR-072: tell the lister (in-app, and by email unless they turned it off).
  await notify(property.listedBy, enquiryMessage(enquiry, property));

  await enquiry.populate([WITH_PROPERTY, WITH_LISTER]);
  res.status(201).json({ success: true, data: { enquiry: buyerView(enquiry) } });
}

// GET /api/v1/enquiries/mine  (FR-035)
export async function listMyEnquiries(req, res) {
  const { status, page, limit } = req.validated.query;
  const filter = { buyer: req.user._id };
  if (status) filter.status = status;

  const [enquiries, total] = await Promise.all([
    Enquiry.find(filter).sort({ createdAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit).populate([WITH_PROPERTY, WITH_LISTER]),
    Enquiry.countDocuments(filter),
  ]);
  res.json({ success: true, data: { enquiries: enquiries.map(buyerView) }, meta: pageMeta(page, limit, total) });
}

// GET /api/v1/enquiries/:id: only its buyer or its recipient; anyone else gets 404 (FR-074).
export async function getEnquiry(req, res) {
  const enquiry = await Enquiry.findById(req.params.id).populate([WITH_PROPERTY, WITH_LISTER]);
  if (!enquiry) throw notFound();

  const me = req.user._id;
  if (enquiry.buyer.equals(me)) return res.json({ success: true, data: { enquiry: buyerView(enquiry) } });
  if (enquiry.recipient._id.equals(me)) return res.json({ success: true, data: { enquiry: listerView(enquiry) } });
  throw notFound();
}

// ── Owner / agent ───────────────────────────────────────────────────────────

// GET /api/v1/owner/enquiries  (FR-050): enquiries about the user's listings.
export async function listReceivedEnquiries(req, res) {
  const { status, propertyId, page, limit } = req.validated.query;
  // Filtering by recipient (not by "properties I own") is both the access
  // rule and the index this query uses.
  const filter = { recipient: req.user._id };
  if (status) filter.status = status;
  if (propertyId) filter.property = propertyId;

  const [enquiries, total] = await Promise.all([
    Enquiry.find(filter).sort({ createdAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit).populate(WITH_PROPERTY),
    Enquiry.countDocuments(filter),
  ]);
  res.json({ success: true, data: { enquiries: enquiries.map(listerView) }, meta: pageMeta(page, limit, total) });
}

// PATCH /api/v1/owner/enquiries/:id  { status }  (FR-073)
export async function updateEnquiryStatus(req, res) {
  // Looking up by id AND recipient in one query: someone else's enquiry is
  // simply "not found".
  const enquiry = await Enquiry.findOne({ _id: req.params.id, recipient: req.user._id }).populate(WITH_PROPERTY);
  if (!enquiry) throw notFound();

  const { status } = req.body;
  if (enquiry.status !== status) {
    // Same status again is a harmless no-op (double click), so it isn't an error.
    if (!ENQUIRY_TRANSITIONS[enquiry.status].includes(status)) {
      throw new AppError(409, 'INVALID_STATUS', `A ${enquiry.status} enquiry cannot be marked ${status}.`);
    }
    enquiry.status = status;
    enquiry.statusChangedAt = new Date();
    await enquiry.save();
  }
  res.json({ success: true, data: { enquiry: listerView(enquiry) } });
}
