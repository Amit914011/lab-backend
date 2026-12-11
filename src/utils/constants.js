const ROLES = {
  ADMIN: 'admin',
  RECEPTIONIST: 'receptionist',
  TECHNICIAN: 'technician',
  DOCTOR: 'doctor',
  PATIENT: 'patient',
};

const STAFF_ROLES = [ROLES.ADMIN, ROLES.RECEPTIONIST, ROLES.TECHNICIAN, ROLES.DOCTOR];

const ORDER_STATUS = {
  REGISTERED: 'registered',
  SAMPLE_COLLECTED: 'sample_collected',
  PROCESSING: 'processing',
  PENDING_APPROVAL: 'pending_approval',
  APPROVED: 'approved',
  DELIVERED: 'delivered',
  CANCELLED: 'cancelled',
};

const FLAGS = ['normal', 'low', 'high', 'critical-low', 'critical-high', 'abnormal'];

module.exports = { ROLES, STAFF_ROLES, ORDER_STATUS, FLAGS };
