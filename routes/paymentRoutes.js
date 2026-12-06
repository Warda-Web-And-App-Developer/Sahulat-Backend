const router = require('express').Router();
const { pay } = require('../controllers/paymentController');
const { protect, authorize } = require('../middleware/authMiddleware');

router.post('/pay', protect, authorize('Customer'), pay);

module.exports = router;
