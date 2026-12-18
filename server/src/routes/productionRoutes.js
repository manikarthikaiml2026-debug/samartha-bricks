import express from 'express';
import { requireAuth } from '../middleware/auth.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import {
  createProduction,
  deleteProduction,
  listProductionHistory,
  updateProduction,
} from '../services/productionService.js';

const router = express.Router();
router.use(requireAuth);

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const data = await listProductionHistory(req.query);
    res.json(data);
  })
);

router.post(
  '/',
  asyncHandler(async (req, res) => {
    const doc = await createProduction(req.body, req.user._id);
    res.status(201).json({ production: doc });
  })
);

router.put(
  '/:id',
  asyncHandler(async (req, res) => {
    const doc = await updateProduction(req.params.id, req.body, req.user._id);
    res.json({ production: doc });
  })
);

router.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    const doc = await deleteProduction(req.params.id, req.user._id);
    res.json({ production: doc });
  })
);

export default router;
