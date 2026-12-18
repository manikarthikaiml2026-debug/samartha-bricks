import Decimal from 'decimal.js';
import { Labourer } from '../models/Labourer.js';
import { LabourTransaction } from '../models/LabourTransaction.js';
import { Expense } from '../models/Expense.js';
import { AuditEvent } from '../models/AuditEvent.js';
import { withDbTransaction } from '../config/db.js';
import { moneyStr, parsePositiveMoney, roundMoney } from '../utils/decimal.js';
import { normalizeDateIso } from '../utils/dates.js';
import { validateAccount, validateOptionalText, validateRequiredText } from '../utils/validators.js';

export async function createLabourer(payload) {
  const name = validateRequiredText(payload.name, 'Labourer name', 255);
  const mobile = validateOptionalText(payload.mobile, 'Mobile', 20);
  const notes = validateOptionalText(payload.notes, 'Notes', 500);

  if (mobile && !/^[6-9]\d{9}$/.test(mobile)) {
    throw new Error('Mobile number must be 10 digits and begin with 6, 7, 8, or 9');
  }

  return Labourer.create({ name, mobile, notes });
}

export async function createLabourTransaction(payload, actorId = null) {
  if (!payload.labourerId) {
    throw new Error('Labourer is required');
  }
  const type = payload.type;
  if (type !== 'ADVANCE' && type !== 'PAYMENT') {
    throw new Error('Transaction type must be ADVANCE or PAYMENT');
  }
  const transactionDate = normalizeDateIso(payload.transactionDate, true);
  const amountDec = parsePositiveMoney(payload.amount, 'Amount');
  const amountStr = moneyStr(amountDec);
  const account = validateAccount(payload.account, true);
  const notes = validateOptionalText(payload.notes, 'Notes', 500);

  return withDbTransaction(async (session) => {
    const labourer = await Labourer.findById(payload.labourerId).session(session);
    if (!labourer) {
      const err = new Error('Labourer not found');
      err.statusCode = 404;
      throw err;
    }

    const [txDoc] = await LabourTransaction.create(
      [
        {
          labourerId: labourer._id,
          transactionDate,
          type,
          amount: amountStr,
          account,
          notes,
          linkedExpenseId: null,
        },
      ],
      { session }
    );

    // Locked v12 Rule #2: Labour advance automatically creates Business Expense;
    // Labour payment/settlement must NOT create duplicate expense entries.
    if (type === 'ADVANCE') {
      const desc = notes
        ? `Labour Advance - ${labourer.name} (${notes})`
        : `Labour Advance - ${labourer.name}`;
      const [expDoc] = await Expense.create(
        [
          {
            expenseDate: transactionDate,
            category: 'BUSINESS',
            amount: amountStr,
            account,
            description: desc.slice(0, 500),
            linkedLabourTransactionId: txDoc._id,
          },
        ],
        { session }
      );
      txDoc.linkedExpenseId = expDoc._id;
      await txDoc.save({ session });
    }

    await AuditEvent.create(
      [
        {
          entityType: 'LABOUR_TRANSACTION',
          entityId: txDoc._id,
          action: 'CREATE',
          beforeData: null,
          afterData: txDoc.toObject(),
          actorId,
        },
      ],
      { session }
    );

    return txDoc;
  });
}

export async function deleteLabourTransaction(txId, actorId = null) {
  return withDbTransaction(async (session) => {
    const existing = await LabourTransaction.findOne({ _id: txId, isDeleted: false }).session(session);
    if (!existing) {
      const err = new Error('Labour transaction not found');
      err.statusCode = 404;
      throw err;
    }

    const beforeSnapshot = existing.toObject();
    existing.isDeleted = true;
    existing.deletedAt = new Date();
    await existing.save({ session });

    if (existing.linkedExpenseId) {
      await Expense.updateOne(
        { _id: existing.linkedExpenseId, isDeleted: false },
        { $set: { isDeleted: true, deletedAt: new Date() } },
        { session }
      );
    }

    await AuditEvent.create(
      [
        {
          entityType: 'LABOUR_TRANSACTION',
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

export function computeLabourLedgerFromData(labourer, transactions) {
  const sorted = [...transactions].sort((a, b) => {
    if (a.transactionDate !== b.transactionDate) {
      return a.transactionDate.localeCompare(b.transactionDate);
    }
    return String(a.createdAt || '').localeCompare(String(b.createdAt || ''));
  });

  let totalAdvance = new Decimal(0);
  let totalPayment = new Decimal(0);
  let running = new Decimal(0);

  const history = sorted.map((t) => {
    const amt = roundMoney(t.amount);
    if (t.type === 'ADVANCE') {
      totalAdvance = totalAdvance.plus(amt);
      running = running.plus(amt);
    } else {
      totalPayment = totalPayment.plus(amt);
      running = running.minus(amt);
    }
    return {
      _id: t._id,
      transactionDate: t.transactionDate,
      type: t.type,
      advanceTaken: t.type === 'ADVANCE' ? moneyStr(amt) : '0.00',
      paymentMade: t.type === 'PAYMENT' ? moneyStr(amt) : '0.00',
      account: t.account,
      notes: t.notes,
      linkedExpenseId: t.linkedExpenseId,
      outstandingAfter: running.gt(0) ? moneyStr(running) : '0.00',
      excessCredit: running.lt(0) ? moneyStr(running.abs()) : '0.00',
    };
  });

  const net = totalAdvance.minus(totalPayment).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  return {
    labourer,
    totalAdvance: moneyStr(totalAdvance),
    totalPayment: moneyStr(totalPayment),
    outstanding: net.gt(0) ? moneyStr(net) : '0.00',
    excessCredit: net.lt(0) ? moneyStr(net.abs()) : '0.00',
    history: [...history].reverse(),
  };
}

export async function getLabourLedgerList() {
  const [labourers, transactions] = await Promise.all([
    Labourer.find().sort({ name: 1 }).lean(),
    LabourTransaction.find({ isDeleted: false }).lean(),
  ]);

  const txByLabourer = new Map();
  for (const t of transactions) {
    const k = String(t.labourerId);
    if (!txByLabourer.has(k)) txByLabourer.set(k, []);
    txByLabourer.get(k).push(t);
  }

  let totalLabourOutstanding = new Decimal(0);
  let labourersWithOutstandingCount = 0;

  const list = labourers.map((l) => {
    const summary = computeLabourLedgerFromData(l, txByLabourer.get(String(l._id)) || []);
    const outDec = new Decimal(summary.outstanding);
    if (outDec.gt(0)) {
      totalLabourOutstanding = totalLabourOutstanding.plus(outDec);
      labourersWithOutstandingCount += 1;
    }
    return {
      _id: l._id,
      name: l.name,
      mobile: l.mobile,
      notes: l.notes,
      totalAdvance: summary.totalAdvance,
      totalPayment: summary.totalPayment,
      outstanding: summary.outstanding,
      excessCredit: summary.excessCredit,
    };
  });

  return {
    labourers: list,
    totalLabourOutstanding: moneyStr(totalLabourOutstanding),
    labourersWithOutstandingCount,
  };
}

export async function getLabourerDetail(labourerId) {
  const labourer = await Labourer.findById(labourerId).lean();
  if (!labourer) {
    const err = new Error('Labourer not found');
    err.statusCode = 404;
    throw err;
  }
  const transactions = await LabourTransaction.find({ labourerId, isDeleted: false }).lean();
  return computeLabourLedgerFromData(labourer, transactions);
}
