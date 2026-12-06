const mongoose = require('mongoose');
const Booking = require('../models/Booking');
const User = require('../models/User');
const Transaction = require('../models/Transaction');
const Counter = require('../models/Counter');
const asyncHandler = require('../utils/asyncHandler');
const { createNotification } = require('./notificationController');
const { emitToUsers } = require('../socket/socketHandler');

// POST /api/payments/pay   body: { bookingId, idempotencyKey? }  (Customer)
// Simulated wallet payment. Idempotent: repeating the call returns the same receipt (200)
// and never deducts twice.
const pay = asyncHandler(async (req, res) => {
  const { bookingId } = req.body;
  if (!mongoose.isValidObjectId(bookingId)) return res.status(400).json({ message: 'A valid bookingId is required' });

  const idempotencyKey = String(req.body.idempotencyKey || req.headers['idempotency-key'] || `pay-${bookingId}`).trim();
  const alreadyPaid = (tx) =>
    res.status(200).json({ message: 'Payment already processed', duplicate: true, transaction: tx, walletBalance: req.user.walletBalance });

  // 1) Same idempotency key -> return the existing receipt.
  const byKey = await Transaction.findOne({ idempotencyKey });
  if (byKey) {
    if (String(byKey.customer) !== String(req.user._id) || String(byKey.booking) !== String(bookingId)) {
      return res.status(409).json({ message: 'Idempotency key was already used for a different payment' });
    }
    return alreadyPaid(byKey);
  }

  // 2) Load + validate booking.
  const booking = await Booking.findById(bookingId);
  if (!booking) return res.status(404).json({ message: 'Booking not found' });
  if (String(booking.customer) !== String(req.user._id)) {
    return res.status(403).json({ message: 'You can only pay for your own bookings' });
  }
  if (booking.paymentStatus === 'Paid') {
    const existing = await Transaction.findOne({ booking: booking._id });
    if (existing) return alreadyPaid(existing);
  }
  if (booking.status === 'Cancelled') return res.status(409).json({ message: 'Cancelled bookings cannot be paid' });
  if (booking.status === 'Requested') {
    return res.status(409).json({ message: 'The provider has not accepted this booking yet' });
  }

  // 3) Atomically claim the booking so concurrent requests cannot both pay.
  const claimed = await Booking.findOneAndUpdate(
    { _id: booking._id, customer: req.user._id, paymentStatus: 'Unpaid', status: { $nin: ['Cancelled', 'Requested'] } },
    { $set: { paymentStatus: 'Paid' } },
    { new: true }
  );
  if (!claimed) {
    const existing = await Transaction.findOne({ booking: booking._id });
    if (existing) return alreadyPaid(existing);
    return res.status(409).json({ message: 'Payment is already being processed or the booking is no longer payable' });
  }

  const { amount } = claimed;
  const revertClaim = () => Booking.updateOne({ _id: claimed._id }, { $set: { paymentStatus: 'Unpaid' } });

  // 4) Debit the customer only if the wallet covers it.
  const debited = await User.findOneAndUpdate(
    { _id: req.user._id, walletBalance: { $gte: amount } },
    { $inc: { walletBalance: -amount } },
    { new: true }
  );
  if (!debited) {
    await revertClaim();
    return res.status(402).json({ message: 'Insufficient wallet balance', required: amount, balance: req.user.walletBalance });
  }

  // 5) Credit provider + write receipt; compensate on failure.
  let providerCredited = false;
  let transaction;
  try {
    await User.updateOne({ _id: claimed.provider }, { $inc: { walletBalance: amount } });
    providerCredited = true;

    const year = new Date().getFullYear();
    const seq = await Counter.next(`receipt-${year}`);
    transaction = await Transaction.create({
      idempotencyKey,
      booking: claimed._id,
      customer: claimed.customer,
      provider: claimed.provider,
      amount,
      receiptNumber: `RCP-${year}-${String(seq).padStart(4, '0')}`,
    });
  } catch (err) {
    await Promise.allSettled([
      User.updateOne({ _id: req.user._id }, { $inc: { walletBalance: amount } }),
      providerCredited ? User.updateOne({ _id: claimed.provider }, { $inc: { walletBalance: -amount } }) : null,
      revertClaim(),
    ]);
    throw err;
  }

  await createNotification({
    recipient: claimed.provider,
    title: 'Payment received',
    message: `PKR ${amount} received for booking ${claimed.trackingNumber} (${transaction.receiptNumber}).`,
    bookingId: claimed._id,
  });
  emitToUsers(req.app, [claimed.customer, claimed.provider], 'booking_status_updated', {
    bookingId: claimed._id,
    trackingNumber: claimed.trackingNumber,
    status: claimed.status,
    paymentStatus: 'Paid',
    updatedAt: new Date(),
  });

  res.status(201).json({
    message: 'Payment successful',
    duplicate: false,
    transaction,
    booking: claimed,
    walletBalance: debited.walletBalance,
  });
});

module.exports = { pay };
