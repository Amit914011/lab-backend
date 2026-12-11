const router = require('express').Router();
const c = require('../controllers/user.controller');
const { protect, authorize } = require('../middleware/auth');

router.use(protect, authorize('admin'));
router.route('/').get(c.list).post(c.create);
router.put('/:id', c.update);
router.delete('/:id', c.remove);

module.exports = router;
