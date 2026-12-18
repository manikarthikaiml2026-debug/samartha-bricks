import Decimal from 'decimal.js';
import { Expense } from '../models/Expense.js';
import { AuditEvent } from '../models/AuditEvent.js';
import { withDbTransaction } from '../config/db.js';
import { moneyStr, parsePositiveMoney } from '../utils/decimal.js';
import { normalizeDateIso, resolvePeriodRange } from '../utils/dates.js';
import { validateAccount, validateRequiredText } from '../utils/validators.js';

export const EXPENSE_CATEGORIES = ['BUSINESS', 'TRANSPORT', 'OWNER'];

function validateCategory(cat) {
  if (!EXPENSE_CATEGORIES.includes(cat)) {
    throw new Error('Expense category must be BUSINESS, TRANSPORT, or OWNER');
  }
  return cat;
}

export async function createExpense(payload, actorId = null) {
  const expenseDate = normalizeDateIso(payload.expenseDate, true);
  const category = validateCategory(payload.category);
  const amountDec = parsePositiveMoney(payload.amount, 'Expense amount');
  const account = validateAccount(payload.account, true);
  const description = validateRequiredText(payload.description, 'Description', 500);

  return withDbTransaction(async (session) => {
    const [doc] = await Expense.create(
      [
        {
          expenseDate,
          category,
          amount: moneyStr(amountDec),
          account,
          description,
          linkedLabourTransactionId: null,
        },
      ],
      { session }
    );

    await AuditEvent.create(
      [
        {
          entityType: 'EXPENSE',
          entityId: doc._id,
          action: 'CREATE',
          beforeData: null,
          afterData: doc.toObject(),
          actorId,
        },
      ],
      { session }
    );

    return doc;
  });
}

export async function updateExpense(expenseId, payload, actorId = null) {
  const expenseDate = normalizeDateIso(payload.expenseDate, true);
  const category = validateCategory(payload.category);
  const amountDec = parsePositiveMoney(payload.amount, 'Expense amount');
  const account = validateAccount(payload.account, true);
  const description = validateRequiredText(payload.description, 'Description', 500);

  return withDbTransaction(async (session) => {
    const existing = await Expense.findOne({ _id: expenseId, isDeleted: false }).session(session);
    if (!existing) {
      const err = new Error('Expense not found');
      err.statusCode = 404;
      throw err;
    }
    if (existing.linkedLabourTransactionId) {
      const err = new Error(
        'This expense is linked to a Labour Advance. Edit or delete it from the Labour Ledger.'
      );
      err.statusCode = 400;
      throw err;
    }

    const beforeSnapshot = existing.toObject();
    existing.expenseDate = expenseDate;
    existing.category = category;
    existing.amount = moneyStr(amountDec);
    existing.account = account;
    existing.description = description;
    await existing.save({ session });

    await AuditEvent.create(
      [
        {
          entityType: 'EXPENSE',
          entityId: existing._id,
          action: 'UPDATE',
          beforeData: beforeSnapshot,
          afterData: existing.toObject(),
          actorId,
        },
      ],
      { session }
    );

    return existing;
  });
}

export async function deleteExpense(expenseId, actorId = null) {
  return withDbTransaction(async (session) => {
    const existing = await Expense.findOne({ _id: expenseId, isDeleted: false }).session(session);
    if (!existing) {
      const err = new Error('Expense not found');
      err.statusCode = 404;
      throw err;
    }
    if (existing.linkedLabourTransactionId) {
      const err = new Error(
        'This expense is linked to a Labour Advance. Delete it from the Labour Ledger.'
      );
      err.statusCode = 400;
      throw err;
    }

    const beforeSnapshot = existing.toObject();
    existing.isDeleted = true;
    existing.deletedAt = new Date();
    await existing.save({ session });

    await AuditEvent.create(
      [
        {
          entityType: 'EXPENSE',
          entityId: existing._id,
          action: 'DELETE',
          beforeData: beforeSnapshot,
          afterData: existing.toObject(),
          actorId,
        },
      ],
      { session }
    );

    return existing;
  });
}

export async function listExpenses(query = {}) {
  const filter = { isDeleted: false };
  if (query.period && query.period !== 'all') {
    const { start, end } = resolvePeriodRange(query);
    filter.expenseDate = { $gte: start, $lte: end };
  }
  if (EXPENSE_CATEGORIES.includes(query.category)) {
    filter.category = query.category;
  }

  const expenses = await Expense.find(filter).sort({ expenseDate: -1, createdAt: -1 }).lean();

  let businessTotal = new Decimal(0);
  let transportTotal = new Decimal(0);
  let ownerTotal = new Decimal(0);

  for (const e of expenses) {
    if (e.category === 'BUSINESS') businessTotal = businessTotal.plus(e.amount);
    if (e.category === 'TRANSPORT') transportTotal = transportTotal.plus(e.amount);
    if (e.category === 'OWNER') ownerTotal = ownerTotal.plus(e.amount);
  }

  return {
    expenses,
    summary: {
      businessTotal: moneyStr(businessTotal),
      transportTotal: moneyStr(transportTotal),
      ownerTotal: moneyStr(ownerTotal),
      grandTotal: moneyStr(businessTotal.plus(transportTotal).plus(ownerTotal)),
    },
  };
}
