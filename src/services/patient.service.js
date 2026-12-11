const { User, Patient } = require('../models');
const counter = require('./counter.service');
const ApiError = require('../utils/ApiError');
const { hasValue } = require('../utils/helpers');

const PHONE_RX = /^\+?\d{10,13}$/;

// Creates the patient record and (when possible) a portal login: phone number + same phone as first password
async function createPatient(data, actor) {
  const phone = String(data.phone || '').replace(/[\s-]/g, '');
  if (!hasValue(data.name)) throw ApiError.badRequest('Patient name is required');
  if (!PHONE_RX.test(phone)) throw ApiError.badRequest('Enter a valid phone number (10 to 13 digits)');
  if (!['male', 'female', 'other'].includes(data.gender)) throw ApiError.badRequest('Select patient gender');
  const age = Number(data.age);
  if (!Number.isFinite(age) || age < 0 || age > 130) throw ApiError.badRequest('Enter a valid age');

  const email = hasValue(data.email) ? String(data.email).toLowerCase().trim() : undefined;

  let userId;
  const existingUser = await User.findOne({ phone });
  if (!existingUser) {
    const emailTaken = email ? await User.findOne({ email }) : null;
    const user = await User.create({
      name: data.name.trim(),
      phone,
      email: emailTaken ? undefined : email,
      role: 'patient',
      password: phone,
      mustChangePassword: true,
    });
    userId = user._id;
  }

  return Patient.create({
    patientId: await counter.patientId(),
    name: data.name.trim(),
    age,
    gender: data.gender,
    phone,
    email,
    address: data.address,
    bloodGroup: data.bloodGroup,
    user: userId,
    createdBy: actor?._id,
  });
}

module.exports = { createPatient };
