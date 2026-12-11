const { Order } = require('../models');
const asyncHandler = require('../utils/asyncHandler');
const env = require('../config/env');
const { maskName } = require('../utils/helpers');
const cache = require('../services/cache.service');

// Public: anyone who scans the QR on a printed report can confirm it is genuine.
// Only genuine reports are cached, so random report numbers typed by strangers never fill Redis.
exports.verify = asyncHandler(async (req, res) => {
  const key = `verify:${req.params.reportNo}`;
  const cached = await cache.get(key);
  if (cached) return res.set('X-Cache', 'HIT').json(cached);

  const order = await Order.findOne({ reportNo: req.params.reportNo, status: { $in: ['approved', 'delivered'] } }).populate('patient', 'name');
  if (!order) return res.json({ valid: false });

  const result = {
    valid: true,
    lab: env.lab.name,
    reportNo: order.reportNo,
    patient: maskName(order.patient?.name),
    tests: order.items.map((i) => i.name),
    approvedAt: order.approvedAt,
    approvedBy: order.approvedByName,
  };
  await cache.set(key, result, 300);
  res.set('X-Cache', 'MISS').json(result);
});
