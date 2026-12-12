import AuditLog from '../models/AuditLog.js';

export function recordAudit({ actor, action, target, reason, metadata }) {
  return AuditLog.create({
    actor: actor._id,
    actorRole: actor.role,
    action,
    targetType: target.constructor.modelName,
    targetId: target._id,
    reason,
    metadata,
  });
}
