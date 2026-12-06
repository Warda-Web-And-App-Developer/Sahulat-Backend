const mongoose = require('mongoose');

const transactionSchema = new mongoose.Schema(
  {
    idempotencyKey: { type: String, required: true, unique: true },
    booking: { type: mongoose.Schema.Types.ObjectId, ref: 'Booking', required: true, index: true },
    customer: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    provider: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    amount: { type: Number, required: true, min: 0 },
    receiptNumber: { type: String, required: true, unique: true }, // RCP-2026-0001
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

module.exports = mongoose.models.Transaction || mongoose.model('Transaction', transactionSchema);
