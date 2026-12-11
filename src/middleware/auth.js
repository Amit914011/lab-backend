const jwt = require('jsonwebtoken');
const env = require('../config/env');
const { User } = require('../models');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const cache = require('../services/cache.service');

exports.protect = asyncHandler(async (req, _res, next) => {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) throw ApiError.unauthorized();

  let payload;
  try {
    payload = jwt.verify(token, env.jwtSecret);
  } catch (e) {
    throw ApiError.unauthorized('Session expired, please login again');
  }

  // every request needs the user: serve it from Redis when possible (cleared whenever the user is edited)
  let user;
  const cached = await cache.get(`user:${payload.id}`);
  if (cached) {
    user = User.hydrate(cached);
  } else {
    user = await User.findById(payload.id);
    if (user) await cache.set(`user:${payload.id}`, user.toObject(), 300);
  }
  if (!user || !user.isActive) throw ApiError.unauthorized('Account not found or disabled');
  req.user = user;
  next();
});

exports.authorize = (...roles) => (req, _res, next) =>
  roles.includes(req.user.role) ? next() : next(ApiError.forbidden());
