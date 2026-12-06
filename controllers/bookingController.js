const mongoose = require('mongoose');
const Booking = require('../models/Booking');
const User = require('../models/User');
const Service = require('../models/Service');
const Counter = require('../models/Counter');
const asyncHandler = require('../utils/asyncHandler');
const { BOOKING_STATUSES, TRANSITIONS } = require('../utils/constants');
const { createNotification } = require('./notificationController');
const { emitToUsers } = require('../socket/socketHandler');

const populateBooking = (query) =>
  query
    .populate('customer', 'name phone area')
    .populate('provider', 'name phone area providerProfile.category providerProfile.hourlyRate providerProfile.ratingAvg')
    .populate('service', 'title category basePrice estimatedDuration');

// POST /api/bookings   (Customer)
const createBooking = asyncHandler(async (req, res) => {
  const { providerId, serviceId, area, address, scheduledDate, scheduledTime, notes } = req.body;

  if (!providerId || !serviceId || !address || !scheduledDate || !scheduledTime) {
    return res.status(400).json({ message: 'providerId, serviceId, address, scheduledDate and scheduledTime are required' });
  }
  if (!mongoose.isValidObjectId(providerId) || !mongoose.isValidObjectId(serviceId)) {
    return res.status(400).json({ message: 'Invalid providerId or serviceId' });
  }

  const [provider, service] = await Promise.all([
    User.findOne({ _id: providerId, role: 'Provider', 'providerProfile.verificationStatus': 'Verified' }),
    Service.findById(serviceId),
  ]);
  if (!provider) return res.status(404).json({ message: 'Verified provider not found' });
  if (!service) return res.status(404).json({ message: 'Service not found' });
  if (provider.providerProfile.category !== service.category) {
    return res.status(400).json({ message: `This provider does not offer ${service.category} services` });
  }

  const date = new Date(scheduledDate);
  if (Number.isNaN(date.getTime())) return res.status(400).json({ message: 'scheduledDate is not a valid date' });
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  if (date < today) return res.status(400).json({ message: 'scheduledDate cannot be in the past' });

  const year = new Date().getFullYear();
  const seq = await Counter.next(`booking-${year}`);

  const booking = await Booking.create({
    trackingNumber: `SH-${year}-${String(seq).padStart(4, '0')}`,
    customer: req.user._id,
    provider: provider._id,
    service: service._id,
    area: area || req.user.area,
    address,
    scheduledDate: date,
    scheduledTime,
    notes,
    amount: service.basePrice,
    statusHistory: [{ status: 'Requested', changedBy: req.user._id, role: req.user.role }],
  });

  await createNotification({
    recipient: provider._id,
    title: 'New booking request',
    message: `${req.user.name} requested "${service.title}" (${booking.trackingNumber}) on ${date.toDateString()}.`,
    bookingId: booking._id,
  });
  emitToUsers(req.app, [provider._id], 'new_booking_alert', {
    bookingId: booking._id,
    trackingNumber: booking.trackingNumber,
    service: service.title,
    customerName: req.user.name,
    scheduledDate: booking.scheduledDate,
    scheduledTime: booking.scheduledTime,
  });

  const populated = await populateBooking(Booking.findById(booking._id));
  res.status(201).json(populated);
});

// GET /api/bookings?status=   (own bookings; Admin sees all)
const getBookings = asyncHandler(async (req, res) => {
  const filter = {};
  if (req.user.role === 'Customer') filter.customer = req.user._id;
  if (req.user.role === 'Provider') filter.provider = req.user._id;
  if (req.query.status) {
    if (!BOOKING_STATUSES.includes(req.query.status)) return res.status(400).json({ message: 'Invalid status filter' });
    filter.status = req.query.status;
  }
  const bookings = await populateBooking(Booking.find(filter).sort({ createdAt: -1 }).limit(200));
  res.json({ count: bookings.length, bookings });
});

// GET /api/bookings/:id   (ownership checked by middleware)
const getBooking = asyncHandler(async (req, res) => {
  const booking = await populateBooking(Booking.findById(req.booking._id)).populate(
    'statusHistory.changedBy',
    'name role'
  );
  res.json(booking);
});

// PATCH /api/bookings/:id/status
const updateBookingStatus = asyncHandler(async (req, res) => {
  const next = req.body.status;
  if (!BOOKING_STATUSES.includes(next)) {
    return res.status(400).json({ message: `status must be one of: ${BOOKING_STATUSES.join(', ')}` });
  }

  const booking = req.booking;
  const current = booking.status;
  if (!(TRANSITIONS[current] || []).includes(next)) {
    return res.status(409).json({
      message: `Invalid transition: ${current} -> ${next}`,
      allowedNext: TRANSITIONS[current] || [],
    });
  }
  if (req.user.role === 'Customer' && next !== 'Cancelled') {
    return res.status(403).json({ message: 'Customers can only cancel their bookings' });
  }
  if (next === 'Cancelled' && booking.paymentStatus === 'Paid') {
    return res.status(409).json({ message: 'A paid booking cannot be cancelled (refunds are not supported in this demo)' });
  }

  // Atomic compare-and-set so two concurrent updates cannot both succeed.
  const filter = { _id: booking._id, status: current };
  if (next === 'Cancelled') filter.paymentStatus = 'Unpaid';

  const updated = await populateBooking(
    Booking.findOneAndUpdate(
      filter,
      {
        $set: { status: next },
        $push: { statusHistory: { status: next, changedBy: req.user._id, role: req.user.role, timestamp: new Date() } },
      },
      { new: true }
    )
  );
  if (!updated) return res.status(409).json({ message: 'Booking was changed by someone else. Please refresh and retry.' });

  const actorId = String(req.user._id);
  const parties = [booking.customer, booking.provider];
  await Promise.all(
    parties
      .filter((id) => String(id) !== actorId)
      .map((recipient) =>
        createNotification({
          recipient,
          title: `Booking ${next}`,
          message: `Booking ${booking.trackingNumber} is now "${next}" (updated by ${req.user.role}).`,
          bookingId: booking._id,
        })
      )
  );
  emitToUsers(req.app, parties, 'booking_status_updated', {
    bookingId: booking._id,
    trackingNumber: booking.trackingNumber,
    status: next,
    previousStatus: current,
    paymentStatus: updated.paymentStatus,
    updatedBy: { id: req.user._id, role: req.user.role },
    updatedAt: updated.updatedAt,
  });

  res.json(updated);
});

// PUT/DELETE /api/bookings/:id/history/:index  -> always rejected (append-only)
const rejectHistoryMutation = (req, res) =>
  res.status(405).json({ message: 'statusHistory is append-only: past entries cannot be edited or deleted' });

module.exports = { createBooking, getBookings, getBooking, updateBookingStatus, rejectHistoryMutation };
