const { AuditLog } = require('../models');

// fire-and-forget: audit failure must never break the main request
module.exports = function audit(req, action, entity, entityId, meta) {
  AuditLog.create({
    user: req.user?._id,
    userName: req.user?.name,
    role: req.user?.role,
    action,
    entity,
    entityId: entityId ? String(entityId) : undefined,
    meta,
    ip: req.ip,
  }).catch((e) => console.error('[audit]', e.message));
};
