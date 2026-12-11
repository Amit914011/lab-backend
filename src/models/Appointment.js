const mongoose = require('mongoose');

const appointmentSchema = new mongoose.Schema(
  {
    patient: { type: mongoose.Schema.Types.ObjectId, ref: 'Patient', required: true },
    requestedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    date: { type: Date, required: true },
    slot: { type: String, trim: true },
    type: { type: String, enum: ['walk-in', 'home'], default: 'walk-in' },
    address: { type: String, trim: true },
    tests: [String],
    notes: { type: String, trim: true },
    status: { type: String, enum: ['requested', 'confirmed', 'completed', 'cancelled'], default: 'requested' },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Appointment', appointmentSchema);
