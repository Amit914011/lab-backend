const { User, Notification, Patient } = require('../models');
const { emitToRoles, emitToUsers } = require('../sockets');
const cache = require('./cache.service');
const { ROLES } = require('../utils/constants');

// Create DB notifications + push them live over socket
async function notify({ roles = [], userIds = [], exclude, title, message, type = 'info', link }) {
  const ids = new Set(userIds.filter(Boolean).map(String));
  if (roles.length) {
    const users = await User.find({ role: { $in: roles }, isActive: true }).select('_id');
    users.forEach((u) => ids.add(String(u._id)));
  }
  if (exclude) ids.delete(String(exclude));
  if (!ids.size) return;
  const docs = await Notification.insertMany([...ids].map((user) => ({ user, title, message, type, link })));
  docs.forEach((d) => emitToUsers([d.user], 'notification:new', d));
}

// Tell every staff screen (and the patient) that an order changed so lists refresh without reload
async function broadcastOrder(order, event = 'order:updated') {
  await cache.invalidate.dashboard(); // before emitting, so the refetch never reads stale numbers
  const patient = await Patient.findById(order.patient).select('user name');
  const payload = {
    orderId: String(order._id),
    orderNo: order.orderNo,
    status: order.status,
    patientName: patient?.name,
  };
  emitToRoles([ROLES.ADMIN, ROLES.RECEPTIONIST, ROLES.TECHNICIAN, ROLES.DOCTOR], event, payload);
  if (patient?.user) emitToUsers([patient.user], event, payload);
  return patient;
}

module.exports = { notify, broadcastOrder };
