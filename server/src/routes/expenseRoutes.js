import express from 'express';
import { requireAuth } from '../middleware/auth.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import {
  createExpense,
  deleteExpense,
  listExpenses,
  updateExpense,
} from '../services/expenseService.js';

const router = express.Router();
router.use(requireAuth);

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const data = await listExpenses(req.query);
    res.json(data);
  })
);

router.post(
  '/',
  asyncHandler(async (req, res) => {
    const expense = await createExpense(req.body, req.user._id);
    res.status(201).json({ expense });
  })
);

router.put(
  '/:id',
  asyncHandler(async (req, res) => {
    const expense = await updateExpense(req.params.id, req.body, req.user._id);
    res.json({ expense });
  })
);

router.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    const expense = await deleteExpense(req.params.id, req.user._id);
    res.json({ expense });
  })
);

export default router;
