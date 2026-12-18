import express from 'express';
import { requireAuth } from '../middleware/auth.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { createSale, deleteSale, listSales, updateSale } from '../services/salesService.js';

const router = express.Router();
router.use(requireAuth);

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const data = await listSales(req.query);
    res.json(data);
  })
);

router.post(
  '/',
  asyncHandler(async (req, res) => {
    const result = await createSale(req.body, req.user._id);
    res.status(result.idempotentReplay ? 200 : 201).json(result);
  })
);

router.put(
  '/:id',
  asyncHandler(async (req, res) => {
    const sale = await updateSale(req.params.id, req.body, req.user._id);
    res.json({ sale });
  })
);

router.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    const sale = await deleteSale(req.params.id, req.user._id);
    res.json({ sale });
  })
);

export default router;
