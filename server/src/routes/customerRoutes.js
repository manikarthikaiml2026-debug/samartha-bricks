import express from 'express';
import { requireAuth } from '../middleware/auth.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import {
  createCustomer,
  createCustomerPayment,
  deleteCustomerPayment,
  getCustomerDetail,
  getCustomerOutstandingList,
  searchCustomers,
} from '../services/salesService.js';

const router = express.Router();
router.use(requireAuth);

router.get(
  '/',
  asyncHandler(async (req, res) => {
    if (req.query.q !== undefined) {
      const customers = await searchCustomers(req.query.q);
      return res.json({ customers });
    }
    const includeZero = req.query.includeZero === 'true';
    const data = await getCustomerOutstandingList(includeZero);
    res.json(data);
  })
);

router.post(
  '/',
  asyncHandler(async (req, res) => {
    const customer = await createCustomer(req.body);
    res.status(201).json({ customer });
  })
);

router.post(
  '/payments',
  asyncHandler(async (req, res) => {
    const payment = await createCustomerPayment(req.body, req.user._id);
    res.status(201).json({ payment });
  })
);

router.delete(
  '/payments/:paymentId',
  asyncHandler(async (req, res) => {
    const payment = await deleteCustomerPayment(req.params.paymentId, req.user._id);
    res.json({ payment });
  })
);

router.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const detail = await getCustomerDetail(req.params.id);
    res.json(detail);
  })
);

export default router;
