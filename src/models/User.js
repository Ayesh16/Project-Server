import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import { ROLES } from '../config/roles.js';

// bcrypt "cost": each +1 doubles the time to hash. 12 is about 0.2-0.3 s, slow
// enough to make guessing stolen hashes expensive, fast enough for logins.
const BCRYPT_COST = 12;

export const USER_STATUS = Object.freeze({ ACTIVE: 'active', SUSPENDED: 'suspended', CLOSED: 'closed' });

// Each consent is a record (what, which version of the document, when) rather
// than a true/false flag, so we can prove what a user agreed to (DPDP Act).
const consentSchema = new mongoose.Schema(
  {
    type: { type: String, enum: ['terms', 'privacy', 'marketing'], required: true },
    version: { type: String, required: true },
    accepted: { type: Boolean, required: true },
    at: { type: Date, default: Date.now },
  },
  { _id: false },
);

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 100 },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    phone: { type: String, trim: true },
    // select: false = never returned by queries unless asked for with .select('+passwordHash').
    passwordHash: { type: String, required: true, select: false },
    role: { type: String, enum: Object.values(ROLES), default: ROLES.BUYER, index: true },
    status: { type: String, enum: Object.values(USER_STATUS), default: USER_STATUS.ACTIVE, index: true },
    consents: { type: [consentSchema], default: [] },
    lastLoginAt: Date,
    // Email me about my listings and enquiries? In-app notifications are always
    // kept; account emails (password reset) are always sent.
    emailNotifications: { type: Boolean, default: true },
    // Every login token carries the sessionVersion it was issued with, and
    // middleware/auth.js refuses tokens with an older number. A password reset
    // adds 1, which logs out every device at once, including an attacker's.
    sessionVersion: { type: Number, default: 0 },
    passwordChangedAt: Date, // for the record (and support questions)
    // The pending "forgot password" link, if any. Only a SHA-256 hash of the
    // token is stored: someone who reads the database still cannot reset passwords.
    passwordReset: {
      type: new mongoose.Schema(
        { tokenHash: { type: String, required: true }, expiresAt: { type: Date, required: true }, requestedAt: Date },
        { _id: false },
      ),
      select: false,
    },
    // Set when the person closes their account (FR-036). `reason` is one of
    // CLOSURE_REASONS or empty. `dataErasedAt` is set once every related record
    // has been cleaned up; until then the housekeeping job keeps trying.
    closure: {
      type: new mongoose.Schema(
        { closedAt: { type: Date, required: true }, reason: String, dataErasedAt: Date },
        { _id: false },
      ),
    },
  },
  {
    timestamps: true, // adds createdAt / updatedAt automatically
    toJSON: {
      // Shape of a user whenever it is sent as JSON: expose `id`, hide internals.
      transform(doc, ret) {
        ret.id = ret._id.toString();
        delete ret._id;
        delete ret.__v;
        delete ret.passwordHash;
        delete ret.passwordReset;
        delete ret.sessionVersion;
        return ret;
      },
    },
  },
);

userSchema.statics.hashPassword = (plain) => bcrypt.hash(plain, BCRYPT_COST);

userSchema.methods.setPassword = async function setPassword(plain) {
  this.passwordHash = await User.hashPassword(plain);
};

userSchema.methods.checkPassword = function checkPassword(plain) {
  return bcrypt.compare(plain, this.passwordHash);
};

// Finds the user holding a reset token. Sparse: most users have no reset pending.
userSchema.index({ 'passwordReset.tokenHash': 1 }, { sparse: true });
// Finds closures whose clean-up was interrupted. Sparse: almost nobody has one.
userSchema.index({ 'closure.dataErasedAt': 1, 'closure.closedAt': 1 }, { sparse: true });

const User = mongoose.model('User', userSchema);
export default User;
