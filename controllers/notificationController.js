const mongoose = require('mongoose');
const Notification = require('../models/Notification');
const asyncHandler = require('../utils/asyncHandler');

// Internal helper used by other controllers. Never throws (notifications must not break core flows).
async function createNotification({ recipient, title, message, bookingId }) {
  try {
    return await Notification.create({ recipient, title, message, bookingId });
  } catch (err) {
    console.error('[notification] failed to create:', err.message);
    return null;
  }
}

const getNotifications = asyncHandler(async (req, res) => {
  const filter = { recipient: req.user._id };
  if (req.query.unread === 'true') filter.isRead = false;
  const [notifications, unreadCount] = await Promise.all([
    Notification.find(filter).sort({ createdAt: -1 }).limit(100),
    Notification.countDocuments({ recipient: req.user._id, isRead: false }),
  ]);
  res.json({ unreadCount, count: notifications.length, notifications });
});

const markRead = asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ message: 'Invalid notification id' });
  const notification = await Notification.findOneAndUpdate(
    { _id: req.params.id, recipient: req.user._id },
    { $set: { isRead: true } },
    { new: true }
  );
  if (!notification) return res.status(404).json({ message: 'Notification not found' });
  return res.json(notification);
});

const markAllRead = asyncHandler(async (req, res) => {
  const result = await Notification.updateMany({ recipient: req.user._id, isRead: false }, { $set: { isRead: true } });
  res.json({ message: 'All notifications marked as read', modified: result.modifiedCount });
});

module.exports = { createNotification, getNotifications, markRead, markAllRead };
