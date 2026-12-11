const escapeRegex = (s = '') => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const hasValue = (v) => v !== undefined && v !== null && String(v).trim() !== '';

const num = (v) => {
  if (!hasValue(v)) return undefined;
  const n = Number(v);
  return Number.isFinite(n) ? n : undefined;
};

// Decide flag for one result value against its parameter definition
function computeFlag(param, value, manualFlag) {
  if (!hasValue(value)) return undefined;
  if (param.resultType === 'text') {
    return manualFlag === 'abnormal' ? 'abnormal' : 'normal';
  }
  const v = parseFloat(String(value).replace(/,/g, ''));
  if (Number.isNaN(v)) return undefined;
  if (param.criticalLow != null && v < param.criticalLow) return 'critical-low';
  if (param.criticalHigh != null && v > param.criticalHigh) return 'critical-high';
  if (param.refMin != null && v < param.refMin) return 'low';
  if (param.refMax != null && v > param.refMax) return 'high';
  return 'normal';
}

function rangeText(p) {
  if (p.refText) return p.refText;
  if (p.refMin != null && p.refMax != null) return `${p.refMin} - ${p.refMax}`;
  if (p.refMin != null) return `> ${p.refMin}`;
  if (p.refMax != null) return `< ${p.refMax}`;
  return '-';
}

const maskName = (name = '') =>
  name
    .split(' ')
    .filter(Boolean)
    .map((w) => w[0] + '*'.repeat(Math.max(w.length - 1, 2)))
    .join(' ');

module.exports = { escapeRegex, hasValue, num, computeFlag, rangeText, maskName };
