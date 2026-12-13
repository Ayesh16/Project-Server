import Property, { toSearchKey } from '../models/Property.js';
import AuditLog from '../models/AuditLog.js';
import { PROPERTY_STATUS } from '../config/property.js';
import { applyAction } from '../services/listingWorkflow.js';
import { auditView, recordAudit } from '../services/audit.service.js';
import { moderationMessage, notify } from '../services/notification.service.js';
import { escapeRegex } from '../utils/escapeRegex.js';
import AppError from '../utils/AppError.js';

// GET /api/v1/admin/moderation: listings waiting for review, oldest first (FR-061).
export async function moderationQueue(req, res) {
  const { status, page, limit } = req.validated.query;
  const filter = { status: status ?? { $in: [PROPERTY_STATUS.SUBMITTED, PROPERTY_STATUS.UNDER_REVIEW] } };

  const [properties, total] = await Promise.all([
    Property.find(filter)
      .sort({ 'moderation.submittedAt': 1, _id: 1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .populate('listedBy', 'name role'),
    Property.countDocuments(filter),
  ]);

  res.json({
    success: true,
    data: { properties },
    meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
  });
}

// GET /api/v1/admin/properties: every listing in any status, so moderators can
// find a LIVE listing to pause or remove (FR-063), not only queued ones.
export async function listAllProperties(req, res) {
  const { status, q, city, page, limit } = req.validated.query;
  const filter = {};
  if (status) filter.status = status;
  if (city) filter['location.cityKey'] = toSearchKey(city);
  if (q) {
    // A reference like "eh000012" finds that listing; anything else searches titles.
    if (/^EH\d{6}$/i.test(q)) filter.reference = q.toUpperCase();
    else filter.title = new RegExp(escapeRegex(q), 'i');
  }

  const [properties, total] = await Promise.all([
    Property.find(filter).sort({ updatedAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit).populate('listedBy', 'name role'),
    Property.countDocuments(filter),
  ]);

  res.json({
    success: true,
    data: { properties },
    meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
  });
}

// GET /api/v1/admin/properties/:id/history: the moderation decisions on one
// listing, newest first, so a moderator sees earlier feedback before deciding.
export async function propertyHistory(req, res) {
  const property = await Property.findById(req.params.id).select('_id');
  if (!property) throw new AppError(404, 'NOT_FOUND', 'Property not found.');
  const entries = await AuditLog.find({ targetType: 'Property', targetId: property._id })
    .sort({ createdAt: -1, _id: -1 })
    .limit(100)
    .populate('actor', 'name role');
  res.json({ success: true, data: { entries: entries.map(auditView) } });
}

// POST /api/v1/admin/properties/:id/decision  { action, reason }  (FR-063, FR-064, FR-068)
export async function recordDecision(req, res) {
  const { action, reason } = req.body;
  const property = await Property.findById(req.params.id);
  if (!property) throw new AppError(404, 'NOT_FOUND', 'Property not found.');

  // "pause" by a moderator is a different workflow action from an owner's pause,
  // because an owner must not be able to resume it.
  const workflowAction = action === 'pause' ? 'admin_pause' : action;
  const { from, to } = applyAction(property, workflowAction, { reason });

  await property.save();
  await recordAudit({
    actor: req.user,
    action: `property.${action}`,
    target: property,
    reason,
    metadata: { fromStatus: from, toStatus: to, reference: property.reference },
  });

  // FR-065: tell the owner. notify() never throws, so the decision stands even
  // if the email can't be sent.
  const message = moderationMessage(action, property, reason);
  if (message) await notify(property.listedBy, message);

  res.json({ success: true, data: { property } });
}
