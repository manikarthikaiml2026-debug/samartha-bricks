import Decimal from 'decimal.js';
import { Sale } from '../models/Sale.js';
import { CustomerPayment } from '../models/CustomerPayment.js';
import { Purchase } from '../models/Purchase.js';
import { SupplierPayment } from '../models/SupplierPayment.js';
import { Expense } from '../models/Expense.js';
import { LabourTransaction } from '../models/LabourTransaction.js';
import { getOpeningBalanceDoc } from './settingsService.js';
import { moneyStr, roundMoney } from '../utils/decimal.js';
import { resolvePeriodRange } from '../utils/dates.js';

/**
 * Cash Book (Finance Module):
 * - Separated into Cash and Bank accounts + Combined view.
 * - Opening Cash = 0, Opening Bank = 0 (unless explicitly set in Opening Balances).
 * - Never double-counts linked Labour Advance expenses.
 * - Intentionally excluded from Dashboard cards per locked rule.
 */
export async function getCashBook(query = {}) {
  const opening = await getOpeningBalanceDoc();
  const [sales, custPayments, purchases, suppPayments, expenses, labourTxs] = await Promise.all([
    Sale.find({ isDeleted: false, amountReceived: { $ne: '0.00' } })
      .populate('customerId', 'name')
      .lean(),
    CustomerPayment.find({ isDeleted: false }).populate('customerId', 'name').lean(),
    Purchase.find({ isDeleted: false, amountPaid: { $ne: '0.00' } })
      .populate('supplierId', 'name')
      .lean(),
    SupplierPayment.find({ isDeleted: false }).populate('supplierId', 'name').lean(),
    // Exclude auto-linked labour advance expenses to prevent Cash Book double-counting
    Expense.find({ isDeleted: false, linkedLabourTransactionId: null }).lean(),
    LabourTransaction.find({ isDeleted: false }).populate('labourerId', 'name').lean(),
  ]);

  const rawEvents = [];

  for (const s of sales) {
    const amt = roundMoney(s.amountReceived || 0);
    if (amt.gt(0) && s.paymentAccount) {
      rawEvents.push({
        id: `sale-${s._id}`,
        date: s.saleDate,
        createdAt: s.createdAt,
        direction: 'IN',
        sourceType: 'SALE_RECEIPT',
        account: s.paymentAccount,
        amount: amt,
        description: `Sale #${s.invoiceNo} - ${s.customerId?.name || 'Customer'}`,
      });
    }
  }

  for (const cp of custPayments) {
    const amt = roundMoney(cp.amount);
    if (amt.gt(0)) {
      rawEvents.push({
        id: `cp-${cp._id}`,
        date: cp.paymentDate,
        createdAt: cp.createdAt,
        direction: 'IN',
        sourceType: 'CUSTOMER_PAYMENT',
        account: cp.account,
        amount: amt,
        description: `Customer Payment - ${cp.customerId?.name || 'Customer'}`,
      });
    }
  }

  for (const p of purchases) {
    const amt = roundMoney(p.amountPaid || 0);
    if (amt.gt(0) && p.paymentAccount) {
      rawEvents.push({
        id: `purchase-${p._id}`,
        date: p.purchaseDate,
        createdAt: p.createdAt,
        direction: 'OUT',
        sourceType: 'PURCHASE_PAYMENT',
        account: p.paymentAccount,
        amount: amt,
        description: `Material Purchase - ${p.supplierId?.name || 'Supplier'}`,
      });
    }
  }

  for (const sp of suppPayments) {
    const amt = roundMoney(sp.amount);
    if (amt.gt(0)) {
      rawEvents.push({
        id: `sp-${sp._id}`,
        date: sp.paymentDate,
        createdAt: sp.createdAt,
        direction: 'OUT',
        sourceType: 'SUPPLIER_PAYMENT',
        account: sp.account,
        amount: amt,
        description: `Supplier Payment - ${sp.supplierId?.name || 'Supplier'}`,
      });
    }
  }

  for (const ex of expenses) {
    const amt = roundMoney(ex.amount);
    if (amt.gt(0)) {
      rawEvents.push({
        id: `exp-${ex._id}`,
        date: ex.expenseDate,
        createdAt: ex.createdAt,
        direction: 'OUT',
        sourceType: `EXPENSE_${ex.category}`,
        account: ex.account,
        amount: amt,
        description: `${ex.category} Expense: ${ex.description}`,
      });
    }
  }

  for (const lt of labourTxs) {
    const amt = roundMoney(lt.amount);
    if (amt.gt(0)) {
      rawEvents.push({
        id: `lab-${lt._id}`,
        date: lt.transactionDate,
        createdAt: lt.createdAt,
        direction: lt.type === 'ADVANCE' ? 'OUT' : 'IN',
        sourceType: lt.type === 'ADVANCE' ? 'LABOUR_ADVANCE' : 'LABOUR_PAYMENT',
        account: lt.account,
        amount: amt,
        description:
          lt.type === 'ADVANCE'
            ? `Labour Advance - ${lt.labourerId?.name || 'Labour'}`
            : `Labour Settlement Payment - ${lt.labourerId?.name || 'Labour'}`,
      });
    }
  }

  rawEvents.sort((a, b) => {
    if (a.date !== b.date) return a.date.localeCompare(b.date);
    return String(a.createdAt || '').localeCompare(String(b.createdAt || ''));
  });

  let cashBal = roundMoney(opening.cashBalance || 0);
  let bankBal = roundMoney(opening.bankBalance || 0);

  const ledger = rawEvents.map((ev) => {
    const signed = ev.direction === 'IN' ? ev.amount : ev.amount.negated();
    if (ev.account === 'Cash') {
      cashBal = cashBal.plus(signed).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
    } else {
      bankBal = bankBal.plus(signed).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
    }
    return {
      ...ev,
      amount: moneyStr(ev.amount),
      cashAfter: moneyStr(cashBal),
      bankAfter: moneyStr(bankBal),
      combinedAfter: moneyStr(cashBal.plus(bankBal)),
    };
  });

  const hasRange = query.period && query.period !== 'all';
  const range = hasRange ? resolvePeriodRange(query) : null;
  const accountFilter = query.account === 'Cash' || query.account === 'Bank' ? query.account : null;

  const filtered = ledger.filter((row) => {
    if (range && (row.date < range.start || row.date > range.end)) return false;
    if (accountFilter && row.account !== accountFilter) return false;
    return true;
  });

  let periodInflow = new Decimal(0);
  let periodOutflow = new Decimal(0);
  for (const r of filtered) {
    if (r.direction === 'IN') periodInflow = periodInflow.plus(r.amount);
    else periodOutflow = periodOutflow.plus(r.amount);
  }

  return {
    opening: {
      cash: moneyStr(opening.cashBalance || 0),
      bank: moneyStr(opening.bankBalance || 0),
      combined: moneyStr(roundMoney(opening.cashBalance || 0).plus(opening.bankBalance || 0)),
    },
    current: {
      cash: moneyStr(cashBal),
      bank: moneyStr(bankBal),
      combined: moneyStr(cashBal.plus(bankBal)),
    },
    periodSummary: {
      inflow: moneyStr(periodInflow),
      outflow: moneyStr(periodOutflow),
      net: moneyStr(periodInflow.minus(periodOutflow)),
    },
    entries: [...filtered].reverse(),
  };
}
