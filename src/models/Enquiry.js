import mongoose from 'mongoose';
import { ENQUIRY_STATUS, ENQUIRY_TYPES, OPEN_ENQUIRY_STATUSES, VISIT_TIME_SLOTS } from '../config/enquiry.js';
import { nextSequence } from './Counter.js';

const { Schema } = mongoose;

// A buyer's enquiry or visit request about one listing (BRD 7.7, FR-070).
//
// Some fields are SNAPSHOTS: copied at the moment of sending instead of looked
// up later. If the buyer later changes their phone number, the lister still sees
// the contact details the buyer actually agreed to share, and the record of
// what was shared (and under which consent wording) stays accurate.

const contactSchema = new Schema(
  {
    name: { type: String, required: true },
    email: { type: String, required: true },
    phone: String,
  },
  { _id: false },
);

const visitSchema = new Schema(
  {
    // A calendar day such as "2026-12-20", stored as text on purpose. It is not a
    // moment in time: a Date would be midnight UTC, which is 5:30 am in India and
    // can show up as the previous day in other time zones.
    preferredDate: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    timeSlot: { type: String, enum: VISIT_TIME_SLOTS, required: true },
  },
  { _id: false },
);

const enquirySchema = new Schema(
  {
    reference: { type: String, unique: true }, // EQ000001 (FR-071)
    property: { type: Schema.Types.ObjectId, ref: 'Property', required: true },
    propertyReference: { type: String, required: true }, // snapshot, e.g. EH000042
    buyer: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    // Who receives it: the listing's owner/agent at the time of sending.
    recipient: { type: Schema.Types.ObjectId, ref: 'User', required: true },

    type: { type: String, enum: ENQUIRY_TYPES, default: 'enquiry' },
    message: { type: String, required: true, trim: true, maxlength: 1000 },
    visit: visitSchema, // only for visit requests
    contact: { type: contactSchema, required: true }, // snapshot

    // Consent context (FR-070): the buyer agreed to share their contact details
    // with this lister, under this version of the wording.
    consent: {
      version: { type: String, required: true },
      at: { type: Date, required: true },
    },

    status: { type: String, enum: Object.values(ENQUIRY_STATUS), default: ENQUIRY_STATUS.NEW },
    statusChangedAt: Date,
  },
  {
    timestamps: true,
    optimisticConcurrency: true,
    toJSON: {
      transform(doc, ret) {
        ret.id = ret._id.toString();
        delete ret._id;
        delete ret.__v;
        return ret;
      },
    },
  },
);

enquirySchema.index({ recipient: 1, status: 1, createdAt: -1 }); // lister's inbox
enquirySchema.index({ buyer: 1, createdAt: -1 }); // "my enquiries" and the daily limit

// At most ONE open enquiry per buyer per property (FR-075, duplicate handling).
// A "partial" index only covers documents matching the filter, so closed
// enquiries don't count and the buyer can enquire again after one is closed.
// The controller checks this first to give a friendly message; the index is
// what makes it impossible even when two requests arrive at the same instant.
enquirySchema.index(
  { buyer: 1, property: 1 },
  { unique: true, partialFilterExpression: { status: { $in: OPEN_ENQUIRY_STATUSES } } },
);

enquirySchema.pre('validate', async function assignReference() {
  if (this.isNew && !this.reference) {
    this.reference = `EQ${String(await nextSequence('enquiry')).padStart(6, '0')}`;
  }
});

export default mongoose.model('Enquiry', enquirySchema);
