const { Notification } = require('../models');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');

exports.list = asyncHandler(async (req, res) => {
  const q = { user: req.user._id };
  if (req.query.unread === '1') q.isRead = false;
  const [data, unread] = await Promise.all([
    Notification.find(q).sort({ createdAt: -1 }).limit(Math.min(Number(req.query.limit) || 40, 100)),
    Notification.countDocuments({ user: req.user._id, isRead: false }),
  ]);
  res.json({ data, unread });
});

// body.isRead = false marks it unread again
exports.setRead = asyncHandler(async (req, res) => {
  const isRead = req.body?.isRead !== false;
  const r = await Notification.updateOne({ _id: req.params.id, user: req.user._id }, { isRead });
  if (!r.matchedCount) throw ApiError.notFound('Notification not found');
  res.json({ message: 'ok' });
});

exports.markAllRead = asyncHandler(async (req, res) => {
  await Notification.updateMany({ user: req.user._id, isRead: false }, { isRead: true });
  res.json({ message: 'ok' });
});

exports.remove = asyncHandler(async (req, res) => {
  await Notification.deleteOne({ _id: req.params.id, user: req.user._id });
  res.json({ message: 'deleted' });
});

// ?read=1 clears only the ones already read
exports.removeAll = asyncHandler(async (req, res) => {
  const q = { user: req.user._id };
  if (req.query.read === '1') q.isRead = true;
  const r = await Notification.deleteMany(q);
  res.json({ message: 'deleted', count: r.deletedCount });
});
