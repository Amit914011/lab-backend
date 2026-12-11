const Redis = require('ioredis');
const env = require('./env');

let client = null;
let ready = false;
let warned = false;

// Redis is optional: if REDIS_URL is empty or Redis is down, the app keeps working straight from MongoDB.
function getRedis() {
  if (!env.redisUrl) return null;
  if (client) return client;

  client = new Redis(env.redisUrl, {
    maxRetriesPerRequest: 1,
    enableOfflineQueue: false, // never make a request wait for a dead cache
    connectTimeout: 3000,
    retryStrategy: (times) => Math.min(times * 1000, 15000),
  });
  client.on('ready', () => {
    ready = true;
    warned = false;
    console.log('[redis] connected, cache is on');
  });
  client.on('close', () => { ready = false; });
  client.on('error', (e) => {
    ready = false;
    if (!warned) {
      warned = true;
      console.warn(`[redis] not reachable, running without cache (${e.message})`);
    }
  });
  return client;
}

const isReady = () => ready;

async function closeRedis() {
  if (client) await client.quit().catch(() => {});
}

module.exports = { getRedis, isReady, closeRedis };
