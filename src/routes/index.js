const router = require('express').Router();
const m = require('./misc.routes');

router.get('/health', (_req, res) => res.json({ status: 'ok', time: new Date() }));
router.use('/auth', require('./auth.routes'));
router.use('/users', require('./user.routes'));
router.use('/patients', require('./patient.routes'));
router.use('/tests', require('./test.routes'));
router.use('/orders', require('./order.routes'));
router.use('/dashboard', m.dashboardRouter);
router.use('/notifications', m.notificationRouter);
router.use('/appointments', m.appointmentRouter);
router.use('/audit', m.auditRouter);
router.use('/public', m.publicRouter);

module.exports = router;
