const { Patient, Order } = require('../models');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const audit = require('../services/audit.service');
const { createPatient } = require('../services/patient.service');
const { previewPatient, deletePatientCascade } = require('../services/delete.service');
const { escapeRegex } = require('../utils/helpers');
const { emitToRoles } = require('../sockets');

exports.list = asyncHandler(async (req, res) => {
  const page = Math.max(Number(req.query.page) || 1, 1);
  const limit = Math.min(Number(req.query.limit) || 20, 100);
  const q = {};
  if (req.query.search) {
    const rx = new RegExp(escapeRegex(req.query.search), 'i');
    q.$or = [{ name: rx }, { phone: rx }, { patientId: rx }];
  }
  const [data, total] = await Promise.all([
    Patient.find(q).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit),
    Patient.countDocuments(q),
  ]);
  res.json({ data, total, page, pages: Math.ceil(total / limit) || 1 });
});

exports.create = asyncHandler(async (req, res) => {
  const patient = await createPatient(req.body, req.user);
  audit(req, 'create_patient', 'Patient', patient._id);
  emitToRoles(['admin', 'receptionist'], 'patient:created', { patientId: patient._id });
  res.status(201).json(patient);
});

exports.get = asyncHandler(async (req, res) => {
  const patient = await Patient.findById(req.params.id);
  if (!patient) throw ApiError.notFound('Patient not found');
  const orders = await Order.find({ patient: patient._id })
    .select('orderNo status total paymentStatus createdAt reportNo')
    .sort({ createdAt: -1 })
    .limit(50);
  res.json({ patient, orders });
});

exports.update = asyncHandler(async (req, res) => {
  const patient = await Patient.findById(req.params.id);
  if (!patient) throw ApiError.notFound('Patient not found');
  ['name', 'age', 'gender', 'email', 'address', 'bloodGroup'].forEach((k) => {
    if (req.body[k] !== undefined) patient[k] = req.body[k];
  });
  await patient.save();
  audit(req, 'update_patient', 'Patient', patient._id);
  res.json(patient);
});

// what will disappear if this patient is deleted (shown in the confirmation box)
exports.deletePreview = asyncHandler(async (req, res) => {
  const patient = await Patient.findById(req.params.id);
  if (!patient) throw ApiError.notFound('Patient not found');
  res.json(await previewPatient(patient));
});

exports.remove = asyncHandler(async (req, res) => {
  const patient = await Patient.findById(req.params.id);
  if (!patient) throw ApiError.notFound('Patient not found');
  const removed = await deletePatientCascade(patient);
  audit(req, 'delete_patient', 'Patient', patient._id, { patientId: patient.patientId, name: patient.name, ...removed });
  res.json({ message: 'Patient and all related records deleted', removed });
});
