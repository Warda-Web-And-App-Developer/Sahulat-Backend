const router = require('express').Router();
const { getNotifications, markRead, markAllRead } = require('../controllers/notificationController');
const { protect } = require('../middleware/authMiddleware');

router.use(protect);

router.get('/', getNotifications);
router.patch('/read-all', markAllRead); // declared before /:id/read
router.patch('/:id/read', markRead);

module.exports = router;
