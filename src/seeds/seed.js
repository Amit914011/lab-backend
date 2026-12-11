/* Demo data. WARNING: clears all lab collections first. Run: npm run seed */
const connectDB = require('../config/db');
const mongoose = require('mongoose');
const { User, Counter, Patient, Test, Order, Payment, Notification, AuditLog, Appointment } = require('../models');
const counter = require('../services/counter.service');
const { createPatient } = require('../services/patient.service');
const { computeFlag } = require('../utils/helpers');

const P = (name, unit, refMin, refMax, extra = {}) => ({ name, unit, resultType: 'number', refMin, refMax, ...extra });
const T = (name, unit, refText) => ({ name, unit, resultType: 'text', refText });

const TESTS = [
  { code: 'CBC', name: 'Complete Blood Count (CBC)', category: 'Hematology', sampleType: 'EDTA Blood', price: 350, turnaroundHours: 6, parameters: [
    P('Hemoglobin', 'g/dL', 13, 17, { criticalLow: 7, criticalHigh: 20 }),
    P('Total WBC Count', '/cumm', 4000, 11000, { criticalLow: 2000, criticalHigh: 30000 }),
    P('RBC Count', 'million/cumm', 4.5, 5.5),
    P('Platelet Count', 'lakh/cumm', 1.5, 4.1, { criticalLow: 0.5 }),
    P('PCV / Hematocrit', '%', 40, 50),
    P('MCV', 'fL', 83, 101), P('MCH', 'pg', 27, 32), P('MCHC', 'g/dL', 31.5, 34.5),
  ] },
  { code: 'FBS', name: 'Blood Sugar - Fasting', category: 'Biochemistry', sampleType: 'Fluoride Plasma', price: 80, turnaroundHours: 4, parameters: [
    P('Glucose (Fasting)', 'mg/dL', 70, 100, { criticalLow: 40, criticalHigh: 400 }),
  ] },
  { code: 'PPBS', name: 'Blood Sugar - Post Prandial', category: 'Biochemistry', sampleType: 'Fluoride Plasma', price: 80, turnaroundHours: 4, parameters: [
    P('Glucose (Post Prandial)', 'mg/dL', 70, 140, { criticalLow: 40, criticalHigh: 400 }),
  ] },
  { code: 'HBA1C', name: 'HbA1c (Glycosylated Hemoglobin)', category: 'Biochemistry', sampleType: 'EDTA Blood', price: 550, turnaroundHours: 8, parameters: [
    P('HbA1c', '%', 4, 5.6),
  ] },
  { code: 'LIPID', name: 'Lipid Profile', category: 'Biochemistry', sampleType: 'Serum', price: 600, turnaroundHours: 8, instructions: '10-12 hours fasting required', parameters: [
    P('Total Cholesterol', 'mg/dL', undefined, 200), P('Triglycerides', 'mg/dL', undefined, 150),
    P('HDL Cholesterol', 'mg/dL', 40, undefined), P('LDL Cholesterol', 'mg/dL', undefined, 100), P('VLDL Cholesterol', 'mg/dL', 5, 40),
  ] },
  { code: 'LFT', name: 'Liver Function Test (LFT)', category: 'Biochemistry', sampleType: 'Serum', price: 700, turnaroundHours: 8, parameters: [
    P('Bilirubin Total', 'mg/dL', 0.3, 1.2), P('SGOT (AST)', 'U/L', 5, 40), P('SGPT (ALT)', 'U/L', 7, 56),
    P('Alkaline Phosphatase', 'U/L', 44, 147), P('Total Protein', 'g/dL', 6, 8.3), P('Albumin', 'g/dL', 3.5, 5),
  ] },
  { code: 'KFT', name: 'Kidney Function Test (KFT)', category: 'Biochemistry', sampleType: 'Serum', price: 650, turnaroundHours: 8, parameters: [
    P('Urea', 'mg/dL', 15, 40), P('Creatinine', 'mg/dL', 0.7, 1.3, { criticalHigh: 10 }), P('Uric Acid', 'mg/dL', 3.5, 7.2),
    P('Sodium', 'mmol/L', 135, 145, { criticalLow: 120, criticalHigh: 160 }), P('Potassium', 'mmol/L', 3.5, 5.1, { criticalLow: 2.5, criticalHigh: 6.5 }),
  ] },
  { code: 'THY', name: 'Thyroid Profile (T3, T4, TSH)', category: 'Hormones', sampleType: 'Serum', price: 550, turnaroundHours: 12, parameters: [
    P('T3 (Total)', 'ng/mL', 0.8, 2), P('T4 (Total)', 'ug/dL', 5.1, 14.1), P('TSH', 'uIU/mL', 0.27, 4.2),
  ] },
  { code: 'URINE', name: 'Urine Routine Examination', category: 'Clinical Pathology', sampleType: 'Urine', price: 120, turnaroundHours: 3, parameters: [
    T('Colour', '', 'Pale yellow'), T('Appearance', '', 'Clear'),
    P('pH', '', 4.5, 8), P('Specific Gravity', '', 1.005, 1.03),
    T('Protein', '', 'Nil'), T('Glucose', '', 'Nil'), T('Pus Cells', '/hpf', '0 - 5'), T('RBC', '/hpf', 'Nil'),
  ] },
  { code: 'VITD', name: 'Vitamin D (25-OH)', category: 'Vitamins', sampleType: 'Serum', price: 900, turnaroundHours: 24, parameters: [P('25-OH Vitamin D', 'ng/mL', 30, 100)] },
  { code: 'B12', name: 'Vitamin B12', category: 'Vitamins', sampleType: 'Serum', price: 700, turnaroundHours: 24, parameters: [P('Vitamin B12', 'pg/mL', 200, 900)] },
  { code: 'CRP', name: 'C-Reactive Protein (CRP)', category: 'Immunology', sampleType: 'Serum', price: 400, turnaroundHours: 6, parameters: [P('CRP', 'mg/L', undefined, 6)] },
  { code: 'DENNS1', name: 'Dengue NS1 Antigen', category: 'Serology', sampleType: 'Serum', price: 600, turnaroundHours: 6, parameters: [T('Dengue NS1 Antigen', '', 'Negative')] },
  { code: 'MP', name: 'Malaria Parasite (MP) Card Test', category: 'Serology', sampleType: 'EDTA Blood', price: 200, turnaroundHours: 3, parameters: [T('Malaria Parasite', '', 'Not detected')] },
];

const mid = (r) => {
  if (r.resultType === 'text') return r.refText || 'Normal';
  if (r.refMin != null && r.refMax != null) return +((r.refMin + r.refMax) / 2).toFixed(r.refMax < 10 ? 2 : 1);
  if (r.refMax != null) return +(r.refMax * 0.7).toFixed(1);
  return +(r.refMin * 1.3).toFixed(1);
};

const daysAgo = (d, h = 0) => new Date(Date.now() - d * 864e5 - h * 36e5);

async function makeOrder({ patient, codes, stage, by, daysBack = 0, paid = 0, overrides = {}, urgent = false, referredBy, collectionType = 'walk-in', address }) {
  const tests = await Test.find({ code: { $in: codes } });
  const items = tests.map((t) => ({
    test: t._id, code: t.code, name: t.name, sampleType: t.sampleType, price: t.price,
    results: t.parameters.map((p) => ({
      name: p.name, unit: p.unit, resultType: p.resultType, refMin: p.refMin, refMax: p.refMax,
      refText: p.refText, criticalLow: p.criticalLow, criticalHigh: p.criticalHigh, value: '',
    })),
  }));
  const subtotal = items.reduce((s, i) => s + i.price, 0);
  const stages = ['registered', 'sample_collected', 'processing', 'pending_approval', 'approved', 'delivered'];
  const at = stages.indexOf(stage);
  const base = daysAgo(daysBack, 3);
  const h = (status, hrs, user, note) => ({ status, by: user._id, byName: user.name, note, at: new Date(base.getTime() + hrs * 36e5) });

  const history = [h('registered', 0, by.recep, 'Order registered')];
  const sample = { sampleId: await counter.sampleId(), status: 'pending' };
  if (at >= 1) { history.push(h('sample_collected', 0.3, by.recep, 'Sample collected')); Object.assign(sample, { status: 'collected', collectedAt: new Date(base.getTime() + 0.3 * 36e5), collectedByName: by.recep.name }); }
  if (at >= 2) { history.push(h('processing', 0.8, by.tech, 'Sample received in lab, testing started')); Object.assign(sample, { status: 'received', receivedAt: new Date(base.getTime() + 0.8 * 36e5), receivedByName: by.tech.name }); }

  let hasCritical = false;
  if (at >= 2) {
    items.forEach((it) => it.results.forEach((r) => {
      const v = overrides[r.name] !== undefined ? overrides[r.name] : mid(r);
      r.value = String(v);
      r.flag = computeFlag(r, r.value);
      if (r.flag && r.flag.startsWith('critical')) hasCritical = true;
    }));
  }
  if (at >= 3) history.push(h('pending_approval', 2.5, by.tech, hasCritical ? 'Results submitted - critical value found' : 'Results submitted for approval'));

  const doc = {
    orderNo: await counter.orderNo(), patient: patient._id, referredBy, collectionType, collectionAddress: address,
    priority: urgent ? 'urgent' : 'routine', items, sample, subtotal, discount: 0, total: subtotal,
    paymentStatus: 'unpaid', hasCritical: at >= 3 ? hasCritical : false, createdBy: by.recep._id, createdAt: base,
  };
  if (at >= 4) {
    history.push(h('approved', 4, by.doc, 'Report approved and signed'));
    Object.assign(doc, {
      reportNo: await counter.reportNo(), approvedBy: by.doc._id, approvedByName: by.doc.name, approvedByReg: by.doc.registrationNo,
      approvedAt: new Date(base.getTime() + 4 * 36e5),
      doctorRemarks: hasCritical ? 'Critical value noted. Clinical correlation advised.' : 'Values are within acceptable limits except as flagged. Clinical correlation advised.',
    });
  }
  if (at >= 5) { history.push(h('delivered', 6, by.recep, 'Report handed over to patient')); Object.assign(doc, { deliveredAt: new Date(base.getTime() + 6 * 36e5), deliveredByName: by.recep.name }); }
  doc.status = stage;
  doc.statusHistory = history;

  const order = await Order.create(doc);
  if (paid > 0) {
    const amt = Math.min(paid, subtotal);
    await Payment.create({ order: order._id, patient: patient._id, amount: amt, mode: 'upi', reference: 'UPI-DEMO', receiptNo: await counter.receiptNo(), receivedBy: by.recep._id, receivedByName: by.recep.name, createdAt: base });
    order.paidAmount = amt;
    order.paymentStatus = amt >= subtotal ? 'paid' : 'partial';
    await order.save();
  }
  return order;
}

async function run() {
  await connectDB();
  await Promise.all([User, Counter, Patient, Test, Order, Payment, Notification, AuditLog, Appointment].map((m) => m.deleteMany({})));

  const mk = (name, email, role, password, extra = {}) => User.create({ name, email, role, password, ...extra });
  const admin = await mk('Lab Admin', 'admin@lab.com', 'admin', 'Admin@123');
  const recep = await mk('Priya Mishra', 'reception@lab.com', 'receptionist', 'Reception@123', { designation: 'Front desk' });
  const tech = await mk('Imran Khan', 'tech@lab.com', 'technician', 'Tech@123', { designation: 'Senior Lab Technician' });
  const doc = await mk('Dr. Anil Srivastava', 'doctor@lab.com', 'doctor', 'Doctor@123', { designation: 'MD Pathology', registrationNo: 'UPMC-48213' });
  await Test.insertMany(TESTS);

  const by = { recep, tech, doc };
  const mkPatient = (d) => createPatient(d, recep);
  const rajesh = await mkPatient({ name: 'Rajesh Kumar', age: 42, gender: 'male', phone: '9876543210', email: 'patient@lab.com', address: 'Aliganj, Lucknow' });
  const anita = await mkPatient({ name: 'Anita Singh', age: 35, gender: 'female', phone: '9811122233', address: 'Gomti Nagar, Lucknow' });
  const arif = await mkPatient({ name: 'Mohd Arif', age: 51, gender: 'male', phone: '9922233344', address: 'Chowk, Lucknow' });
  const sunita = await mkPatient({ name: 'Sunita Verma', age: 29, gender: 'female', phone: '9833344455', address: 'Indira Nagar, Lucknow' });

  const demoUser = await User.findById(rajesh.user).select('+password');
  demoUser.password = 'Patient@123';
  demoUser.mustChangePassword = false;
  await demoUser.save();

  await makeOrder({ patient: sunita, codes: ['CBC', 'FBS'], stage: 'registered', by, daysBack: 0, referredBy: 'Dr. R. Gupta' });
  await makeOrder({ patient: anita, codes: ['LIPID'], stage: 'sample_collected', by, daysBack: 0, paid: 600, urgent: true });
  await makeOrder({ patient: arif, codes: ['LFT', 'KFT'], stage: 'processing', by, daysBack: 1, paid: 700, referredBy: 'Dr. S. Tiwari' });
  await makeOrder({ patient: rajesh, codes: ['CBC', 'THY'], stage: 'pending_approval', by, daysBack: 1, paid: 900, overrides: { Hemoglobin: 6.4, 'Platelet Count': 1.1 }, urgent: true });
  await makeOrder({ patient: sunita, codes: ['HBA1C', 'LIPID'], stage: 'approved', by, daysBack: 2, paid: 1150, overrides: { HbA1c: 6.3, 'LDL Cholesterol': 128 } });
  await makeOrder({ patient: rajesh, codes: ['VITD', 'B12'], stage: 'delivered', by, daysBack: 4, paid: 1600, overrides: { '25-OH Vitamin D': 14.2 } });
  await makeOrder({ patient: anita, codes: ['URINE', 'CRP'], stage: 'delivered', by, daysBack: 5, paid: 520, overrides: { CRP: 11.8 } });
  await makeOrder({ patient: arif, codes: ['PPBS', 'FBS'], stage: 'delivered', by, daysBack: 6, paid: 160, overrides: { 'Glucose (Fasting)': 126, 'Glucose (Post Prandial)': 188 } });
  await makeOrder({ patient: rajesh, codes: ['DENNS1'], stage: 'registered', by, daysBack: 0, collectionType: 'home', address: 'Aliganj, Lucknow', paid: 300 });

  await Appointment.create({ patient: anita._id, requestedBy: anita.user, date: daysAgo(-1), slot: '08:00 - 09:00 AM', type: 'home', address: 'Gomti Nagar, Lucknow', tests: ['Thyroid Profile'], notes: 'Fasting from 10 pm' });
  await Notification.insertMany([
    { user: doc._id, title: 'CRITICAL value - urgent review', message: 'Hemoglobin is very low on a pending report', type: 'critical', link: '/queue/approval' },
    { user: recep._id, title: 'Report is ready', message: 'A report is waiting to be handed over', type: 'success', link: '/queue/ready' },
  ]);

  console.log('\nSeed complete. Demo logins:');
  console.log('  admin          admin@lab.com      / Admin@123');
  console.log('  receptionist   reception@lab.com  / Reception@123');
  console.log('  technician     tech@lab.com       / Tech@123');
  console.log('  doctor         doctor@lab.com     / Doctor@123');
  console.log('  patient        9876543210         / Patient@123\n');
  await mongoose.disconnect();
}

run().catch(async (e) => { console.error(e); await mongoose.disconnect(); process.exit(1); });
