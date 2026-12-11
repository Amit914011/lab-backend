const router = require('express').Router();
const c = require('../controllers/patient.controller');
const { protect, authorize } = require('../middleware/auth');

router.use(protect);
router.get('/', authorize('admin', 'receptionist'), c.list);
router.post('/', authorize('admin', 'receptionist'), c.create);
router.get('/:id', authorize('admin', 'receptionist', 'doctor', 'technician'), c.get);
router.put('/:id', authorize('admin', 'receptionist'), c.update);
router.get('/:id/delete-preview', authorize('admin'), c.deletePreview);
router.delete('/:id', authorize('admin'), c.remove);

module.exports = router;
