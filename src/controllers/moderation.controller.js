import Property from '../models/Property.js';
import { PROPERTY_STATUS } from '../config/property.js';
import { applyAction } from '../services/listingWorkflow.js';
import { recordAudit } from '../services/audit.service.js';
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

  // TODO (FR-065): notify the owner by email once an email provider is chosen.
  // Until then the owner sees the decision and reason on their listing.

  res.json({ success: true, data: { property } });
}
