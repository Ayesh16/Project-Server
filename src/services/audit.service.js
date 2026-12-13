import AuditLog from '../models/AuditLog.js';

// The actor for things EstateHub does by itself (scheduled jobs).
export const SYSTEM_ACTOR = Object.freeze({ _id: undefined, role: 'system' });

export function recordAudit({ actor, action, target, reason, metadata }) {
  return AuditLog.create({
    actor: actor._id,
    actorRole: actor.role,
    action,
    // A Mongoose document knows its model name; a plain { _id, modelName }
    // stands in for a target that no longer exists.
    targetType: target.constructor.modelName ?? target.modelName,
    targetId: target._id,
    reason,
    metadata,
  });
}

// An audit entry as clients see it. Populate `actor` with 'name role' first,
// so the admin app can say "Meena (moderator) approved ...".
export function auditView(entry) {
  const actor = entry.actor?.name
    ? { id: entry.actor._id.toString(), name: entry.actor.name, role: entry.actor.role }
    : null;
  return {
    id: entry._id.toString(),
    actor,
    actorRole: entry.actorRole,
    action: entry.action,
    targetType: entry.targetType,
    targetId: entry.targetId.toString(),
    reason: entry.reason,
    metadata: entry.metadata,
    createdAt: entry.createdAt,
  };
}
