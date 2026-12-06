const router = require('express').Router();
const {
  createBooking, getBookings, getBooking, updateBookingStatus, rejectHistoryMutation,
} = require('../controllers/bookingController');
const { protect, authorize, checkBookingOwnership } = require('../middleware/authMiddleware');

router.use(protect);

router.route('/').post(authorize('Customer'), createBooking).get(getBookings);
router.get('/:id', checkBookingOwnership, getBooking);
router.patch('/:id/status', checkBookingOwnership, updateBookingStatus);

// statusHistory is append-only: any attempt to edit/delete past entries is rejected.
router.route('/:id/history/:index').put(rejectHistoryMutation).patch(rejectHistoryMutation).delete(rejectHistoryMutation);
router.route('/:id/history').put(rejectHistoryMutation).delete(rejectHistoryMutation);

module.exports = router;
