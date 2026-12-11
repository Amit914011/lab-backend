const { Appointment, Patient } = require('../models');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const audit = require('../services/audit.service');
const { notify } = require('../services/notify.service');
const { emitToRoles, emitToUsers } = require('../sockets');
const { ROLES } = require('../utils/constants');
const { hasValue } = require('../utils/helpers');

exports.list = asyncHandler(async (req, res) => {
  const q = {};
  if (req.query.status) q.status = { $in: String(req.query.status).split(',') };
  if (req.user.role === ROLES.PATIENT) {
    const mine = await Patient.find({ user: req.user._id }).select('_id');
    q.patient = { $in: mine.map((p) => p._id) };
  }
  const data = await Appointment.find(q).populate('patient', 'name phone patientId').sort({ date: 1 }).limit(200);
  res.json({ data });
});

exports.create = asyncHandler(async (req, res) => {
  const { patientId, date, slot, type, address, tests, notes } = req.body;
  let patient;
  if (req.user.role === ROLES.PATIENT) {
    patient = await Patient.findOne({ user: req.user._id });
    if (!patient) throw ApiError.badRequest('No patient profile is linked with this login');
  } else {
    patient = await Patient.findById(patientId);
    if (!patient) throw ApiError.badRequest('Select a patient');
  }
  if (!hasValue(date) || Number.isNaN(new Date(date).getTime())) throw ApiError.badRequest('Choose a date for the visit');
  if (type === 'home' && !hasValue(address)) throw ApiError.badRequest('Enter the address for home collection');

  const appt = await Appointment.create({
    patient: patient._id,
    requestedBy: req.user._id,
    date,
    slot,
    type: type === 'home' ? 'home' : 'walk-in',
    address: type === 'home' ? address : undefined,
    tests: Array.isArray(tests) ? tests.filter(Boolean) : [],
    notes,
  });
  audit(req, 'create_appointment', 'Appointment', appt._id);
  emitToRoles([ROLES.ADMIN, ROLES.RECEPTIONIST], 'appointment:updated', { id: appt._id });
  notify({
    roles: [ROLES.RECEPTIONIST],
    exclude: req.user._id,
    title: 'New appointment request',
    message: `${patient.name} - ${new Date(date).toLocaleDateString('en-IN')} ${slot || ''}`,
    link: '/appointments',
  });
  res.status(201).json(appt);
});

exports.updateStatus = asyncHandler(async (req, res) => {
  const appt = await Appointment.findById(req.params.id).populate('patient', 'name user');
  if (!appt) throw ApiError.notFound('Appointment not found');
  if (!['requested', 'confirmed', 'completed', 'cancelled'].includes(req.body.status)) throw ApiError.badRequest('Invalid status');
  appt.status = req.body.status;
  await appt.save();
  audit(req, 'update_appointment', 'Appointment', appt._id, { status: appt.status });

  emitToRoles([ROLES.ADMIN, ROLES.RECEPTIONIST], 'appointment:updated', { id: appt._id });
  emitToUsers([appt.patient?.user], 'appointment:updated', { id: appt._id });
  notify({
    userIds: [appt.patient?.user],
    title: `Appointment ${appt.status}`,
    message: `Your visit on ${new Date(appt.date).toLocaleDateString('en-IN')} is ${appt.status}`,
    type: appt.status === 'cancelled' ? 'warning' : 'success',
    link: '/appointments',
  });
  res.json(appt);
});

exports.remove = asyncHandler(async (req, res) => {
  const appt = await Appointment.findById(req.params.id).populate('patient', 'user');
  if (!appt) throw ApiError.notFound('Appointment not found');
  await appt.deleteOne();
  audit(req, 'delete_appointment', 'Appointment', appt._id);
  emitToRoles([ROLES.ADMIN, ROLES.RECEPTIONIST], 'appointment:updated', { id: appt._id });
  emitToUsers([appt.patient?.user], 'appointment:updated', { id: appt._id });
  res.json({ message: 'Appointment deleted' });
});
