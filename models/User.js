const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const { ROLES, CATEGORIES, VERIFICATION_STATUSES } = require('../utils/constants');

const providerProfileSchema = new mongoose.Schema(
  {
    category: { type: String, enum: CATEGORIES },
    hourlyRate: { type: Number, min: 0, default: 0 },
    bio: { type: String, trim: true, maxlength: 1000, default: '' },
    experienceYears: { type: Number, min: 0, default: 0 },
    verificationStatus: { type: String, enum: VERIFICATION_STATUSES, default: 'Pending' },
    documentUrl: { type: String },
    ratingAvg: { type: Number, min: 0, max: 5, default: 0 },
    totalReviews: { type: Number, min: 0, default: 0 },
  },
  { _id: false }
);

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: [true, 'Name is required'], trim: true, maxlength: 100 },
    email: {
      type: String,
      required: [true, 'Email is required'],
      unique: true,
      lowercase: true,
      trim: true,
      match: [/^\S+@\S+\.\S+$/, 'Please provide a valid email'],
    },
    password: { type: String, required: [true, 'Password is required'], minlength: 6, select: false },
    phone: { type: String, trim: true },
    area: { type: String, trim: true },
    role: { type: String, enum: ROLES, default: 'Customer' },
    walletBalance: { type: Number, min: 0 }, // defaulted to 10000 for Customers in pre-validate
    providerProfile: { type: providerProfileSchema, default: undefined }, // only present for Providers
  },
  { timestamps: true }
);

userSchema.pre('validate', function setWalletDefault() {
  if (this.walletBalance === undefined || this.walletBalance === null) {
    this.walletBalance = this.role === 'Customer' ? 10000 : 0;
  }
});

userSchema.pre('save', async function hashPassword() {
  if (!this.isModified('password')) return;
  this.password = await bcrypt.hash(this.password, 10);
});

userSchema.methods.comparePassword = function comparePassword(plain) {
  return bcrypt.compare(plain, this.password);
};

userSchema.set('toJSON', {
  transform: (_doc, ret) => {
    delete ret.password;
    delete ret.__v;
    return ret;
  },
});

module.exports = mongoose.models.User || mongoose.model('User', userSchema);
