const { Order, Payment, Patient } = require('../models');
const asyncHandler = require('../utils/asyncHandler');
const cache = require('../services/cache.service');
const { ROLES } = require('../utils/constants');

const TZ = 'Asia/Kolkata';
const dayKey = (d) => new Date(d).toLocaleDateString('en-CA', { timeZone: TZ });

async function patientSummary(user) {
  const patients = await Patient.find({ user: user._id }).select('_id');
  const q = { patient: { $in: patients.map((p) => p._id) } };
  const [total, ready, inProgress, recent] = await Promise.all([
    Order.countDocuments(q),
    Order.countDocuments({ ...q, status: { $in: ['approved', 'delivered'] } }),
    Order.countDocuments({ ...q, status: { $in: ['registered', 'sample_collected', 'processing', 'pending_approval'] } }),
    Order.find(q).select('orderNo status reportNo paymentStatus createdAt items.name').sort({ createdAt: -1 }).limit(5),
  ]);
  return { role: ROLES.PATIENT, total, ready, inProgress, recent };
}

exports.summary = asyncHandler(async (req, res) => {
  const isPatient = req.user.role === ROLES.PATIENT;
  const key = isPatient ? `dash:patient:${req.user._id}` : 'dash:staff';
  const { value, hit } = await cache.remember(key, 30, () => (isPatient ? patientSummary(req.user) : staffSummary()));
  res.set('X-Cache', hit ? 'HIT' : 'MISS');
  res.json(isPatient ? value : { ...value, role: req.user.role });
});

async function staffSummary() {
  const todayStr = dayKey(new Date());
  const startToday = new Date(`${todayStr}T00:00:00+05:30`);
  const start7 = new Date(startToday.getTime() - 6 * 864e5);

  const [statusAgg, todayOrders, todayRev, dueAgg, critical, recent, ordersByDay, revByDay] = await Promise.all([
    Order.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]),
    Order.countDocuments({ createdAt: { $gte: startToday } }),
    Payment.aggregate([{ $match: { createdAt: { $gte: startToday } } }, { $group: { _id: null, total: { $sum: '$amount' } } }]),
    Order.aggregate([
      { $match: { status: { $ne: 'cancelled' } } },
      { $group: { _id: null, due: { $sum: { $subtract: ['$total', '$paidAmount'] } } } },
    ]),
    Order.countDocuments({ status: 'pending_approval', hasCritical: true }),
    Order.find().select('orderNo status priority createdAt patient hasCritical').populate('patient', 'name patientId').sort({ createdAt: -1 }).limit(6),
    Order.aggregate([
      { $match: { createdAt: { $gte: start7 } } },
      { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt', timezone: TZ } }, count: { $sum: 1 } } },
    ]),
    Payment.aggregate([
      { $match: { createdAt: { $gte: start7 } } },
      { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt', timezone: TZ } }, total: { $sum: '$amount' } } },
    ]),
  ]);

  const byStatus = Object.fromEntries(statusAgg.map((s) => [s._id, s.count]));
  const oMap = Object.fromEntries(ordersByDay.map((d) => [d._id, d.count]));
  const rMap = Object.fromEntries(revByDay.map((d) => [d._id, d.total]));
  const last7 = Array.from({ length: 7 }, (_, i) => {
    const key = dayKey(new Date(start7.getTime() + i * 864e5 + 12 * 36e5));
    return { date: key, orders: oMap[key] || 0, revenue: rMap[key] || 0 };
  });

  return {
    byStatus,
    todayOrders,
    todayRevenue: todayRev[0]?.total || 0,
    pendingDue: dueAgg[0]?.due || 0,
    criticalPending: critical,
    recent,
    last7,
  };
}
