const { getRedis, isReady } = require('../config/redis');

const PREFIX = 'lab:';

const usable = () => {
  const r = getRedis();
  return r && isReady() ? r : null;
};

async function get(key) {
  const r = usable();
  if (!r) return null;
  try {
    const v = await r.get(PREFIX + key);
    return v ? JSON.parse(v) : null;
  } catch {
    return null;
  }
}

async function set(key, value, ttlSeconds = 60) {
  const r = usable();
  if (!r) return;
  try {
    await r.set(PREFIX + key, JSON.stringify(value), 'EX', ttlSeconds);
  } catch {
    /* cache is best-effort */
  }
}

async function del(...keys) {
  const r = usable();
  if (!r || !keys.length) return;
  try {
    await r.unlink(...keys.map((k) => PREFIX + k));
  } catch {
    /* ignore */
  }
}

// delete every key that starts with prefix (SCAN, never KEYS, so it is safe on a big instance)
async function delPrefix(prefix) {
  const r = usable();
  if (!r) return;
  try {
    const stream = r.scanStream({ match: `${PREFIX}${prefix}*`, count: 200 });
    const keys = [];
    for await (const batch of stream) keys.push(...batch);
    if (keys.length) await r.unlink(...keys);
  } catch {
    /* ignore */
  }
}

// Read-through helper. Returns { value, hit } so controllers can send an X-Cache header.
async function remember(key, ttlSeconds, loader) {
  const cached = await get(key);
  if (cached !== null) return { value: cached, hit: true };
  const value = await loader();
  await set(key, value, ttlSeconds);
  return { value, hit: false };
}

const invalidate = {
  dashboard: () => delPrefix('dash:'),
  tests: () => delPrefix('tests:'),
  user: (id) => del(`user:${id}`),
  verify: (reportNo) => (reportNo ? del(`verify:${reportNo}`) : Promise.resolve()),
};

module.exports = { get, set, del, delPrefix, remember, invalidate };
