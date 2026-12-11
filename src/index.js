const http = require('http');
const env = require('./config/env');
const connectDB = require('./config/db');
const app = require('./app');
const { initSocket } = require('./sockets');
const { getRedis, closeRedis } = require('./config/redis');

async function start() {
  await connectDB();
  getRedis(); // starts the optional cache connection
  const server = http.createServer(app);
  initSocket(server);
  server.listen(env.port, () => console.log(`[server] running on http://localhost:${env.port}  (API: /api)`));

  const shutdown = () => server.close(async () => { await closeRedis(); process.exit(0); });
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

start().catch((err) => {
  console.error('[server] failed to start:', err.message);
  process.exit(1);
});
