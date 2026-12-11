const { Test } = require('../models');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const audit = require('../services/audit.service');
const cache = require('../services/cache.service');
const { escapeRegex, num, hasValue } = require('../utils/helpers');

const cleanParams = (arr = []) =>
  arr
    .filter((p) => hasValue(p.name))
    .map((p) => ({
      name: p.name.trim(),
      unit: p.unit,
      resultType: p.resultType === 'text' ? 'text' : 'number',
      refMin: num(p.refMin),
      refMax: num(p.refMax),
      refText: hasValue(p.refText) ? p.refText : undefined,
      criticalLow: num(p.criticalLow),
      criticalHigh: num(p.criticalHigh),
    }));

const cleanTest = (b) => ({
  code: b.code,
  name: b.name,
  category: b.category,
  sampleType: b.sampleType,
  price: Number(b.price),
  turnaroundHours: Number(b.turnaroundHours) || 24,
  instructions: b.instructions,
  isActive: b.isActive,
  parameters: cleanParams(b.parameters),
});

exports.list = asyncHandler(async (req, res) => {
  const q = {};
  if (req.query.active === 'true') q.isActive = true;
  if (req.query.category) q.category = req.query.category;
  if (req.query.search) {
    const rx = new RegExp(escapeRegex(req.query.search), 'i');
    q.$or = [{ name: rx }, { code: rx }, { category: rx }];
  }
  const { value, hit } = await cache.remember(`tests:${JSON.stringify(q)}`, 600, async () => Test.find(q).sort({ category: 1, name: 1 }).lean());
  res.set('X-Cache', hit ? 'HIT' : 'MISS');
  res.json({ data: value });
});

exports.create = asyncHandler(async (req, res) => {
  const body = cleanTest(req.body);
  if (!body.parameters.length) throw ApiError.badRequest('Add at least one parameter to the test');
  const test = await Test.create(body);
  await cache.invalidate.tests();
  audit(req, 'create_test', 'Test', test._id);
  res.status(201).json(test);
});

exports.update = asyncHandler(async (req, res) => {
  const test = await Test.findById(req.params.id);
  if (!test) throw ApiError.notFound('Test not found');
  const body = cleanTest(req.body);
  if (!body.parameters.length) throw ApiError.badRequest('Add at least one parameter to the test');
  Object.assign(test, body);
  await test.save();
  await cache.invalidate.tests();
  audit(req, 'update_test', 'Test', test._id);
  res.json(test);
});

// Orders keep their own copy of test name, price and ranges, so removing a test never breaks old reports
exports.remove = asyncHandler(async (req, res) => {
  const test = await Test.findById(req.params.id);
  if (!test) throw ApiError.notFound('Test not found');
  await test.deleteOne();
  await cache.invalidate.tests();
  audit(req, 'delete_test', 'Test', test._id, { code: test.code, name: test.name });
  res.json({ message: 'Test deleted' });
});
