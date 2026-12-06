const mongoose = require('mongoose');
const { BOOKING_STATUSES } = require('../utils/constants');

const historySchema = new mongoose.Schema(
  {
    status: { type: String, enum: BOOKING_STATUSES, required: true },
    changedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    role: { type: String, enum: ['Customer', 'Provider', 'Admin'], required: true },
    timestamp: { type: Date, default: Date.now },
  },
  { _id: false }
);

const bookingSchema = new mongoose.Schema(
  {
    trackingNumber: { type: String, unique: true, required: true }, // SH-2026-0001
    customer: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    provider: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    service: { type: mongoose.Schema.Types.ObjectId, ref: 'Service', required: true },
    area: { type: String, required: [true, 'Area is required'], trim: true },
    address: { type: String, required: [true, 'Address is required'], trim: true },
    scheduledDate: { type: Date, required: true },
    scheduledTime: { type: String, required: true, trim: true },
    notes: { type: String, trim: true, maxlength: 1000, default: '' },
    amount: { type: Number, required: true, min: 0 },
    paymentStatus: { type: String, enum: ['Unpaid', 'Paid'], default: 'Unpaid' },
    status: { type: String, enum: BOOKING_STATUSES, default: 'Requested' },
    statusHistory: { type: [historySchema], default: [] }, // append-only
  },
  { timestamps: true }
);

// ---- Append-only guard for statusHistory --------------------------------
const snapshot = (history) =>
  (history || []).map((h) => `${h.status}|${h.changedBy}|${new Date(h.timestamp).getTime()}`);

// Remember what was loaded from the DB...
bookingSchema.post('init', function remember(doc) {
  doc.$locals.historySnapshot = doc.statusHistory ? snapshot(doc.statusHistory) : null;
});

// ...and refuse a save that edits or removes any previously stored entry.
bookingSchema.pre('save', function guardHistory() {
  const old = this.$locals.historySnapshot;
  if (this.isNew || !old) return;
  const cur = snapshot(this.statusHistory);
  if (cur.length < old.length || old.some((v, i) => v !== cur[i])) {
    throw new Error('statusHistory is append-only: existing entries cannot be changed or removed');
  }
});
bookingSchema.post('save', function refresh(doc) {
  doc.$locals.historySnapshot = snapshot(doc.statusHistory);
});

// Query-level guard: only `$push` is allowed on statusHistory.
function guardHistoryUpdate() {
  const update = this.getUpdate() || {};
  const touches = (obj) =>
    obj && typeof obj === 'object' &&
    Object.keys(obj).some((k) => k === 'statusHistory' || k.startsWith('statusHistory.'));
  const ops = ['$set', '$unset', '$pull', '$pullAll', '$pop', '$inc', '$rename', '$setOnInsert'];
  if (touches(update) || ops.some((op) => touches(update[op]))) {
    throw new Error('statusHistory is append-only: existing entries cannot be changed or removed');
  }
}
['updateOne', 'updateMany', 'findOneAndUpdate', 'replaceOne', 'findOneAndReplace'].forEach((hook) =>
  bookingSchema.pre(hook, guardHistoryUpdate)
);

module.exports = mongoose.models.Booking || mongoose.model('Booking', bookingSchema);
