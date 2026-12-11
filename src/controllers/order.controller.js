const fs = require('fs');
const path = require('path');
const { Order, Patient, Test, Payment } = require('../models');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const audit = require('../services/audit.service');
const counter = require('../services/counter.service');
const { createPatient } = require('../services/patient.service');
const { notify, broadcastOrder } = require('../services/notify.service');
const { streamReport, streamInvoice } = require('../services/pdf.service');
const { emitToRoles } = require('../sockets');
const { ROLES, ORDER_STATUS: S } = require('../utils/constants');
const { escapeRegex, hasValue, computeFlag } = require('../utils/helpers');
const { ROOT: UPLOAD_ROOT } = require('../middleware/upload');
const { deleteOrdersByIds } = require('../services/delete.service');

const PATIENT_FIELDS = 'patientId name age gender phone email address bloodGroup';
const REPORT_READY = [S.APPROVED, S.DELIVERED];

/* ----------------------------- helpers ----------------------------- */

const setStatus = (order, req, status, note) => {
  order.status = status;
  order.statusHistory.push({ status, by: req.user._id, byName: req.user.name, note });
};

async function loadOrder(req) {
  const order = await Order.findById(req.params.id);
  if (!order) throw ApiError.notFound('Order not found');
  if (req.user.role === ROLES.PATIENT) {
    const patient = await Patient.findOne({ user: req.user._id }).select('_id');
    if (!patient || String(patient._id) !== String(order.patient)) throw ApiError.forbidden();
  }
  return order;
}

function expectStatus(order, allowed, message) {
  const list = Array.isArray(allowed) ? allowed : [allowed];
  if (!list.includes(order.status)) throw ApiError.badRequest(message || `Order is "${order.status}" and cannot do this now`);
}

// Patients may not see results until the doctor has approved the report
function present(req, order) {
  const obj = order.toObject ? order.toObject() : order;
  if (req.user.role === ROLES.PATIENT && !REPORT_READY.includes(obj.status)) {
    obj.items = obj.items.map((i) => ({ ...i, results: [] }));
    obj.attachments = [];
    delete obj.doctorRemarks;
  }
  return obj;
}

async function respond(req, res, order, code = 200) {
  await order.populate('patient', PATIENT_FIELDS);
  res.status(code).json({ order: present(req, order) });
}

async function recordPayment(order, { amount, mode, reference }, user) {
  const amt = Number(amount);
  const due = order.total - order.paidAmount;
  if (!Number.isFinite(amt) || amt <= 0) throw ApiError.badRequest('Enter a valid payment amount');
  if (amt > due) throw ApiError.badRequest(`Amount is more than the balance due (Rs. ${due})`);
  const payment = await Payment.create({
    order: order._id,
    patient: order.patient,
    amount: amt,
    mode: ['cash', 'upi', 'card', 'other'].includes(mode) ? mode : 'cash',
    reference,
    receiptNo: await counter.receiptNo(),
    receivedBy: user._id,
    receivedByName: user.name,
  });
  order.paidAmount += amt;
  order.paymentStatus = order.paidAmount >= order.total ? 'paid' : 'partial';
  await order.save();
  return payment;
}

/* ------------------------------ queries ------------------------------ */

exports.list = asyncHandler(async (req, res) => {
  const page = Math.max(Number(req.query.page) || 1, 1);
  const limit = Math.min(Number(req.query.limit) || 15, 100);
  const q = {};

  if (req.query.status) q.status = { $in: String(req.query.status).split(',') };
  if (req.query.paymentStatus) q.paymentStatus = req.query.paymentStatus;
  if (req.query.priority) q.priority = req.query.priority;
  if (req.query.from || req.query.to) {
    q.createdAt = {};
    if (req.query.from) q.createdAt.$gte = new Date(req.query.from);
    if (req.query.to) q.createdAt.$lte = new Date(`${req.query.to}T23:59:59.999`);
  }

  if (req.user.role === ROLES.PATIENT) {
    const mine = await Patient.find({ user: req.user._id }).select('_id');
    q.patient = { $in: mine.map((p) => p._id) };
  } else if (req.query.search) {
    const rx = new RegExp(escapeRegex(req.query.search), 'i');
    const patients = await Patient.find({ $or: [{ name: rx }, { phone: rx }, { patientId: rx }] }).select('_id');
    q.$or = [{ orderNo: rx }, { reportNo: rx }, { 'sample.sampleId': rx }, { patient: { $in: patients.map((p) => p._id) } }];
  }
  if (req.query.patient && req.user.role !== ROLES.PATIENT) q.patient = req.query.patient;

  const [rows, total] = await Promise.all([
    Order.find(q)
      .select('-items.results -statusHistory -attachments')
      .populate('patient', PATIENT_FIELDS)
      .sort({ priority: -1, createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit),
    Order.countDocuments(q),
  ]);

  const data = rows.map((o) => {
    const obj = o.toObject();
    obj.testNames = (obj.items || []).map((i) => i.name);
    delete obj.items;
    return obj;
  });
  res.json({ data, total, page, pages: Math.ceil(total / limit) || 1 });
});

exports.get = asyncHandler(async (req, res) => {
  const order = await loadOrder(req);
  await order.populate('patient', PATIENT_FIELDS);
  const payments = await Payment.find({ order: order._id }).sort({ createdAt: 1 });
  res.json({ order: present(req, order), payments });
});

/* ----------------------------- registration ----------------------------- */

exports.create = asyncHandler(async (req, res) => {
  const { patientId, patient: newPatient, testIds, discount, payment, referredBy, collectionType, collectionAddress, priority } = req.body;
  if (!Array.isArray(testIds) || !testIds.length) throw ApiError.badRequest('Select at least one test');

  let patient;
  if (patientId) {
    patient = await Patient.findById(patientId);
    if (!patient) throw ApiError.notFound('Patient not found');
  } else if (newPatient) {
    patient = await createPatient(newPatient, req.user);
  } else {
    throw ApiError.badRequest('Select an existing patient or add a new one');
  }

  const unique = [...new Set(testIds.map(String))];
  const tests = await Test.find({ _id: { $in: unique }, isActive: true });
  if (tests.length !== unique.length) throw ApiError.badRequest('One or more selected tests are not available');

  const items = tests.map((t) => ({
    test: t._id,
    code: t.code,
    name: t.name,
    sampleType: t.sampleType,
    price: t.price,
    results: t.parameters.map((p) => ({
      name: p.name,
      unit: p.unit,
      resultType: p.resultType,
      refMin: p.refMin,
      refMax: p.refMax,
      refText: p.refText,
      criticalLow: p.criticalLow,
      criticalHigh: p.criticalHigh,
      value: '',
    })),
  }));

  const subtotal = items.reduce((s, i) => s + i.price, 0);
  const disc = Math.min(Math.max(Number(discount) || 0, 0), subtotal);
  const total = subtotal - disc;
  const isHome = collectionType === 'home';
  if (isHome && !hasValue(collectionAddress)) throw ApiError.badRequest('Enter the home collection address');

  const order = await Order.create({
    orderNo: await counter.orderNo(),
    patient: patient._id,
    referredBy: hasValue(referredBy) ? referredBy.trim() : undefined,
    collectionType: isHome ? 'home' : 'walk-in',
    collectionAddress: isHome ? collectionAddress : undefined,
    priority: priority === 'urgent' ? 'urgent' : 'routine',
    items,
    sample: { sampleId: await counter.sampleId(), status: 'pending' },
    subtotal,
    discount: disc,
    total,
    paymentStatus: total === 0 ? 'paid' : 'unpaid',
    statusHistory: [{ status: S.REGISTERED, by: req.user._id, byName: req.user.name, note: 'Order registered' }],
    createdBy: req.user._id,
  });

  const paid = Math.min(Math.max(Number(payment?.amount) || 0, 0), total);
  if (paid > 0) await recordPayment(order, { ...payment, amount: paid }, req.user);

  audit(req, 'create_order', 'Order', order._id, { orderNo: order.orderNo, total });
  broadcastOrder(order, 'order:created');
  if (isHome) {
    notify({
      roles: [ROLES.TECHNICIAN],
      title: 'Home collection booked',
      message: `${order.orderNo} - ${patient.name}, ${collectionAddress}`,
      type: 'warning',
      link: `/orders/${order._id}`,
    });
  }
  await respond(req, res, order, 201);
});

/* ------------------------------ sample stage ------------------------------ */

exports.collectSample = asyncHandler(async (req, res) => {
  const order = await loadOrder(req);
  expectStatus(order, S.REGISTERED, 'Sample can only be collected for newly registered orders');
  order.sample.status = 'collected';
  order.sample.collectedAt = new Date();
  order.sample.collectedByName = req.user.name;
  order.sample.rejectReason = undefined;
  setStatus(order, req, S.SAMPLE_COLLECTED, 'Sample collected');
  await order.save();

  audit(req, 'collect_sample', 'Order', order._id);
  const patient = await broadcastOrder(order);
  notify({
    roles: [ROLES.TECHNICIAN],
    exclude: req.user._id,
    title: 'New sample received for testing',
    message: `${order.orderNo} - ${patient?.name} (${order.sample.sampleId})`,
    type: order.priority === 'urgent' ? 'warning' : 'info',
    link: `/orders/${order._id}`,
  });
  await respond(req, res, order);
});

exports.rejectSample = asyncHandler(async (req, res) => {
  const order = await loadOrder(req);
  expectStatus(order, S.SAMPLE_COLLECTED, 'Only a collected sample can be rejected');
  if (!hasValue(req.body.reason)) throw ApiError.badRequest('Write the reason for rejecting the sample');
  order.sample.status = 'rejected';
  order.sample.rejectReason = req.body.reason.trim();
  setStatus(order, req, S.REGISTERED, `Sample rejected: ${order.sample.rejectReason}`);
  await order.save();

  audit(req, 'reject_sample', 'Order', order._id, { reason: order.sample.rejectReason });
  await broadcastOrder(order);
  notify({
    roles: [ROLES.RECEPTIONIST],
    title: 'Sample rejected - recollect',
    message: `${order.orderNo}: ${order.sample.rejectReason}`,
    type: 'warning',
    link: `/orders/${order._id}`,
  });
  await respond(req, res, order);
});

exports.receiveSample = asyncHandler(async (req, res) => {
  const order = await loadOrder(req);
  expectStatus(order, S.SAMPLE_COLLECTED, 'Sample is not waiting to be received');
  order.sample.status = 'received';
  order.sample.receivedAt = new Date();
  order.sample.receivedByName = req.user.name;
  setStatus(order, req, S.PROCESSING, 'Sample received in lab, testing started');
  await order.save();
  audit(req, 'receive_sample', 'Order', order._id);
  await broadcastOrder(order);
  await respond(req, res, order);
});

/* ------------------------------ results stage ------------------------------ */

exports.saveResults = asyncHandler(async (req, res) => {
  const order = await loadOrder(req);
  expectStatus(order, S.PROCESSING, 'Results can only be entered while the order is in testing');

  (req.body.items || []).forEach((incoming) => {
    const item = order.items.id(incoming.itemId);
    if (!item) return;
    (incoming.results || []).forEach((r) => {
      const target = item.results.id(r.resultId);
      if (!target) return;
      target.value = hasValue(r.value) ? String(r.value).trim() : '';
      target.flag = computeFlag(target, target.value, r.flag);
    });
  });

  if (req.body.submit) {
    const missing = [];
    order.items.forEach((it) => it.results.forEach((r) => { if (!hasValue(r.value)) missing.push(`${it.name}: ${r.name}`); }));
    if (missing.length && !order.attachments.length) {
      throw ApiError.badRequest(
        `Enter all results or upload the machine report first. Missing: ${missing.slice(0, 4).join(', ')}${missing.length > 4 ? ` and ${missing.length - 4} more` : ''}`
      );
    }
    order.hasCritical = order.items.some((it) => it.results.some((r) => r.flag && r.flag.startsWith('critical')));
    setStatus(order, req, S.PENDING_APPROVAL, order.hasCritical ? 'Results submitted - critical value found' : 'Results submitted for approval');
  }
  await order.save();

  audit(req, req.body.submit ? 'submit_results' : 'save_results', 'Order', order._id);
  if (req.body.submit) {
    const patient = await broadcastOrder(order);
    notify({
      roles: [ROLES.DOCTOR],
      title: order.hasCritical ? 'CRITICAL value - urgent review' : 'Report waiting for approval',
      message: `${order.orderNo} - ${patient?.name}`,
      type: order.hasCritical ? 'critical' : 'info',
      link: `/orders/${order._id}`,
    });
  }
  await respond(req, res, order);
});

exports.addAttachment = asyncHandler(async (req, res) => {
  const order = await loadOrder(req);
  if (!req.file) throw ApiError.badRequest('Choose a PDF or image file to upload');
  const cleanup = () => fs.unlink(req.file.path, () => {});
  if (![S.PROCESSING, S.PENDING_APPROVAL].includes(order.status)) {
    cleanup();
    throw ApiError.badRequest('Files can be uploaded only while testing or before approval');
  }
  order.attachments.push({
    originalName: req.file.originalname,
    filename: req.file.filename,
    mimeType: req.file.mimetype,
    size: req.file.size,
    uploadedBy: req.user._id,
    uploadedByName: req.user.name,
  });
  await order.save();
  audit(req, 'upload_report_file', 'Order', order._id, { file: req.file.originalname });
  await broadcastOrder(order);
  await respond(req, res, order, 201);
});

exports.removeAttachment = asyncHandler(async (req, res) => {
  const order = await loadOrder(req);
  expectStatus(order, [S.PROCESSING, S.PENDING_APPROVAL], 'Files cannot be removed after approval');
  const file = order.attachments.id(req.params.fileId);
  if (!file) throw ApiError.notFound('File not found');
  fs.unlink(path.join(UPLOAD_ROOT, String(order._id), file.filename), () => {});
  file.deleteOne();
  await order.save();
  audit(req, 'remove_report_file', 'Order', order._id);
  await respond(req, res, order);
});

exports.downloadAttachment = asyncHandler(async (req, res) => {
  const order = await loadOrder(req);
  if (req.user.role === ROLES.PATIENT && !REPORT_READY.includes(order.status)) throw ApiError.forbidden();
  const file = order.attachments.id(req.params.fileId);
  if (!file) throw ApiError.notFound('File not found');
  const full = path.join(UPLOAD_ROOT, String(order._id), file.filename);
  if (!fs.existsSync(full)) throw ApiError.notFound('File is missing on the server');
  res.setHeader('Content-Type', file.mimeType);
  res.setHeader('Content-Disposition', `inline; filename="${encodeURIComponent(file.originalName)}"`);
  res.sendFile(full);
});

/* ---------------------------- doctor approval ---------------------------- */

exports.approve = asyncHandler(async (req, res) => {
  const order = await loadOrder(req);
  expectStatus(order, S.PENDING_APPROVAL, 'This report is not waiting for approval');
  order.doctorRemarks = hasValue(req.body.remarks) ? req.body.remarks.trim() : undefined;
  order.approvedBy = req.user._id;
  order.approvedByName = req.user.name;
  order.approvedByReg = req.user.registrationNo;
  order.approvedAt = new Date();
  order.reportNo = order.reportNo || (await counter.reportNo());
  setStatus(order, req, S.APPROVED, 'Report approved and signed');
  await order.save();

  audit(req, 'approve_report', 'Order', order._id, { reportNo: order.reportNo });
  const patient = await broadcastOrder(order);
  notify({
    roles: [ROLES.RECEPTIONIST],
    userIds: [patient?.user],
    title: 'Report is ready',
    message: `${order.orderNo} - ${patient?.name} (${order.reportNo})`,
    type: 'success',
    link: `/orders/${order._id}`,
  });
  await respond(req, res, order);
});

exports.sendBack = asyncHandler(async (req, res) => {
  const order = await loadOrder(req);
  expectStatus(order, S.PENDING_APPROVAL, 'This report is not waiting for approval');
  if (!hasValue(req.body.note)) throw ApiError.badRequest('Write what the technician should recheck');
  order.hasCritical = false;
  setStatus(order, req, S.PROCESSING, `Sent back by doctor: ${req.body.note.trim()}`);
  await order.save();
  audit(req, 'send_back_report', 'Order', order._id, { note: req.body.note });
  await broadcastOrder(order);
  notify({
    roles: [ROLES.TECHNICIAN],
    title: 'Report sent back for recheck',
    message: `${order.orderNo}: ${req.body.note.trim()}`,
    type: 'warning',
    link: `/orders/${order._id}`,
  });
  await respond(req, res, order);
});

/* ------------------------------ delivery & billing ------------------------------ */

exports.deliver = asyncHandler(async (req, res) => {
  const order = await loadOrder(req);
  expectStatus(order, S.APPROVED, 'Only an approved report can be marked as delivered');
  order.deliveredAt = new Date();
  order.deliveredByName = req.user.name;
  setStatus(order, req, S.DELIVERED, 'Report handed over to patient');
  await order.save();
  audit(req, 'deliver_report', 'Order', order._id);
  await broadcastOrder(order);
  await respond(req, res, order);
});

exports.cancel = asyncHandler(async (req, res) => {
  const order = await loadOrder(req);
  expectStatus(order, [S.REGISTERED, S.SAMPLE_COLLECTED], 'Testing has already started, so this order cannot be cancelled');
  setStatus(order, req, S.CANCELLED, hasValue(req.body.reason) ? `Cancelled: ${req.body.reason.trim()}` : 'Order cancelled');
  await order.save();
  audit(req, 'cancel_order', 'Order', order._id);
  await broadcastOrder(order);
  await respond(req, res, order);
});

exports.addPayment = asyncHandler(async (req, res) => {
  const order = await loadOrder(req);
  if (order.status === S.CANCELLED) throw ApiError.badRequest('This order is cancelled');
  const payment = await recordPayment(order, req.body, req.user);
  audit(req, 'add_payment', 'Order', order._id, { amount: payment.amount, receiptNo: payment.receiptNo });
  emitToRoles([ROLES.ADMIN, ROLES.RECEPTIONIST], 'payment:created', { orderId: String(order._id) });
  await broadcastOrder(order);
  await respond(req, res, order, 201);
});

/* --------------------------------- documents --------------------------------- */

exports.report = asyncHandler(async (req, res) => {
  const order = await loadOrder(req);
  expectStatus(order, REPORT_READY, 'The report is not ready yet');
  if (req.user.role === ROLES.PATIENT && order.paymentStatus !== 'paid') {
    throw ApiError.forbidden('Please clear the pending balance at the lab to download this report');
  }
  const patient = await Patient.findById(order.patient);
  audit(req, 'view_report', 'Order', order._id);
  await streamReport(order, patient, res, { download: req.query.download === '1' });
});

exports.invoice = asyncHandler(async (req, res) => {
  const order = await loadOrder(req);
  const patient = await Patient.findById(order.patient);
  const payments = await Payment.find({ order: order._id }).sort({ createdAt: 1 });
  streamInvoice(order, patient, payments, res);
});

// Admin only. Removes the order with its payments, uploaded files and notifications. The patient stays.
exports.remove = asyncHandler(async (req, res) => {
  const order = await loadOrder(req);
  const removed = await deleteOrdersByIds([order._id]);
  audit(req, 'delete_order', 'Order', order._id, { orderNo: order.orderNo, ...removed });
  emitToRoles([ROLES.ADMIN, ROLES.RECEPTIONIST, ROLES.TECHNICIAN, ROLES.DOCTOR], 'order:updated', { orderId: String(order._id), status: 'deleted' });
  await require('../services/cache.service').invalidate.dashboard();
  res.json({ message: 'Order deleted', removed });
});
