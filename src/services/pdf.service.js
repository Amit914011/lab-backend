const PDFDocument = require('pdfkit');
const QRCode = require('qrcode');
const env = require('../config/env');
const { rangeText } = require('../utils/helpers');

const C = { ink: '#0B2B3C', teal: '#0E8C8A', grey: '#5B6B75', line: '#D5DEE2', red: '#C7392F', soft: '#EEF5F5' };
const fmt = (d) => (d ? new Date(d).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : '-');
const inr = (n) => `Rs. ${Number(n || 0).toLocaleString('en-IN')}`;
const FLAG_LABEL = { low: 'L', high: 'H', 'critical-low': 'LL', 'critical-high': 'HH', abnormal: 'ABN' };

function header(doc, title) {
  doc.rect(0, 0, doc.page.width, 8).fill(C.teal);
  doc.fillColor(C.ink).font('Helvetica-Bold').fontSize(18).text(env.lab.name, 40, 26, { lineBreak: false });
  doc.font('Helvetica').fontSize(8.5).fillColor(C.grey)
    .text(`${env.lab.address}  |  ${env.lab.phone}  |  ${env.lab.email}`, 40, 50, { lineBreak: false });
  doc.moveTo(40, 68).lineTo(doc.page.width - 40, 68).lineWidth(0.7).strokeColor(C.line).stroke();
  doc.fillColor(C.ink).font('Helvetica-Bold').fontSize(12).text(title, 40, 78, { lineBreak: false });
  doc.y = 100;
}

function kv(doc, x, y, label, value) {
  doc.font('Helvetica').fontSize(8.5).fillColor(C.grey).text(label, x, y, { lineBreak: false });
  doc.font('Helvetica-Bold').fontSize(9.5).fillColor(C.ink).text(String(value ?? '-'), x + 72, y - 1, { width: 170, lineBreak: false });
}

function footers(doc) {
  const range = doc.bufferedPageRange();
  for (let i = 0; i < range.count; i += 1) {
    doc.switchToPage(range.start + i);
    doc.font('Helvetica').fontSize(7.5).fillColor(C.grey)
      .text(`Computer generated report. Page ${i + 1} of ${range.count}`, 40, 790, { width: doc.page.width - 80, align: 'center', lineBreak: false });
  }
}

function patientBlock(doc, order, patient, rightPairs) {
  const y = doc.y;
  doc.roundedRect(40, y, doc.page.width - 80, 92, 4).fill(C.soft);
  kv(doc, 52, y + 10, 'Patient', patient.name);
  kv(doc, 52, y + 26, 'Age / Sex', `${patient.age} yrs / ${patient.gender}`);
  kv(doc, 52, y + 42, 'Patient ID', patient.patientId);
  const x2 = 300;
  rightPairs.forEach(([l, v], i) => kv(doc, x2, y + 10 + i * 16, l, v));
  doc.y = y + 106;
}

async function streamReport(order, patient, res, { download = false } = {}) {
  const doc = new PDFDocument({ size: 'A4', margin: 40, bufferPages: true });
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `${download ? 'attachment' : 'inline'}; filename="${order.reportNo || order.orderNo}.pdf"`);
  doc.pipe(res);

  header(doc, 'Laboratory Report');
  patientBlock(doc, order, patient, [
    ['Report No', order.reportNo],
    ['Sample ID', order.sample?.sampleId],
    ['Collected', fmt(order.sample?.collectedAt)],
    ['Reported', fmt(order.approvedAt)],
    ['Referred by', order.referredBy || 'Self'],
  ]);

  const cols = { p: 40, r: 235, u: 320, ref: 395, f: 505 };
  const newPage = () => { doc.addPage(); header(doc, 'Laboratory Report (continued)'); };

  order.items.forEach((item) => {
    if (doc.y > 700) newPage();
    doc.font('Helvetica-Bold').fontSize(11).fillColor(C.teal).text(item.name, 40, doc.y + 4, { lineBreak: false });
    let y = doc.y + 20;
    doc.rect(40, y, doc.page.width - 80, 16).fill(C.ink);
    doc.font('Helvetica-Bold').fontSize(8.5).fillColor('#FFFFFF');
    doc.text('Parameter', cols.p + 6, y + 4, { lineBreak: false });
    doc.text('Result', cols.r, y + 4, { lineBreak: false });
    doc.text('Unit', cols.u, y + 4, { lineBreak: false });
    doc.text('Reference range', cols.ref, y + 4, { lineBreak: false });
    doc.text('Flag', cols.f, y + 4, { lineBreak: false });
    y += 16;

    item.results.forEach((r, i) => {
      if (y > 760) { newPage(); y = doc.y; }
      if (i % 2 === 1) doc.rect(40, y, doc.page.width - 80, 17).fill('#F7FAFB');
      const bad = r.flag && r.flag !== 'normal';
      doc.font('Helvetica').fontSize(9).fillColor(C.ink).text(r.name, cols.p + 6, y + 4, { width: 185, lineBreak: false });
      doc.font(bad ? 'Helvetica-Bold' : 'Helvetica').fillColor(bad ? C.red : C.ink)
        .text(r.value || '-', cols.r, y + 4, { width: 80, lineBreak: false });
      doc.font('Helvetica').fillColor(C.grey).text(r.unit || '', cols.u, y + 4, { width: 70, lineBreak: false });
      doc.text(rangeText(r), cols.ref, y + 4, { width: 105, lineBreak: false });
      doc.font('Helvetica-Bold').fillColor(C.red).text(FLAG_LABEL[r.flag] || '', cols.f, y + 4, { width: 45, lineBreak: false });
      y += 17;
    });
    doc.moveTo(40, y).lineTo(doc.page.width - 40, y).lineWidth(0.5).strokeColor(C.line).stroke();
    doc.y = y + 8;
  });

  if (doc.y > 640) newPage();
  if (order.doctorRemarks) {
    doc.font('Helvetica-Bold').fontSize(9).fillColor(C.ink).text('Remarks / Interpretation', 40, doc.y + 6);
    doc.font('Helvetica').fontSize(9).fillColor(C.ink).text(order.doctorRemarks, 40, doc.y + 2, { width: 360 });
  }

  const by = Math.max(doc.y + 24, 660);
  const verifyUrl = `${env.clientUrl}/verify/${order.reportNo}`;
  const qr = await QRCode.toBuffer(verifyUrl, { margin: 1, width: 120 });
  doc.image(qr, 40, by, { width: 70 });
  doc.font('Helvetica').fontSize(7.5).fillColor(C.grey).text('Scan to verify this report', 40, by + 72, { lineBreak: false });
  doc.moveTo(380, by + 40).lineTo(doc.page.width - 40, by + 40).lineWidth(0.7).strokeColor(C.grey).stroke();
  doc.font('Helvetica-Bold').fontSize(10).fillColor(C.ink).text(order.approvedByName || '-', 380, by + 46, { lineBreak: false });
  doc.font('Helvetica').fontSize(8.5).fillColor(C.grey)
    .text(`Pathologist${order.approvedByReg ? `  |  Reg. ${order.approvedByReg}` : ''}`, 380, by + 60, { lineBreak: false });

  footers(doc);
  doc.end();
}

function streamInvoice(order, patient, payments, res) {
  const doc = new PDFDocument({ size: 'A4', margin: 40, bufferPages: true });
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `inline; filename="invoice-${order.orderNo}.pdf"`);
  doc.pipe(res);

  header(doc, 'Invoice / Bill');
  patientBlock(doc, order, patient, [
    ['Order No', order.orderNo],
    ['Date', fmt(order.createdAt)],
    ['Sample ID', order.sample?.sampleId],
    ['Referred by', order.referredBy || 'Self'],
    ['Payment', order.paymentStatus],
  ]);

  let y = doc.y;
  doc.rect(40, y, doc.page.width - 80, 16).fill(C.ink);
  doc.font('Helvetica-Bold').fontSize(8.5).fillColor('#FFFFFF');
  doc.text('Test', 46, y + 4, { lineBreak: false });
  doc.text('Sample', 300, y + 4, { lineBreak: false });
  doc.text('Amount', 470, y + 4, { width: 70, align: 'right', lineBreak: false });
  y += 16;
  order.items.forEach((it, i) => {
    if (i % 2 === 1) doc.rect(40, y, doc.page.width - 80, 18).fill('#F7FAFB');
    doc.font('Helvetica').fontSize(9.5).fillColor(C.ink).text(it.name, 46, y + 5, { width: 240, lineBreak: false });
    doc.fillColor(C.grey).text(it.sampleType || '', 300, y + 5, { lineBreak: false });
    doc.fillColor(C.ink).text(inr(it.price), 470, y + 5, { width: 70, align: 'right', lineBreak: false });
    y += 18;
  });
  y += 10;
  const line = (label, value, bold) => {
    doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(bold ? 11 : 9.5).fillColor(C.ink);
    doc.text(label, 340, y, { lineBreak: false });
    doc.text(value, 440, y, { width: 100, align: 'right', lineBreak: false });
    y += bold ? 20 : 16;
  };
  line('Subtotal', inr(order.subtotal));
  line('Discount', `- ${inr(order.discount)}`);
  line('Total', inr(order.total), true);
  line('Paid', inr(order.paidAmount));
  line('Balance due', inr(order.total - order.paidAmount), true);

  if (payments.length) {
    y += 10;
    doc.font('Helvetica-Bold').fontSize(9.5).fillColor(C.ink).text('Payments received', 40, y, { lineBreak: false });
    y += 16;
    payments.forEach((p) => {
      doc.font('Helvetica').fontSize(9).fillColor(C.grey)
        .text(`${p.receiptNo}  |  ${fmt(p.createdAt)}  |  ${p.mode.toUpperCase()}  |  ${inr(p.amount)}`, 40, y, { lineBreak: false });
      y += 14;
    });
  }
  footers(doc);
  doc.end();
}

module.exports = { streamReport, streamInvoice };
