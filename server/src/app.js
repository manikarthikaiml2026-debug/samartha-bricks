import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import crypto from 'crypto';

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
  const allowedOrigins = process.env.CLIENT_ORIGIN
    ? process.env.CLIENT_ORIGIN.split(',').map((s) => s.trim()).filter(Boolean)
    : null;
  app.use(
    cors({
      origin(origin, callback) {
        // Allow requests with no origin (mobile apps / curl) or Capacitor WebView origins
        if (
          !origin ||
          !allowedOrigins ||
          allowedOrigins.includes(origin) ||
          origin === 'capacitor://localhost' ||
          origin === 'https://localhost' ||
          origin === 'http://localhost'
        ) {
          return callback(null, true);
        }
        return callback(new Error('Not allowed by CORS'));
      },
      credentials: true,
    })
  );
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (req, res) => {
    res.json({ status: 'ok', service: 'smartbrick-erp-api' });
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
