import { z } from 'zod';
import { REPORT_OUTCOMES, REPORT_REASONS, REPORT_RULES, REPORT_STATUS, REPORT_TARGET } from '../config/report.js';
import { objectId } from './enquiry.validators.js';

// POST /reports: about a listing { propertyId } OR about the buyer who sent an
// enquiry { enquiryId }. Exactly one of the two.
export const createReportSchema = z
  .object({
    propertyId: objectId.optional(),
    enquiryId: objectId.optional(),
    reason: z.string().trim().min(1, { error: 'Choose a reason' }),
    details: z.string().trim().max(REPORT_RULES.detailsMax).optional(),
  })
  .superRefine((data, ctx) => {
    if (Boolean(data.propertyId) === Boolean(data.enquiryId)) {
      ctx.addIssue({ code: 'custom', path: ['propertyId'], message: 'Report either a listing or an enquiry' });
      return;
    }
    const targetType = data.propertyId ? REPORT_TARGET.PROPERTY : REPORT_TARGET.USER;
    if (!REPORT_REASONS[targetType].includes(data.reason)) {
      ctx.addIssue({ code: 'custom', path: ['reason'], message: 'Choose one of the listed reasons' });
    }
    if (data.reason === 'other' && (data.details ?? '').length < REPORT_RULES.detailsMinForOther) {
      ctx.addIssue({
        code: 'custom',
        path: ['details'],
        message: `Tell us what is wrong (at least ${REPORT_RULES.detailsMinForOther} characters)`,
      });
    }
  });

// GET /admin/reports
export const reportQueueQuery = z.object({
  status: z.enum(Object.values(REPORT_STATUS)).default(REPORT_STATUS.OPEN),
  targetType: z.enum(Object.values(REPORT_TARGET)).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

// /admin/reports/:targetType/:targetId. The URL uses lower case ("property").
export const reportTargetParams = z.object({
  targetType: z.enum(['property', 'user']).transform((t) => (t === 'property' ? REPORT_TARGET.PROPERTY : REPORT_TARGET.USER)),
  targetId: objectId,
});

// POST /admin/reports/:targetType/:targetId/resolve
export const resolveReportsSchema = z.object({
  outcome: z.enum(REPORT_OUTCOMES),
  note: z
    .string()
    .trim()
    .min(REPORT_RULES.noteMin, { error: `Write a short note for the team (at least ${REPORT_RULES.noteMin} characters)` })
    .max(REPORT_RULES.noteMax),
});
