import mongoose from 'mongoose';

const { Schema } = mongoose;

// Something a user should know about: "your listing is live", "new enquiry"...
// (FR-065, FR-072). Each one appears in the website's notification list, and
// is usually also emailed (see services/notification.service.js).
//
// The text is stored ready to show, not rebuilt from the listing later: if the
// listing's title changes or it is deleted, the notification still reads the
// way it did when it was sent.

// Kept for 180 days, then MongoDB deletes them by itself (the TTL index below).
// Keeping personal data only as long as it is useful is part of DPDP compliance.
export const NOTIFICATION_RETENTION_DAYS = 180;

export const NOTIFICATION_TYPES = Object.freeze([
  'listing.approved',
  'listing.rejected',
  'listing.changes_requested',
  'listing.paused',
  'listing.removed',
  'listing.expiring',
  'listing.expired',
  'enquiry.received',
  'report.resolved',
]);

const notificationSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    type: { type: String, enum: NOTIFICATION_TYPES, required: true },
    title: { type: String, required: true, maxlength: 200 },
    body: { type: String, required: true, maxlength: 2000 },
    link: String, // a path on the customer website, e.g. "/portal/enquiries"
    readAt: Date, // empty = unread
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
    toJSON: {
      transform(doc, ret) {
        ret.id = ret._id.toString();
        delete ret._id;
        delete ret.__v;
        delete ret.user;
        return ret;
      },
    },
  },
);

// "My notifications, newest first" and "how many unread?"
notificationSchema.index({ user: 1, createdAt: -1 });
notificationSchema.index({ user: 1, readAt: 1 });
// TTL index: MongoDB checks about once a minute and deletes documents whose
// createdAt is older than this many seconds.
notificationSchema.index({ createdAt: 1 }, { expireAfterSeconds: NOTIFICATION_RETENTION_DAYS * 24 * 60 * 60 });

const Notification = mongoose.model('Notification', notificationSchema);
export default Notification;
