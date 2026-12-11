const router = require('express').Router();
const c = require('../controllers/order.controller');
const upload = require('../middleware/upload');
const { protect, authorize } = require('../middleware/auth');

router.use(protect);

router.get('/', c.list);
router.post('/', authorize('admin', 'receptionist'), c.create);
router.get('/:id', c.get);
router.delete('/:id', authorize('admin'), c.remove);

router.post('/:id/collect-sample', authorize('admin', 'receptionist', 'technician'), c.collectSample);
router.post('/:id/reject-sample', authorize('admin', 'technician'), c.rejectSample);
router.post('/:id/receive', authorize('admin', 'technician'), c.receiveSample);
router.put('/:id/results', authorize('admin', 'technician'), c.saveResults);

router.post('/:id/attachments', authorize('admin', 'technician'), upload.single('file'), c.addAttachment);
router.get('/:id/attachments/:fileId', c.downloadAttachment);
router.delete('/:id/attachments/:fileId', authorize('admin', 'technician'), c.removeAttachment);

router.post('/:id/approve', authorize('admin', 'doctor'), c.approve);
router.post('/:id/send-back', authorize('admin', 'doctor'), c.sendBack);

router.post('/:id/deliver', authorize('admin', 'receptionist'), c.deliver);
router.post('/:id/cancel', authorize('admin', 'receptionist'), c.cancel);
router.post('/:id/payments', authorize('admin', 'receptionist'), c.addPayment);

router.get('/:id/report', c.report);
router.get('/:id/invoice', authorize('admin', 'receptionist', 'patient'), c.invoice);

module.exports = router;
