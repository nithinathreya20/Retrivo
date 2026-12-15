import { loadEnv } from './config/env.js';
import { connectDB, disconnectDB } from './db/connect.js';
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
  console.log('Connected to MongoDB');

  const app = createApp(config);
  const server = app.listen(config.PORT, () => {
    console.log(`Retrivo API listening on http://localhost:${config.PORT}`);
  });

  const shutdown = async (signal) => {
    console.log(`${signal} received, shutting down`);
    server.close();
    await disconnectDB();
    process.exit(0);
  };
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

main().catch((err) => {
  console.error('Failed to start server:', err.message);
  process.exit(1);
});
