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
        return ret;
      },
    },
  },
);

userSchema.methods.setPassword = async function setPassword(plain) {
  this.passwordHash = await bcrypt.hash(plain, BCRYPT_COST);
};

userSchema.methods.checkPassword = function checkPassword(plain) {
  return bcrypt.compare(plain, this.passwordHash);
};

const User = mongoose.model('User', userSchema);
export default User;
