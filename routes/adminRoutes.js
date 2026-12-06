const router = require('express').Router();
const { listProviders, verifyProvider, getStats, listBookings } = require('../controllers/adminController');
const { protect, authorize } = require('../middleware/authMiddleware');

router.use(protect, authorize('Admin'));

router.get('/stats', getStats);
router.get('/bookings', listBookings);
router.get('/providers', listProviders);
router.patch('/providers/:id/verify', verifyProvider);

module.exports = router;
