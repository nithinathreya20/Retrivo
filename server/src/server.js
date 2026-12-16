import { loadEnv } from './config/env.js';
import { connectDB, disconnectDB, ensureIndexes } from './db/connect.js';
import { createApp } from './app.js';

async function main() {
  let config;
  try {
    config = loadEnv();
  } catch (err) {
    console.error(err.message);
    console.error('Copy server/.env.example to server/.env and fill it in.');
    process.exit(1);
  }

  await connectDB(config.MONGODB_URI);
  await ensureIndexes();
  console.log('Connected to MongoDB');

  const app = createApp(config);
  const server = app.listen(config.PORT, () => {
    console.log(`Retrivo API listening on http://localhost:${config.PORT}`);
  });

  // AR-10: stop accepting connections and let requests in progress finish
  // before closing the database. A second signal while that runs is ignored.
  let shuttingDown = false;
  const shutdown = async (signal) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`${signal} received, shutting down`);
    try {
      await new Promise((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
        server.closeIdleConnections();
      });
      await disconnectDB();
      process.exit(0);
    } catch (err) {
      console.error('Shutdown failed:', err.message);
      process.exit(1);
    }
  };
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

main().catch((err) => {
  console.error('Failed to start server:', err.message);
  process.exit(1);
});
