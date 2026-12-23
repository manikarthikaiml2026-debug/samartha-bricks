import 'dotenv/config';
import { connectDB } from '../src/config/db.js';
import { ensureAdminAndDefaults } from '../src/services/settingsService.js';
import { createApp } from '../src/app.js';

const app = createApp();
let readyPromise = null;

async function ensureReady() {
  if (!readyPromise) {
    readyPromise = (async () => {
      if (!process.env.MONGODB_URI) {
        throw new Error('MONGODB_URI environment variable is not configured');
      }
      await connectDB(process.env.MONGODB_URI);
      await ensureAdminAndDefaults();
    })().catch((err) => {
      readyPromise = null;
      throw err;
    });
  }
  return readyPromise;
}

export default async function handler(req, res) {
  try {
    await ensureReady();
    return app(req, res);
  } catch (err) {
    console.error('Vercel handler startup error:', err);
    return res.status(500).json({
      error: err?.message || 'Backend initialization failed',
    });
  }
}
