const mongoose = require('mongoose');
const { ORDER_STATUS, FLAGS } = require('../utils/constants');

const resultSchema = new mongoose.Schema({
  name: String,
  unit: String,
  resultType: { type: String, enum: ['number', 'text'], default: 'number' },
  refMin: Number,
  refMax: Number,
  refText: String,
  criticalLow: Number,
  criticalHigh: Number,
  value: { type: String, default: '' },
  flag: { type: String, enum: FLAGS },
});

const itemSchema = new mongoose.Schema({
  test: { type: mongoose.Schema.Types.ObjectId, ref: 'Test' },
  code: String,
  name: String,
  sampleType: String,
  price: Number,
  results: [resultSchema],
});

const historySchema = new mongoose.Schema(
  {
    status: String,
    by: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    byName: String,
    note: String,
    at: { type: Date, default: Date.now },
  },
  { _id: false }
);

const attachmentSchema = new mongoose.Schema({
  originalName: String,
  filename: String,
  mimeType: String,
  size: Number,
  uploadedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  uploadedByName: String,
  uploadedAt: { type: Date, default: Date.now },
});

const orderSchema = new mongoose.Schema(
  {
    orderNo: { type: String, unique: true, index: true },
    patient: { type: mongoose.Schema.Types.ObjectId, ref: 'Patient', required: true, index: true },
    referredBy: { type: String, trim: true },
    collectionType: { type: String, enum: ['walk-in', 'home'], default: 'walk-in' },
    collectionAddress: { type: String, trim: true },
    priority: { type: String, enum: ['routine', 'urgent'], default: 'routine' },

    items: [itemSchema],

    sample: {
      sampleId: String,
      status: { type: String, enum: ['pending', 'collected', 'received', 'rejected'], default: 'pending' },
      collectedAt: Date,
      collectedByName: String,
      receivedAt: Date,
      receivedByName: String,
      rejectReason: String,
    },

    status: { type: String, enum: Object.values(ORDER_STATUS), default: ORDER_STATUS.REGISTERED, index: true },
    statusHistory: [historySchema],

    subtotal: { type: Number, default: 0 },
    discount: { type: Number, default: 0 },
    total: { type: Number, default: 0 },
    paidAmount: { type: Number, default: 0 },
    paymentStatus: { type: String, enum: ['unpaid', 'partial', 'paid'], default: 'unpaid' },

    hasCritical: { type: Boolean, default: false },
    doctorRemarks: String,
    approvedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    approvedByName: String,
    approvedByReg: String,
    approvedAt: Date,
    reportNo: { type: String, index: true, sparse: true },
    deliveredAt: Date,
    deliveredByName: String,

    attachments: [attachmentSchema],
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

orderSchema.index({ createdAt: -1 });

module.exports = mongoose.model('Order', orderSchema);
