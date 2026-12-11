const { User } = require('../models');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const audit = require('../services/audit.service');
const cache = require('../services/cache.service');
const { Patient, Notification } = require('../models');
const { escapeRegex, hasValue } = require('../utils/helpers');

const clean = (b) => ({
  name: b.name?.trim(),
  email: hasValue(b.email) ? b.email.toLowerCase().trim() : undefined,
  phone: hasValue(b.phone) ? String(b.phone).replace(/[\s-]/g, '') : undefined,
  role: b.role,
  designation: b.designation,
  registrationNo: b.registrationNo,
  isActive: b.isActive,
});

exports.list = asyncHandler(async (req, res) => {
  const { role, search } = req.query;
  const q = {};
  if (role) q.role = role;
  if (search) {
    const rx = new RegExp(escapeRegex(search), 'i');
    q.$or = [{ name: rx }, { email: rx }, { phone: rx }];
  }
  const users = await User.find(q).sort({ createdAt: -1 }).limit(200);
  res.json({ data: users });
});

exports.create = asyncHandler(async (req, res) => {
  const data = clean(req.body);
  if (!data.name || !data.role) throw ApiError.badRequest('Name and role are required');
  if (!data.email && !data.phone) throw ApiError.badRequest('Provide an email or a phone number');
  if (!req.body.password || req.body.password.length < 6) throw ApiError.badRequest('Password must be at least 6 characters');
  const user = await User.create({ ...data, password: req.body.password, mustChangePassword: true });
  audit(req, 'create_user', 'User', user._id, { role: user.role });
  res.status(201).json(user);
});

exports.update = asyncHandler(async (req, res) => {
  const user = await User.findById(req.params.id).select('+password');
  if (!user) throw ApiError.notFound('User not found');
  const data = clean(req.body);

  if (String(user._id) === String(req.user._id)) {
    if (data.isActive === false) throw ApiError.badRequest('You cannot disable your own account');
    if (data.role && data.role !== user.role) throw ApiError.badRequest('You cannot change your own role');
  }

  ['name', 'email', 'phone', 'role', 'designation', 'registrationNo', 'isActive'].forEach((k) => {
    if (req.body[k] !== undefined) user[k] = data[k];
  });
  if (hasValue(req.body.password)) {
    if (req.body.password.length < 6) throw ApiError.badRequest('Password must be at least 6 characters');
    user.password = req.body.password;
    user.mustChangePassword = true;
  }
  await user.save();
  await cache.invalidate.user(user._id); // deactivation / role change must apply on the very next request
  audit(req, 'update_user', 'User', user._id);
  res.json(user);
});

exports.remove = asyncHandler(async (req, res) => {
  const user = await User.findById(req.params.id);
  if (!user) throw ApiError.notFound('User not found');
  if (String(user._id) === String(req.user._id)) throw ApiError.badRequest('You cannot delete your own account');
  if (user.role === 'admin' && user.isActive) {
    const others = await User.countDocuments({ role: 'admin', isActive: true, _id: { $ne: user._id } });
    if (!others) throw ApiError.badRequest('This is the only active admin. Create another admin first.');
  }

  // a patient login is only the key to the portal: the patient record and reports stay, just unlinked
  await Patient.updateMany({ user: user._id }, { $unset: { user: 1 } });
  await Notification.deleteMany({ user: user._id });
  await user.deleteOne();
  await cache.invalidate.user(user._id);
  audit(req, 'delete_user', 'User', user._id, { name: user.name, role: user.role });
  res.json({ message: 'User deleted' });
});
