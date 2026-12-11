const { Counter } = require('../models');

async function nextSeq(key) {
  const c = await Counter.findOneAndUpdate({ key }, { $inc: { seq: 1 } }, { new: true, upsert: true });
  return c.seq;
}

const pad = (n, l) => String(n).padStart(l, '0');

exports.patientId = async () => `PT-${pad(await nextSeq('patient'), 6)}`;

exports.orderNo = async () => {
  const y = new Date().getFullYear();
  return `ORD-${y}-${pad(await nextSeq(`order-${y}`), 5)}`;
};

exports.sampleId = async () => {
  const d = new Date();
  const ymd = `${String(d.getFullYear()).slice(2)}${pad(d.getMonth() + 1, 2)}${pad(d.getDate(), 2)}`;
  return `S${ymd}${pad(await nextSeq(`sample-${ymd}`), 4)}`;
};

exports.reportNo = async () => {
  const y = new Date().getFullYear();
  return `RPT-${y}-${pad(await nextSeq(`report-${y}`), 5)}`;
};

exports.receiptNo = async () => `RC-${pad(await nextSeq('receipt'), 6)}`;
