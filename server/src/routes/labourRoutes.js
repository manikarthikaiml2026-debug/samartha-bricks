import express from 'express';
import { requireAuth } from '../middleware/auth.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import {
  createLabourer,
  createLabourTransaction,
  deleteLabourTransaction,
  getLabourerDetail,
  getLabourLedgerList,
} from '../services/labourService.js';

const router = express.Router();
router.use(requireAuth);

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const data = await getLabourLedgerList();
    res.json(data);
  })
);

router.post(
  '/',
  asyncHandler(async (req, res) => {
    const labourer = await createLabourer(req.body);
    res.status(201).json({ labourer });
  })
);

router.post(
  '/transactions',
  asyncHandler(async (req, res) => {
    const transaction = await createLabourTransaction(req.body, req.user._id);
    res.status(201).json({ transaction });
  })
);

router.delete(
  '/transactions/:txId',
  asyncHandler(async (req, res) => {
    const transaction = await deleteLabourTransaction(req.params.txId, req.user._id);
    res.json({ transaction });
  })
);

router.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const detail = await getLabourerDetail(req.params.id);
    res.json(detail);
  })
);

export default router;
