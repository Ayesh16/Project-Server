import { z } from 'zod';
import { ENQUIRY_RULES, ENQUIRY_STATUS, ENQUIRY_TYPES, VISIT_TIME_SLOTS } from '../config/enquiry.js';
import { phone } from './auth.validators.js';

export const objectId = z.string().regex(/^[a-f\d]{24}$/i, { error: 'Not a valid id' });

const page = z.coerce.number().int().min(1).default(1);
const limit = z.coerce.number().int().min(1).max(50).default(20);

// Today's date in India as "YYYY-MM-DD". The server's clock runs in UTC, and
// between 00:00 and 05:30 IST the UTC date is still "yesterday", so we shift by
// +5:30 before reading the date. (India has no daylight saving, so this is exact.)
const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
export function istDate(daysFromToday = 0, now = Date.now()) {
  return new Date(now + IST_OFFSET_MS + daysFromToday * 86_400_000).toISOString().slice(0, 10);
}

export const createEnquirySchema = z
  .object({
    propertyId: objectId,
    type: z.enum(ENQUIRY_TYPES).default('enquiry'),
    message: z
      .string()
      .trim()
      .min(ENQUIRY_RULES.messageMin, { error: `Message must be at least ${ENQUIRY_RULES.messageMin} characters` })
      .max(ENQUIRY_RULES.messageMax),
    phone: phone.optional(), // defaults to the phone on the buyer's profile
    visit: z
      .object({
        preferredDate: z.iso.date({ error: 'Use the format YYYY-MM-DD' }),
        timeSlot: z.enum(VISIT_TIME_SLOTS),
      })
      .optional(),
    // The buyer must tick "share my contact details with the lister".
    shareContact: z.literal(true, { error: 'You must agree to share your contact details with the lister' }),
  })
  // Rules that involve more than one field go in superRefine.
  .superRefine((data, ctx) => {
    if (data.type === 'visit_request' && !data.visit) {
      ctx.addIssue({ code: 'custom', path: ['visit'], message: 'Choose a preferred date and time for the visit' });
    }
    if (data.type === 'enquiry' && data.visit) {
      ctx.addIssue({ code: 'custom', path: ['visit'], message: 'Only visit requests have a visit date' });
    }
    // ISO dates compare correctly as text: "2026-12-20" < "2027-01-05".
    const date = data.visit?.preferredDate;
    if (date && (date < istDate(1) || date > istDate(ENQUIRY_RULES.visitMaxDaysAhead))) {
      ctx.addIssue({
        code: 'custom',
        path: ['visit', 'preferredDate'],
        message: `Choose a date from tomorrow up to ${ENQUIRY_RULES.visitMaxDaysAhead} days ahead`,
      });
    }
  });

export const myEnquiriesQuery = z.object({
  status: z.enum(Object.values(ENQUIRY_STATUS)).optional(),
  page,
  limit,
});

export const receivedEnquiriesQuery = myEnquiriesQuery.extend({
  propertyId: objectId.optional(),
});

// The lister can only move an enquiry forward, never back to "new".
export const updateEnquiryStatusSchema = z.object({
  status: z.enum([ENQUIRY_STATUS.CONTACTED, ENQUIRY_STATUS.CLOSED]),
});
