import Report from '../models/Report.js';
import Property from '../models/Property.js';
import Enquiry from '../models/Enquiry.js';
import User, { USER_STATUS } from '../models/User.js';
import { REPORT_RULES, REPORT_STATUS, REPORT_TARGET } from '../config/report.js';
import { recordAudit } from '../services/audit.service.js';
import { notify, reportResolvedMessage } from '../services/notification.service.js';
import AppError from '../utils/AppError.js';

const DAY_MS = 24 * 60 * 60 * 1000;

const duplicate = (reference) =>
  new AppError(
    409,
    'DUPLICATE_REPORT',
    `You have already reported this${reference ? ` (${reference})` : ''}. Our team will review it.`,
  );

// What the person who reported sees: their own words and the status, nothing
// about other reports or the team's internal note.
const reporterView = (report) => ({
  id: report.id,
  reference: report.reference,
  targetType: report.targetType,
  propertyReference: report.propertyReference,
  enquiryReference: report.enquiryReference,
  reason: report.reason,
  details: report.details,
  status: report.status,
  createdAt: report.createdAt,
});

// ── Reporting (buyers, owners, agents) ─────────────────────────────────────

// POST /api/v1/reports  { propertyId | enquiryId, reason, details }  (BR-14)
export async function createReport(req, res) {
  const { propertyId, enquiryId, reason, details } = req.body;
  const reporter = req.user;

  let fields;
  if (propertyId) {
    // Only live listings can be reported: they are the ones the public sees.
    const property = await Property.findById(propertyId);
    if (!property || !property.isPublic()) throw new AppError(404, 'NOT_FOUND', 'Property not found.');
    if (property.listedBy.equals(reporter._id)) {
      throw new AppError(400, 'OWN_LISTING', 'You cannot report your own listing.');
    }
    fields = {
      targetType: REPORT_TARGET.PROPERTY,
      targetId: property._id,
      property: property._id,
      propertyReference: property.reference,
      propertyTitle: property.title,
    };
  } else {
    // A lister reports the buyer behind an enquiry THEY received. Looking up by
    // id AND recipient means nobody can report people they've never dealt with,
    // or learn anything about other people's enquiries (it's simply "not found").
    const enquiry = await Enquiry.findOne({ _id: enquiryId, recipient: reporter._id });
    if (!enquiry) throw new AppError(404, 'NOT_FOUND', 'Enquiry not found.');
    // A closed account can't send anything more, and its messages are erased,
    // so there is nothing left for a moderator to act on.
    if (await User.exists({ _id: enquiry.buyer, status: USER_STATUS.CLOSED })) {
      throw new AppError(409, 'ACCOUNT_CLOSED', 'This buyer has closed their EstateHub account, so there is nothing more to report.');
    }
    fields = {
      targetType: REPORT_TARGET.USER,
      targetId: enquiry.buyer,
      property: enquiry.property,
      propertyReference: enquiry.propertyReference,
      enquiry: enquiry._id,
      enquiryReference: enquiry.reference,
      enquiryMessage: enquiry.message,
    };
  }

  // Abuse control: reporting is free, so it needs a cap like enquiries do.
  const sentToday = await Report.countDocuments({ reporter: reporter._id, createdAt: { $gte: new Date(Date.now() - DAY_MS) } });
  if (sentToday >= REPORT_RULES.dailyLimitPerUser) {
    throw new AppError(429, 'REPORT_LIMIT', `You can send up to ${REPORT_RULES.dailyLimitPerUser} reports a day. Please try again tomorrow.`);
  }

  const open = await Report.findOne({
    reporter: reporter._id,
    targetType: fields.targetType,
    targetId: fields.targetId,
    status: REPORT_STATUS.OPEN,
  });
  if (open) throw duplicate(open.reference);

  let report;
  try {
    report = await Report.create({ ...fields, reporter: reporter._id, reporterRole: reporter.role, reason, details });
  } catch (err) {
    // Two identical requests at the same instant: the unique partial index stops the second.
    if (err.code === 11000 && err.keyPattern?.reporter) throw duplicate();
    throw err;
  }

  res.status(201).json({ success: true, data: { report: reporterView(report) } });
}

// ── Reviewing (staff with report:review) ──────────────────────────────────

// Short descriptions of targets for the staff screens. The user summary has no
// email or phone: a moderator judges the behaviour, not the contact details.
const propertyView = (p) => ({
  ...p.toSummary(),
  status: p.status,
  pausedBy: p.pausedBy,
  listedBy: p.listedBy?.name ? { name: p.listedBy.name, role: p.listedBy.role } : null,
});
const userView = (u) => ({ id: u.id, name: u.name, role: u.role, status: u.status, createdAt: u.createdAt });

async function loadTargets(keys) {
  const ids = (type) => keys.filter((k) => k.targetType === type).map((k) => k.targetId);
  const [properties, users] = await Promise.all([
    Property.find({ _id: { $in: ids(REPORT_TARGET.PROPERTY) } }).populate('listedBy', 'name role'),
    User.find({ _id: { $in: ids(REPORT_TARGET.USER) } }),
  ]);
  const byId = new Map([
    ...properties.map((p) => [p.id, propertyView(p)]),
    ...users.map((u) => [u.id, userView(u)]),
  ]);
  return (targetId) => byId.get(targetId.toString()) ?? null;
}

const staffReportView = (report) => {
  const json = report.toJSON();
  json.reporter = report.reporter?.name ? { id: report.reporter.id, name: report.reporter.name, role: report.reporter.role } : null;
  if (json.resolution) {
    const by = report.resolution.by;
    json.resolution.by = by?.name ? { name: by.name, role: by.role } : null;
  }
  return json;
};

// GET /api/v1/admin/reports?status=open&targetType=Property  (FR-066)
// One row per TARGET, not per report: if five people report the same listing,
// the moderator sees one case with "5 reports" and decides once.
// Open cases come fraud first, then oldest first; resolved ones newest first.
export async function reportQueue(req, res) {
  const { status, targetType, page, limit } = req.validated.query;
  const match = { status };
  if (targetType) match.targetType = targetType;

  const sort =
    status === REPORT_STATUS.OPEN ? { urgent: -1, firstReportedAt: 1, '_id.targetId': 1 } : { resolvedAt: -1, '_id.targetId': 1 };

  const [result] = await Report.aggregate([
    { $match: match },
    {
      $group: {
        _id: { targetType: '$targetType', targetId: '$targetId' },
        count: { $sum: 1 },
        reasons: { $addToSet: '$reason' },
        firstReportedAt: { $min: '$createdAt' },
        lastReportedAt: { $max: '$createdAt' },
        resolvedAt: { $max: '$resolution.at' },
        urgent: { $max: { $cond: [{ $eq: ['$reason', 'fraud'] }, 1, 0] } },
      },
    },
    { $sort: sort },
    { $facet: { items: [{ $skip: (page - 1) * limit }, { $limit: limit }], total: [{ $count: 'n' }] } },
  ]);

  const keys = result.items.map((i) => i._id);
  const targetOf = await loadTargets(keys);
  const cases = result.items.map((i) => ({
    targetType: i._id.targetType,
    targetId: i._id.targetId.toString(),
    target: targetOf(i._id.targetId),
    count: i.count,
    reasons: i.reasons.sort(),
    urgent: i.urgent === 1,
    firstReportedAt: i.firstReportedAt,
    lastReportedAt: i.lastReportedAt,
    resolvedAt: i.resolvedAt ?? null,
  }));
  const total = result.total[0]?.n ?? 0;

  res.json({ success: true, data: { cases }, meta: { page, limit, total, totalPages: Math.ceil(total / limit) } });
}

// GET /api/v1/admin/reports/:targetType/:targetId: everything reported about
// one listing or user, newest first, open and resolved.
export async function reportCase(req, res) {
  const { targetType, targetId } = req.validated.params;

  const [targetOf, reports, openCount] = await Promise.all([
    loadTargets([{ targetType, targetId }]),
    Report.find({ targetType, targetId })
      .sort({ createdAt: -1, _id: -1 })
      .limit(REPORT_RULES.reportsPerTargetShown)
      .populate('reporter', 'name role')
      .populate('resolution.by', 'name role'),
    Report.countDocuments({ targetType, targetId, status: REPORT_STATUS.OPEN }),
  ]);
  if (reports.length === 0) throw new AppError(404, 'NOT_FOUND', 'No reports about this.');

  res.json({
    success: true,
    data: { targetType, targetId, target: targetOf(targetId), openCount, reports: reports.map(staffReportView) },
  });
}

// POST /api/v1/admin/reports/:targetType/:targetId/resolve  { outcome, note }
// Resolves every open report about the target in one decision.
export async function resolveReports(req, res) {
  const { targetType, targetId } = req.validated.params;
  const { outcome, note } = req.body;

  // Each report is CLAIMED with its own atomic update ("set the outcome, but
  // only if it is still open"). If two moderators resolve at the same moment,
  // each report is resolved, audited and announced exactly once.
  const open = await Report.find({ targetType, targetId, status: REPORT_STATUS.OPEN }).select('_id');
  const resolution = { note, by: req.user._id, at: new Date() };
  const resolved = [];
  for (const { _id } of open) {
    const report = await Report.findOneAndUpdate(
      { _id, status: REPORT_STATUS.OPEN },
      { $set: { status: outcome, resolution } },
      { returnDocument: 'after' },
    );
    if (report) resolved.push(report);
  }
  if (resolved.length === 0) {
    throw new AppError(409, 'NOTHING_TO_RESOLVE', 'There are no open reports about this. Someone may have just resolved them.');
  }

  // FR-068: the decision goes into the target's own history, so it shows next
  // to the listing's moderation decisions (or the user's suspensions).
  const Model = targetType === REPORT_TARGET.PROPERTY ? Property : User;
  const target = (await Model.findById(targetId).select('_id reference email')) ?? { _id: targetId, modelName: targetType };
  await recordAudit({
    actor: req.user,
    action: `report.${outcome}`,
    target,
    reason: note,
    // reference names a listing, email a user, in the audit log (as for other entries).
    metadata: { reports: resolved.map((r) => r.reference), count: resolved.length, reference: target.reference, email: target.email },
  });

  // Each person who reported hears back. notify() never throws.
  for (const report of resolved) await notify(report.reporter, reportResolvedMessage(report, outcome));

  res.json({ success: true, data: { resolved: resolved.length, outcome } });
}
