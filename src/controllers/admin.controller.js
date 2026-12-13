import User, { USER_STATUS } from '../models/User.js';
import Property from '../models/Property.js';
import AuditLog from '../models/AuditLog.js';
import Report from '../models/Report.js';
import { REPORT_STATUS } from '../config/report.js';
import { PERMISSIONS, STAFF_ROLES, hasPermission } from '../config/roles.js';
import { PROPERTY_STATUS } from '../config/property.js';
import { auditView, recordAudit } from '../services/audit.service.js';
import { escapeRegex } from '../utils/escapeRegex.js';
import AppError from '../utils/AppError.js';

const pageMeta = (page, limit, total) => ({ page, limit, total, totalPages: Math.ceil(total / limit) });

// ── Dashboard ────────────────────────────────────────────────────────────

// GET /api/v1/admin/stats: counts for the operations dashboard. Each section
// is included only if the user's role may see that area, so one endpoint
// serves a moderator and a support agent without leaking anything.
export async function dashboardStats(req, res) {
  const can = (p) => hasPermission(req.user.role, p);
  const data = {};

  if (can(PERMISSIONS.MODERATION_REVIEW)) {
    const [byStatus, oldest] = await Promise.all([
      Property.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]),
      Property.findOne({ status: { $in: [PROPERTY_STATUS.SUBMITTED, PROPERTY_STATUS.UNDER_REVIEW] } })
        .sort({ 'moderation.submittedAt': 1 })
        .select('moderation.submittedAt'),
    ]);
    data.listings = {
      byStatus: Object.fromEntries(byStatus.map((s) => [s._id, s.count])),
      oldestWaitingSince: oldest?.moderation?.submittedAt ?? null,
    };
  }

  if (can(PERMISSIONS.USER_VIEW)) {
    const weekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
    const [byRole, suspended, newThisWeek] = await Promise.all([
      User.aggregate([{ $group: { _id: '$role', count: { $sum: 1 } } }]),
      User.countDocuments({ status: USER_STATUS.SUSPENDED }),
      User.countDocuments({ createdAt: { $gte: weekAgo } }),
    ]);
    data.users = { byRole: Object.fromEntries(byRole.map((r) => [r._id, r.count])), suspended, newThisWeek };
  }

  if (can(PERMISSIONS.REPORT_REVIEW)) {
    const [open, targets, oldest] = await Promise.all([
      Report.countDocuments({ status: REPORT_STATUS.OPEN }),
      Report.distinct('targetId', { status: REPORT_STATUS.OPEN }),
      Report.findOne({ status: REPORT_STATUS.OPEN }).sort({ createdAt: 1 }).select('createdAt'),
    ]);
    data.reports = { open, openCases: targets.length, oldestOpenSince: oldest?.createdAt ?? null };
  }

  if (can(PERMISSIONS.AUDIT_VIEW)) {
    const recent = await AuditLog.find().sort({ createdAt: -1, _id: -1 }).limit(5).populate('actor', 'name role');
    data.recentActions = recent.map(auditView);
  }

  res.json({ success: true, data });
}

// ── Users ────────────────────────────────────────────────────────────

// GET /api/v1/admin/users?page=1&limit=20&role=agent&status=active&q=priya
export async function listUsers(req, res) {
  const { page, limit, role, status, q } = req.validated.query;

  const filter = {};
  if (role) filter.role = role;
  if (status) filter.status = status;
  if (q) {
    const rx = new RegExp(escapeRegex(q), 'i');
    filter.$or = [{ name: rx }, { email: rx }];
  }

  // Run the page query and the total count in parallel.
  const [users, total] = await Promise.all([
    User.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit),
    User.countDocuments(filter),
  ]);

  res.json({ success: true, data: { users }, meta: pageMeta(page, limit, total) });
}

// PATCH /api/v1/admin/users/:id/status  { status: 'suspended' | 'active', reason }
// A suspended user is logged out on their next request, because authenticate()
// re-reads the user from the database every time.
export async function updateUserStatus(req, res) {
  const { status, reason } = req.body;
  const target = await User.findById(req.params.id);
  if (!target) throw new AppError(404, 'NOT_FOUND', 'User not found.');

  // Locking yourself out (or quietly re-enabling yourself) is never right.
  if (target._id.equals(req.user._id)) {
    throw new AppError(400, 'OWN_ACCOUNT', 'You cannot change the status of your own account.');
  }
  // Least privilege: changing a STAFF account needs the super-admin permission,
  // so an ops admin cannot suspend the moderators (or another admin).
  if (STAFF_ROLES.includes(target.role) && !hasPermission(req.user.role, PERMISSIONS.ADMIN_MANAGE)) {
    throw new AppError(403, 'FORBIDDEN', 'Only a super admin can change staff accounts.');
  }
  if (target.status === USER_STATUS.CLOSED) {
    throw new AppError(409, 'INVALID_STATUS', 'This account is closed and cannot be changed here.');
  }

  // Asking for the status it already has changes nothing and logs nothing.
  if (target.status !== status) {
    const from = target.status;
    target.status = status;
    await target.save();
    await recordAudit({
      actor: req.user,
      action: status === USER_STATUS.SUSPENDED ? 'user.suspend' : 'user.reactivate',
      target,
      reason,
      metadata: { fromStatus: from, toStatus: status, email: target.email },
    });
  }

  res.json({ success: true, data: { user: target } });
}

// ── Audit log ────────────────────────────────────────────────────────────

// GET /api/v1/admin/audit  (FR-068) newest first.
export async function listAudit(req, res) {
  const { page, limit, targetType, targetId, action } = req.validated.query;
  const filter = {};
  if (targetType) filter.targetType = targetType;
  if (targetId) filter.targetId = targetId;
  // "user." matches every user action; "property.approve" matches exactly.
  if (action) filter.action = action.endsWith('.') ? new RegExp(`^${escapeRegex(action)}`) : action;

  const [entries, total] = await Promise.all([
    AuditLog.find(filter).sort({ createdAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit).populate('actor', 'name role'),
    AuditLog.countDocuments(filter),
  ]);

  res.json({ success: true, data: { entries: entries.map(auditView) }, meta: pageMeta(page, limit, total) });
}
