import express from 'express';
import { requireAuth } from '../middleware/auth.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { getStockSummary } from '../services/stockService.js';
import { getCashBook } from '../services/cashBookService.js';
import {
  getDailyDetails,
  getDashboardData,
  getProfitAndLossReport,
} from '../services/reportService.js';

const router = express.Router();
router.use(requireAuth);

router.get(
  '/stock',
  asyncHandler(async (req, res) => {
    const stock = await getStockSummary();
    res.json(stock);
  })
);

router.get(
  '/cashbook',
  asyncHandler(async (req, res) => {
    const data = await getCashBook(req.query);
    res.json(data);
  })
);

router.get(
  '/dashboard',
  asyncHandler(async (req, res) => {
    const data = await getDashboardData({
      perfPeriod: req.query.perfPeriod || 'today',
      perfStartDate: req.query.perfStartDate,
      perfEndDate: req.query.perfEndDate,
      trendRange: req.query.trendRange || '7d',
    });
    res.json(data);
  })
);

router.get(
  '/daily',
  asyncHandler(async (req, res) => {
    const data = await getDailyDetails(req.query.date);
    res.json(data);
  })
);

router.get(
  '/pnl',
  asyncHandler(async (req, res) => {
    const data = await getProfitAndLossReport(req.query);
    res.json(data);
  })
);

export default router;
