import express from 'express';
import { requireAuth } from '../middleware/auth.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { Purchase } from '../models/Purchase.js';
import { resolvePeriodRange } from '../utils/dates.js';
import {
  createPurchase,
  deletePurchase,
  updatePurchase,
} from '../services/supplierService.js';

const router = express.Router();
router.use(requireAuth);

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const filter = { isDeleted: false };
    if (req.query.period && req.query.period !== 'all') {
      const { start, end } = resolvePeriodRange(req.query);
      filter.purchaseDate = { $gte: start, $lte: end };
    }
    if (req.query.supplierId) {
      filter.supplierId = req.query.supplierId;
    }
    const purchases = await Purchase.find(filter)
      .populate('supplierId', 'name mobile addressVillage')
      .sort({ purchaseDate: -1, createdAt: -1 })
      .lean();
    res.json({ purchases });
  })
);

router.post(
  '/',
  asyncHandler(async (req, res) => {
    const result = await createPurchase(req.body, req.user._id);
    res.status(result.idempotentReplay ? 200 : 201).json(result);
  })
);

router.put(
  '/:id',
  asyncHandler(async (req, res) => {
    const purchase = await updatePurchase(req.params.id, req.body, req.user._id);
    res.json({ purchase });
  })
);

router.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    const purchase = await deletePurchase(req.params.id, req.user._id);
    res.json({ purchase });
  })
);

export default router;
