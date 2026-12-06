const router = require('express').Router();
const { listServices } = require('../controllers/providerController');

router.get('/', listServices);

module.exports = router;
