const { Server } = require('socket.io');
const jwt = require('jsonwebtoken');
const env = require('../config/env');
const { User } = require('../models');

let io = null;

function initSocket(httpServer) {
  io = new Server(httpServer, {
    cors: { origin: env.clientUrl, credentials: true },
  });

  io.use(async (socket, next) => {
    try {
      const token = socket.handshake.auth?.token;
      if (!token) return next(new Error('unauthorized'));
      const payload = jwt.verify(token, env.jwtSecret);
      const user = await User.findById(payload.id).select('role isActive name');
      if (!user || !user.isActive) return next(new Error('unauthorized'));
      socket.user = user;
      next();
    } catch (e) {
      next(new Error('unauthorized'));
    }
  });

  io.on('connection', (socket) => {
    socket.join(`user:${socket.user._id}`);
    socket.join(`role:${socket.user.role}`);
  });

  return io;
}

const emitToRoles = (roles, event, payload) => {
  if (!io) return;
  roles.forEach((r) => io.to(`role:${r}`).emit(event, payload));
};

const emitToUsers = (userIds, event, payload) => {
  if (!io) return;
  userIds.filter(Boolean).forEach((id) => io.to(`user:${id}`).emit(event, payload));
};

module.exports = { initSocket, emitToRoles, emitToUsers };
