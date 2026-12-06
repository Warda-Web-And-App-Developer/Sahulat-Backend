const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const User = require('../models/User');
const Booking = require('../models/Booking');
const asyncHandler = require('../utils/asyncHandler');

// Verifies the Bearer JWT and attaches the user to req.user
const protect = asyncHandler(async (req, res, next) => {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return res.status(401).json({ message: 'Not authorized: token missing' });

  let decoded;
  try {
    decoded = jwt.verify(token, process.env.JWT_SECRET);
  } catch (err) {
    return res.status(401).json({ message: 'Not authorized: invalid or expired token' });
  }

  const user = await User.findById(decoded.id);
  if (!user) return res.status(401).json({ message: 'Not authorized: user no longer exists' });

  req.user = user;
  return next();
});

// Role gate: authorize('Admin'), authorize('Customer', 'Provider'), ...
const authorize = (...roles) => (req, res, next) => {
  if (!req.user || !roles.includes(req.user.role)) {
    return res.status(403).json({ message: `Role '${req.user?.role}' is not allowed to access this resource` });
  }
  return next();
};

// Only the booking's customer, its provider, or an Admin may touch a booking.
// Attaches the booking to req.booking.
const checkBookingOwnership = asyncHandler(async (req, res, next) => {
  const { id } = req.params;
  if (!mongoose.isValidObjectId(id)) return res.status(400).json({ message: 'Invalid booking id' });

  const booking = await Booking.findById(id);
  if (!booking) return res.status(404).json({ message: 'Booking not found' });

  const uid = String(req.user._id);
  const allowed =
    req.user.role === 'Admin' || String(booking.customer) === uid || String(booking.provider) === uid;
  if (!allowed) return res.status(403).json({ message: 'You do not have access to this booking' });

  req.booking = booking;
  return next();
});

module.exports = { protect, authorize, checkBookingOwnership };
