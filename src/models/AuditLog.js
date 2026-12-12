import mongoose from 'mongoose';

// Who did what, to what, when and why (FR-068). Entries are only ever inserted,
// never edited or deleted, so they remain a trustworthy history.
const auditLogSchema = new mongoose.Schema(
  {
    // No actor = done automatically by EstateHub (actorRole 'system'), such as
    // the scheduled job that expires listings.
    actor: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    actorRole: { type: String, required: true },
    action: { type: String, required: true }, // e.g. 'property.approve'
    targetType: { type: String, required: true }, // e.g. 'Property'
    targetId: { type: mongoose.Schema.Types.ObjectId, required: true },
    reason: String,
    metadata: mongoose.Schema.Types.Mixed, // e.g. { fromStatus, toStatus }
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

auditLogSchema.index({ targetType: 1, targetId: 1, createdAt: -1 });
auditLogSchema.index({ actor: 1, createdAt: -1 });
auditLogSchema.index({ createdAt: -1 }); // the audit log screen: newest first

export default mongoose.model('AuditLog', auditLogSchema);
