const mongoose = require('mongoose');
const User = require('../models/User');
const Booking = require('../models/Booking');
const Transaction = require('../models/Transaction');
const asyncHandler = require('../utils/asyncHandler');
const { VERIFICATION_STATUSES } = require('../utils/constants');
const { createNotification } = require('./notificationController');
const { emitToUsers } = require('../socket/socketHandler');

// GET /api/admin/providers?status=Pending
const listProviders = asyncHandler(async (req, res) => {
  const filter = { role: 'Provider' };
  if (req.query.status) {
    if (!VERIFICATION_STATUSES.includes(req.query.status)) return res.status(400).json({ message: 'Invalid status filter' });
    filter['providerProfile.verificationStatus'] = req.query.status;
  }
  const providers = await User.find(filter).sort({ createdAt: -1 });
  res.json({ count: providers.length, providers });
});

// PATCH /api/admin/providers/:id/verify   body: { status: "Verified" | "Rejected" } (default Verified)
const verifyProvider = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const status = req.body.status || 'Verified';
  if (!mongoose.isValidObjectId(id)) return res.status(400).json({ message: 'Invalid provider id' });
  if (!['Verified', 'Rejected', 'Pending'].includes(status)) {
    return res.status(400).json({ message: 'status must be Verified, Rejected or Pending' });
  }

  const provider = await User.findOneAndUpdate(
    { _id: id, role: 'Provider', providerProfile: { $exists: true } },
    { $set: { 'providerProfile.verificationStatus': status } },
    { new: true }
  );
  if (!provider) return res.status(404).json({ message: 'Provider not found' });

  await createNotification({
    recipient: provider._id,
    title: `Application ${status}`,
    message:
      status === 'Verified'
        ? 'Congratulations! Your provider profile has been verified. You can now receive bookings.'
        : `Your provider application was marked "${status}".`,
  });
  emitToUsers(req.app, [provider._id], 'provider_verification_updated', { status });

  res.json({ message: `Provider ${status.toLowerCase()}`, provider });
});

// GET /api/admin/stats
const getStats = asyncHandler(async (req, res) => {
  const toMap = (rows) => rows.reduce((acc, r) => ({ ...acc, [r._id || 'Unknown']: r.count }), {});

  const [byStatus, byArea, byCategory, revenue, users, pendingProviders, totalBookings] = await Promise.all([
    Booking.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]),
    Booking.aggregate([{ $group: { _id: '$area', count: { $sum: 1 } } }, { $sort: { count: -1 } }]),
    Booking.aggregate([
      { $lookup: { from: 'services', localField: 'service', foreignField: '_id', as: 'svc' } },
      { $unwind: '$svc' },
      { $group: { _id: '$svc.category', count: { $sum: 1 } } },
      { $sort: { count: -1 } },
    ]),
    Transaction.aggregate([{ $group: { _id: null, total: { $sum: '$amount' }, transactions: { $sum: 1 } } }]),
    User.aggregate([{ $group: { _id: '$role', count: { $sum: 1 } } }]),
    User.countDocuments({ role: 'Provider', 'providerProfile.verificationStatus': 'Pending' }),
    Booking.countDocuments(),
  ]);

  res.json({
    totalBookings,
    bookingsByStatus: toMap(byStatus),
    bookingsByCategory: toMap(byCategory),
    bookingsByArea: toMap(byArea),
    totalRevenue: revenue[0]?.total || 0, // simulated, in PKR
    totalTransactions: revenue[0]?.transactions || 0,
    usersByRole: toMap(users),
    pendingProviderApplications: pendingProviders,
  });
});

const listBookings = asyncHandler(async (req, res) => {
  const bookings = await Booking.find()
    .populate('customer', 'name')
    .populate('provider', 'name')
    .populate('service', 'title category')
    .sort({ createdAt: -1 });
  res.json({ count: bookings.length, bookings });
});

module.exports = { listProviders, verifyProvider, getStats, listBookings };
