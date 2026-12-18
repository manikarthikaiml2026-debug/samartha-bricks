import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { connectDB, supportsTransactions } from './config/db.js';
import { ensureAdminAndDefaults } from './services/settingsService.js';
import { createApp } from './app.js';

const PORT = Number(process.env.PORT || 5000);
const LOCAL_MONGO_PORT = Number(process.env.LOCAL_MONGO_PORT || 27018);
const dbPath = path.resolve('.local-mongo-data');
fs.mkdirSync(dbPath, { recursive: true });

async function startLocal() {
  console.log(
    `Starting local MongoDB 7.0.14 (x64) on port ${LOCAL_MONGO_PORT} with persistent data folder:`,
    dbPath
  );
  const replSet = await MongoMemoryReplSet.create({
    replSet: { count: 1, storageEngine: 'wiredTiger' },
    instanceOpts: [{ port: LOCAL_MONGO_PORT, dbPath, storageEngine: 'wiredTiger' }],
    binary: { arch: 'x64', version: '7.0.14' },
  });

  const uri = replSet.getUri();
  await connectDB(uri);
  await ensureAdminAndDefaults();

  const app = createApp();
  const server = app.listen(PORT, () => {
    console.log(`SmartBrick ERP API listening on http://localhost:${PORT}`);
    console.log(
      `Local MongoDB connected (ACID transactions: ${supportsTransactions() ? 'enabled' : 'disabled'})`
    );
  });

  const shutdown = async () => {
    server.close();
    await replSet.stop();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

startLocal().catch((err) => {
  console.error('Failed to start local SmartBrick ERP server:', err);
  process.exit(1);
});
