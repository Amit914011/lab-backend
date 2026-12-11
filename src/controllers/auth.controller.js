const jwt = require('jsonwebtoken');
const env = require('../config/env');
const { User, Patient } = require('../models');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const audit = require('../services/audit.service');
const cache = require('../services/cache.service');

const signToken = (id) => jwt.sign({ id }, env.jwtSecret, { expiresIn: env.jwtExpires });

exports.login = asyncHandler(async (req, res) => {
  const { identifier, password } = req.body;
  if (!identifier || !password) throw ApiError.badRequest('Enter email / phone and password');

  const id = String(identifier).trim();
  const user = await User.findOne({
    $or: [{ email: id.toLowerCase() }, { phone: id.replace(/[\s-]/g, '') }],
  }).select('+password');

  if (!user || !(await user.comparePassword(password))) throw ApiError.unauthorized('Invalid email / phone or password');
  if (!user.isActive) throw ApiError.forbidden('Your account is disabled. Contact the lab admin.');

  user.lastLoginAt = new Date();
  await user.save();
  req.user = user;
  audit(req, 'login', 'User', user._id);

  res.json({ token: signToken(user._id), user });
});

exports.me = asyncHandler(async (req, res) => {
  const patient = req.user.role === 'patient' ? await Patient.findOne({ user: req.user._id }) : null;
  res.json({ user: req.user, patient });
});

exports.changePassword = asyncHandler(async (req, res) => {
  const { currentPassword, newPassword } = req.body;
  if (!newPassword || newPassword.length < 6) throw ApiError.badRequest('New password must be at least 6 characters');
  const user = await User.findById(req.user._id).select('+password');
  if (!(await user.comparePassword(currentPassword || ''))) throw ApiError.badRequest('Current password is incorrect');
  user.password = newPassword;
  user.mustChangePassword = false;
  await user.save();
  await cache.invalidate.user(user._id);
  audit(req, 'change_password', 'User', user._id);
  res.json({ message: 'Password updated' });
});
