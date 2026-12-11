const express = require('express');
const { protect, authorize } = require('../middleware/auth');
const dashboard = require('../controllers/dashboard.controller');
const notification = require('../controllers/notification.controller');
const appointment = require('../controllers/appointment.controller');
const audit = require('../controllers/audit.controller');
const pub = require('../controllers/public.controller');

const dashboardRouter = express.Router();
dashboardRouter.get('/summary', protect, dashboard.summary);

const notificationRouter = express.Router();
notificationRouter.use(protect);
notificationRouter.get('/', notification.list);
notificationRouter.patch('/read-all', notification.markAllRead);
notificationRouter.delete('/', notification.removeAll);
notificationRouter.patch('/:id/read', notification.setRead);
notificationRouter.delete('/:id', notification.remove);

const appointmentRouter = express.Router();
appointmentRouter.use(protect);
appointmentRouter.get('/', appointment.list);
appointmentRouter.post('/', authorize('admin', 'receptionist', 'patient'), appointment.create);
appointmentRouter.patch('/:id/status', authorize('admin', 'receptionist'), appointment.updateStatus);
appointmentRouter.delete('/:id', authorize('admin'), appointment.remove);

const auditRouter = express.Router();
auditRouter.get('/', protect, authorize('admin'), audit.list);

const publicRouter = express.Router();
publicRouter.get('/verify/:reportNo', pub.verify);

module.exports = { dashboardRouter, notificationRouter, appointmentRouter, auditRouter, publicRouter };
