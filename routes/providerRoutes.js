const { applyAsProvider, getVerifiedProviders, listServices } = require('../controllers/providerController');
const { applyAsProvider, getVerifiedProviders } = require('../controllers/providerController');
const { protect, authorize } = require('../middleware/authMiddleware');
const { uploadDocument } = require('../middleware/uploadMiddleware');

router.post('/apply', protect, authorize('Provider'), uploadDocument, applyAsProvider);
router.get('/services', listServices);
router.get('/verified', getVerifiedProviders);

module.exports = router;
