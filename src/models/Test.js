const mongoose = require('mongoose');

const parameterSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  unit: { type: String, trim: true },
  resultType: { type: String, enum: ['number', 'text'], default: 'number' },
  refMin: Number,
  refMax: Number,
  refText: { type: String, trim: true },
  criticalLow: Number,
  criticalHigh: Number,
});

const testSchema = new mongoose.Schema(
  {
    code: { type: String, required: true, unique: true, uppercase: true, trim: true },
    name: { type: String, required: true, trim: true },
    category: { type: String, default: 'General', trim: true },
    sampleType: { type: String, default: 'Blood', trim: true },
    price: { type: Number, required: true, min: 0 },
    turnaroundHours: { type: Number, default: 24 },
    instructions: { type: String, trim: true },
    parameters: { type: [parameterSchema], default: [] },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Test', testSchema);
