const mongoose = require('mongoose');

const paymentSchema = new mongoose.Schema(
  {
    order: { type: mongoose.Schema.Types.ObjectId, ref: 'Order', required: true, index: true },
    patient: { type: mongoose.Schema.Types.ObjectId, ref: 'Patient' },
    amount: { type: Number, required: true, min: 1 },
    mode: { type: String, enum: ['cash', 'upi', 'card', 'other'], default: 'cash' },
    reference: String,
    receiptNo: String,
    receivedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    receivedByName: String,
  },
  { timestamps: true }
);

module.exports = mongoose.model('Payment', paymentSchema);
