import 'dotenv/config';
import { connectDB, supportsTransactions } from './config/db.js';
import { ensureAdminAndDefaults } from './services/settingsService.js';
import { createApp } from './app.js';

const PORT = Number(process.env.PORT || 5000);
const MONGODB_URI = process.env.MONGODB_URI;

async function start() {
  if (!MONGODB_URI) {
    console.error('Missing MONGODB_URI in server/.env');
    process.exit(1);
  }
  await connectDB(MONGODB_URI);
  await ensureAdminAndDefaults();

  const app = createApp();
  app.listen(PORT, () => {
    console.log(`SmartBrick ERP API listening on http://localhost:${PORT}`);
    console.log(
      `MongoDB connected (ACID multi-doc transactions: ${supportsTransactions() ? 'enabled' : 'standalone mode'})`
    );
  });
}

start().catch((err) => {
  console.error('Failed to start SmartBrick ERP server:', err);
  process.exit(1);
});
