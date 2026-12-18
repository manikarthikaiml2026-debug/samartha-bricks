import express from 'express';
import { requireAuth } from '../middleware/auth.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import {
  createSupplier,
  createSupplierPayment,
  deleteSupplierPayment,
  getSupplierDetail,
  getSupplierLedgerSummaryList,
} from '../services/supplierService.js';

const router = express.Router();
router.use(requireAuth);

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const data = await getSupplierLedgerSummaryList();
    res.json(data);
  })
);

router.post(
  '/',
  asyncHandler(async (req, res) => {
    const supplier = await createSupplier(req.body);
    res.status(201).json({ supplier });
  })
);

router.post(
  '/payments',
  asyncHandler(async (req, res) => {
    const result = await createSupplierPayment(req.body, req.user._id);
    res.status(result.idempotentReplay ? 200 : 201).json(result);
  })
);

router.delete(
  '/payments/:paymentId',
  asyncHandler(async (req, res) => {
    const payment = await deleteSupplierPayment(req.params.paymentId, req.user._id);
    res.json({ payment });
  })
);

router.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const detail = await getSupplierDetail(req.params.id);
    res.json(detail);
  })
);

export default router;
