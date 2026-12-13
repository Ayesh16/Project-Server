import mongoose from 'mongoose';
import { ROLES } from '../config/roles.js';
import { AMENITIES, CATEGORIES, FACING, FURNISHING, IMAGE_RULES, PROPERTY_STATUS, REQUIRED_SPECS } from '../config/property.js';
import { nextSequence } from './Counter.js';
import { publicUrl } from '../services/storage.service.js';

const { Schema } = mongoose;

// "Anna Nagar " → "anna nagar". Search compares these keys, so "chennai",
// "Chennai" and " CHENNAI" all match the same listings, and an index can be used.
export const toSearchKey = (s) => s?.trim().toLowerCase().replace(/\s+/g, ' ');

// Sub-schemas group related fields. _id: false = no separate id for the group.
const locationSchema = new Schema(
  {
    addressLine: { type: String, trim: true, maxlength: 200 }, // private: owner and staff only
    locality: { type: String, trim: true, maxlength: 100 },
    city: { type: String, trim: true, maxlength: 100 },
    district: { type: String, trim: true, maxlength: 100 },
    state: { type: String, default: 'Tamil Nadu', immutable: true }, // MVP is Tamil Nadu only (BR-01)
    pincode: { type: String, trim: true },
    localityKey: String,
    cityKey: String,
  },
  { _id: false },
);

const specsSchema = new Schema(
  {
    bedrooms: { type: Number, min: 0, max: 20 },
    bathrooms: { type: Number, min: 0, max: 20 },
    builtUpArea: { type: Number, min: 1 }, // sq ft
    plotArea: { type: Number, min: 1 }, // sq ft
    floor: { type: Number, min: -2, max: 200 },
    totalFloors: { type: Number, min: 1, max: 200 },
    facing: { type: String, enum: FACING },
    furnishing: { type: String, enum: FURNISHING },
    ageYears: { type: Number, min: 0, max: 200 },
  },
  { _id: false },
);

// Stores storage KEYS; URLs are built when the listing is sent (see serializeImages).
const imageSchema = new Schema({
  key: { type: String, required: true }, // full-size image
  thumbnailKey: { type: String, required: true }, // small version for search cards
  width: Number,
  height: Number,
  order: { type: Number, default: 0 }, // 0 = cover photo
});

// The image list as clients see it: sorted, with URLs, without storage keys.
function serializeImages(images = []) {
  return [...images]
    .sort((a, b) => a.order - b.order)
    .map((img) => ({
      id: img._id.toString(),
      url: publicUrl(img.key),
      thumbnailUrl: publicUrl(img.thumbnailKey),
      width: img.width,
      height: img.height,
      order: img.order,
    }));
}

// The latest moderation outcome, shown to the owner as feedback. The full
// history (including which moderator decided) is kept in the AuditLog.
const moderationSchema = new Schema(
  {
    submittedAt: Date,
    lastAction: { type: String, enum: ['approve', 'reject', 'request_changes', 'pause', 'remove'] },
    reason: String,
    decidedAt: Date,
  },
  { _id: false },
);

const propertySchema = new Schema(
  {
    reference: { type: String, unique: true }, // human-friendly id, e.g. EH000042 (FR-020)
    listedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    listerRole: { type: String, enum: Object.values(ROLES), required: true },

    title: { type: String, required: true, trim: true, maxlength: 120 },
    description: { type: String, trim: true, maxlength: 5000 },
    category: { type: String, enum: CATEGORIES, required: true },
    transactionType: { type: String, enum: ['sale'], default: 'sale' }, // rentals are out of MVP scope

    // Asking price in whole rupees. It is only displayed and compared, never used
    // in arithmetic, so an integer is exact. (Payments will use paise, per BRD section 9.)
    price: {
      type: Number,
      min: 1,
      validate: { validator: Number.isInteger, message: 'Price must be a whole number of rupees' },
    },

    location: { type: locationSchema, default: () => ({}) },
    specs: { type: specsSchema, default: () => ({}) },
    amenities: { type: [{ type: String, enum: AMENITIES }], default: [] },
    images: { type: [imageSchema], default: [] },

    status: { type: String, enum: Object.values(PROPERTY_STATUS), default: PROPERTY_STATUS.DRAFT },
    pausedBy: { type: String, enum: ['owner', 'admin'] },
    moderation: { type: moderationSchema, default: () => ({}) },
    publishedAt: Date, // first approval
    expiresAt: Date, // stops being public after this
    // The expiresAt value the "expires soon" reminder was sent for. Renewing
    // changes expiresAt, so the next reminder is due again automatically.
    expiryReminderFor: Date,
  },
  {
    timestamps: true,
    // Protects against lost updates: if two people load the same listing and both
    // save, the second save fails (409) instead of silently overwriting the first.
    optimisticConcurrency: true,
    toJSON: {
      transform(doc, ret) {
        ret.id = ret._id.toString();
        delete ret._id;
        delete ret.__v;
        ret.images = serializeImages(ret.images);
        if (ret.location) {
          delete ret.location.localityKey;
          delete ret.location.cityKey;
        }
        return ret;
      },
    },
  },
);

// Indexes match the queries we run most. Public search always filters on status
// first, then city/category, and sorts by price or date.
propertySchema.index({ status: 1, 'location.cityKey': 1, category: 1, price: 1 });
propertySchema.index({ status: 1, publishedAt: -1 });
propertySchema.index({ status: 1, 'moderation.submittedAt': 1 }); // moderation queue
propertySchema.index({ status: 1, expiresAt: 1 }); // the expiry job: live listings past their date
propertySchema.index({ listedBy: 1, createdAt: -1 }); // "my properties"

// Runs before every validation (and therefore before every save).
propertySchema.pre('validate', async function prepare() {
  this.location.cityKey = toSearchKey(this.location.city);
  this.location.localityKey = toSearchKey(this.location.locality);
  if (this.isNew && !this.reference) {
    this.reference = `EH${String(await nextSequence('property')).padStart(6, '0')}`;
  }
});

// Is this listing visible to the public right now? (BR-06)
propertySchema.methods.isPublic = function isPublic(now = new Date()) {
  return this.status === PROPERTY_STATUS.APPROVED && this.expiresAt > now;
};

// What still needs filling in before submission (FR-043). Empty array = ready.
propertySchema.methods.missingFieldsForSubmit = function missingFieldsForSubmit() {
  const missing = [];
  if (!this.title || this.title.length < 10) missing.push('title');
  if (!this.description || this.description.length < 30) missing.push('description');
  if (!this.price) missing.push('price');
  for (const f of ['locality', 'city', 'pincode']) if (!this.location?.[f]) missing.push(`location.${f}`);
  for (const f of REQUIRED_SPECS[this.category] ?? []) if (this.specs?.[f] == null) missing.push(`specs.${f}`);
  if (this.images.length < IMAGE_RULES.minImagesToSubmit) missing.push('images');
  return missing;
};

// The public view: no private address, moderation notes or internal fields (FR-024).
propertySchema.methods.toPublic = function toPublic() {
  const { addressLine, localityKey, cityKey, ...publicLocation } = this.location.toObject();
  const lister = this.populated('listedBy') ? { name: this.listedBy.name, role: this.listedBy.role } : undefined;
  return {
    id: this.id,
    reference: this.reference,
    title: this.title,
    description: this.description,
    category: this.category,
    transactionType: this.transactionType,
    price: this.price,
    location: publicLocation,
    specs: this.specs.toObject(),
    amenities: this.amenities,
    images: serializeImages(this.images),
    status: this.status,
    publishedAt: this.publishedAt,
    listedBy: lister,
  };
};

// A small card for lists of OTHER things (favourites, enquiries): enough to show
// and link to the listing, nothing private. `available` tells the buyer whether
// the listing can still be opened (it may since have been sold or expired).
propertySchema.methods.toSummary = function toSummary() {
  const [cover] = serializeImages(this.images);
  return {
    id: this.id,
    reference: this.reference,
    title: this.title,
    category: this.category,
    price: this.price,
    location: { locality: this.location.locality, city: this.location.city },
    thumbnailUrl: cover?.thumbnailUrl ?? null,
    available: this.isPublic(),
  };
};

export default mongoose.model('Property', propertySchema);
