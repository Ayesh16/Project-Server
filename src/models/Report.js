import mongoose from 'mongoose';
import { REPORT_REASONS, REPORT_RULES, REPORT_STATUS, REPORT_TARGET } from '../config/report.js';
import { nextSequence } from './Counter.js';

const { Schema } = mongoose;

// One person's report about one listing or user (BRD section 9: reporter,
// target, reason, evidence, status and resolution).
//
// Several people may report the same listing. Each report is its own document
// (who said what, and when), and moderators see them grouped by target and
// decide once for the whole group.

const resolutionSchema = new Schema(
  {
    // Internal: seen by staff only, never by the reporter or the reported person.
    note: { type: String, required: true, maxlength: REPORT_RULES.noteMax },
    by: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    at: { type: Date, required: true },
  },
  { _id: false },
);

const reportSchema = new Schema(
  {
    reference: { type: String, unique: true }, // RP000001
    reporter: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    reporterRole: { type: String, required: true },

    targetType: { type: String, enum: Object.values(REPORT_TARGET), required: true },
    targetId: { type: Schema.Types.ObjectId, required: true },

    // Context, copied when the report is made (snapshots, like on enquiries):
    // the listing involved, and for a report about a buyer, the enquiry they
    // sent. The copy of the message is the evidence, even if the enquiry is
    // later closed.
    property: { type: Schema.Types.ObjectId, ref: 'Property' },
    propertyReference: String,
    propertyTitle: String,
    enquiry: { type: Schema.Types.ObjectId, ref: 'Enquiry' },
    enquiryReference: String,
    enquiryMessage: String,

    reason: {
      type: String,
      required: true,
      validate: {
        validator(value) {
          return REPORT_REASONS[this.targetType]?.includes(value) ?? false;
        },
        message: 'Not a valid reason for this kind of report',
      },
    },
    details: { type: String, trim: true, maxlength: REPORT_RULES.detailsMax },

    status: { type: String, enum: Object.values(REPORT_STATUS), default: REPORT_STATUS.OPEN },
    resolution: resolutionSchema,
  },
  {
    timestamps: true,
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

// The moderators' queue: open reports grouped by target.
reportSchema.index({ status: 1, targetType: 1, createdAt: 1 });
// Everything about one target (the detail page, and resolving it).
reportSchema.index({ targetType: 1, targetId: 1, status: 1 });
// The daily limit per reporter.
reportSchema.index({ reporter: 1, createdAt: -1 });

// One OPEN report per person per target. Reporting the same listing ten times
// would only make one person's complaint look like ten. Once it is resolved,
// they may report it again (perhaps something new happened). Partial index:
// only open reports count. The controller checks first for a friendly message;
// the index makes it hold even for two requests at the same instant.
reportSchema.index(
  { reporter: 1, targetType: 1, targetId: 1 },
  { unique: true, partialFilterExpression: { status: REPORT_STATUS.OPEN } },
);

reportSchema.pre('validate', async function assignReference() {
  if (this.isNew && !this.reference) {
    this.reference = `RP${String(await nextSequence('report')).padStart(6, '0')}`;
  }
});

export default mongoose.model('Report', reportSchema);
