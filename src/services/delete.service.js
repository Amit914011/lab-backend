const fs = require('fs/promises');
const path = require('path');
const { Order, Payment, Notification, Appointment, Patient, User } = require('../models');
const { ROOT: UPLOAD_ROOT } = require('../middleware/upload');
const cache = require('./cache.service');
const { emitToRoles } = require('../sockets');

const removeOrderFiles = (orderId) => fs.rm(path.join(UPLOAD_ROOT, String(orderId)), { recursive: true, force: true });

// Deletes orders and EVERYTHING that hangs on them: uploaded files, payments, notifications that point to them
async function deleteOrdersByIds(ids) {
  const orderIds = ids.map(String);
  if (!orderIds.length) return { orders: 0, payments: 0, files: 0, notifications: 0 };

  const orders = await Order.find({ _id: { $in: orderIds } }).select('reportNo attachments');
  const files = orders.reduce((n, o) => n + o.attachments.length, 0);
  await Promise.all(orderIds.map(removeOrderFiles));

  const payments = await Payment.deleteMany({ order: { $in: orderIds } });
  const notes = await Notification.deleteMany({ link: new RegExp(`^/orders/(${orderIds.join('|')})$`) });
  const deleted = await Order.deleteMany({ _id: { $in: orderIds } });

  await Promise.all(orders.map((o) => cache.invalidate.verify(o.reportNo)));
  return { orders: deleted.deletedCount, payments: payments.deletedCount, files, notifications: notes.deletedCount };
}

async function previewPatient(patient) {
  const orders = await Order.find({ patient: patient._id }).select('attachments');
  const ids = orders.map((o) => o._id);
  const [payments, appointments, sharedLogin] = await Promise.all([
    Payment.countDocuments({ order: { $in: ids } }),
    Appointment.countDocuments({ patient: patient._id }),
    patient.user ? Patient.countDocuments({ user: patient.user, _id: { $ne: patient._id } }) : 0,
  ]);
  return {
    orders: orders.length,
    payments,
    files: orders.reduce((n, o) => n + o.attachments.length, 0),
    appointments,
    loginAccount: !!patient.user && sharedLogin === 0,
  };
}

// The patient document is removed LAST, so if anything fails halfway the admin can simply run delete again
async function deletePatientCascade(patient) {
  const orders = await Order.find({ patient: patient._id }).select('_id');
  const removed = await deleteOrdersByIds(orders.map((o) => o._id));

  const leftoverPayments = await Payment.deleteMany({ patient: patient._id });
  const appts = await Appointment.deleteMany({ patient: patient._id });

  let loginRemoved = false;
  if (patient.user) {
    const shared = await Patient.countDocuments({ user: patient.user, _id: { $ne: patient._id } });
    if (!shared) {
      await Notification.deleteMany({ user: patient.user });
      await User.deleteOne({ _id: patient.user, role: 'patient' });
      await cache.invalidate.user(patient.user);
      loginRemoved = true;
    }
  }
  await Patient.deleteOne({ _id: patient._id });

  await cache.invalidate.dashboard();
  emitToRoles(['admin', 'receptionist', 'technician', 'doctor'], 'order:updated', { status: 'deleted' });
  emitToRoles(['admin', 'receptionist'], 'patient:deleted', { patientId: String(patient._id) });
  return { ...removed, payments: removed.payments + leftoverPayments.deletedCount, appointments: appts.deletedCount, loginRemoved };
}

module.exports = { deleteOrdersByIds, previewPatient, deletePatientCascade };
