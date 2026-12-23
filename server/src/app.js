import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import crypto from 'crypto';
import mongoose from 'mongoose';

import { connectDB } from './config/db.js';
import { ensureAdminAndDefaults } from './services/settingsService.js';
import authRoutes from './routes/authRoutes.js';
import settingsRoutes from './routes/settingsRoutes.js';
import productionRoutes from './routes/productionRoutes.js';
import purchaseRoutes from './routes/purchaseRoutes.js';
import supplierRoutes from './routes/supplierRoutes.js';
import salesRoutes from './routes/salesRoutes.js';
import customerRoutes from './routes/customerRoutes.js';
import expenseRoutes from './routes/expenseRoutes.js';
import labourRoutes from './routes/labourRoutes.js';
import reportRoutes from './routes/reportRoutes.js';
import { requireAuth } from './middleware/auth.js';

export function createApp() {
  const app = express();

  app.use(helmet());
  const rawOrigin = process.env.CLIENT_ORIGIN ? process.env.CLIENT_ORIGIN.trim() : '';
  const allowAllOrigins = !rawOrigin || rawOrigin === '*';
  const allowedOrigins = allowAllOrigins
    ? null
    : rawOrigin
        .split(',')
        .map((s) => s.trim().replace(/\/+$/, ''))
        .filter(Boolean);

  app.use(
    cors({
      origin(origin, callback) {
        const normalized = origin ? origin.replace(/\/+$/, '') : '';
        // Allow requests with no origin (mobile apps / curl), wildcard, configured frontends, or Capacitor origins
        if (
          !origin ||
          allowAllOrigins ||
          allowedOrigins.includes(normalized) ||
          normalized === 'capacitor://localhost' ||
          normalized === 'https://localhost' ||
          normalized === 'http://localhost'
        ) {
          return callback(null, true);
        }
        return callback(new Error('Not allowed by CORS'));
      },
      credentials: true,
    })
  );
  app.use(express.json({ limit: '1mb' }));

  let dbInitPromise = null;
  async function ensureDbReady() {
    if (mongoose.connection.readyState === 1) return;
    if (!dbInitPromise) {
      dbInitPromise = (async () => {
        if (!process.env.MONGODB_URI) {
          throw new Error('MONGODB_URI environment variable is not configured');
        }
        await connectDB(process.env.MONGODB_URI);
        await ensureAdminAndDefaults();
      })().catch((err) => {
        dbInitPromise = null;
        throw err;
      });
    }
    return dbInitPromise;
  }

  app.get('/', async (req, res) => {
    try {
      await ensureDbReady();
      res.json({ status: 'ok', service: 'Samartha Bricks ERP API', db: 'connected' });
    } catch (err) {
      res.status(500).json({ status: 'error', service: 'Samartha Bricks ERP API', error: err.message });
    }
  });

  app.get('/api/health', async (req, res) => {
    try {
      await ensureDbReady();
      res.json({ status: 'ok', service: 'samartha-bricks-erp-api', db: 'connected' });
    } catch (err) {
      res.status(500).json({ status: 'error', service: 'samartha-bricks-erp-api', error: err.message });
    }
  });

  app.use('/api', async (req, res, next) => {
    try {
      await ensureDbReady();
      next();
    } catch (err) {
      res.status(500).json({ error: err?.message || 'Database connection failed' });
    }
  });

  app.get('/api/request-key', requireAuth, (req, res) => {
    res.json({ createRequestKey: crypto.randomBytes(32).toString('hex') });
  });

  app.use('/api/auth', authRoutes);
  app.use('/api/settings', settingsRoutes);
  app.use('/api/production', productionRoutes);
  app.use('/api/purchases', purchaseRoutes);
  app.use('/api/suppliers', supplierRoutes);
  app.use('/api/sales', salesRoutes);
  app.use('/api/customers', customerRoutes);
  app.use('/api/expenses', expenseRoutes);
  app.use('/api/labour', labourRoutes);
  app.use('/api/reports', reportRoutes);

  app.use((req, res) => {
    res.status(404).json({ error: `Route ${req.method} ${req.originalUrl} not found` });
  });

  // Centralized error handler
  app.use((err, req, res, _next) => {
    if (err?.name === 'ValidationError' || err?.name === 'CastError') {
      return res.status(400).json({ error: err.message });
    }
    if (err?.code === 11000) {
      return res.status(409).json({ error: 'Duplicate record conflict' });
    }
    const status = err?.statusCode || (err?.message ? 400 : 500);
    res.status(status).json({ error: err?.message || 'Internal server error' });
  });

  return app;
}

const app = createApp();
export default app;
