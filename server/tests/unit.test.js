import test from 'node:test';
import assert from 'node:assert/strict';

import {
  addMoney,
  formatIntCanonical,
  formatTonCanonical,
  moneyStr,
  mulMoney,
  parseQuantity,
} from '../src/utils/decimal.js';
import { getWeekRangeIso, resolvePeriodRange } from '../src/utils/dates.js';
import { sha256Canonical } from '../src/utils/idempotency.js';
import { computeCustomerLedgerFromData } from '../src/services/salesService.js';
import { computeSupplierSummaryFromData } from '../src/services/supplierService.js';
import { computeLabourLedgerFromData } from '../src/services/labourService.js';

test('Decimal ROUND_HALF_UP, TON 6-decimal & BAG/VEHICLE integer formatting', () => {
  assert.equal(moneyStr(mulMoney('27.5', '550')), '15125.00');
  assert.equal(moneyStr(mulMoney('1.005', '1')), '1.01');
  assert.equal(addMoney('10.10', '20.25').toFixed(2), '30.35');
  assert.equal(formatTonCanonical('1'), '1.000000');
  assert.equal(formatTonCanonical('27.5'), '27.500000');
  assert.equal(formatIntCanonical('720'), '720');
  assert.throws(() => parseQuantity('10.5', { allowDecimal: false }));
  assert.doesNotThrow(() => parseQuantity('10.123456', { allowDecimal: true, maxDecimals: 6 }));
  assert.throws(() => parseQuantity('10.1234567', { allowDecimal: true, maxDecimals: 6 }));
});

test('Weekly reporting runs Monday through Sunday', () => {
  // 2026-12-18 is a Friday -> Mon 2026-12-14 to Sun 2026-12-20
  const wk = getWeekRangeIso('2026-12-18');
  assert.equal(wk.start, '2026-12-14');
  assert.equal(wk.end, '2026-12-20');

  const mo = resolvePeriodRange({ period: 'monthly', date: '2026-02-15' });
  assert.equal(mo.start, '2026-02-01');
  assert.equal(mo.end, '2026-02-28');
});

test('Canonical SHA-256 idempotency fingerprint is key-order invariant', () => {
  const h1 = sha256Canonical({ b: '2', a: { d: 4, c: 3 } });
  const h2 = sha256Canonical({ a: { c: 3, d: 4 }, b: '2' });
  assert.equal(h1, h2);
  assert.equal(h1.length, 64);
});

test('Customer FIFO allocation, Due By Days, and overpayment credit/advance', () => {
  const customer = {
    _id: 'c1',
    name: 'Ram',
    mobile: '9876543210',
    village: 'V1',
    openingBalance: '1000.00',
    openingDate: '2026-09-01',
  };
  const sales = [
    {
      _id: 's1',
      invoiceNo: 101,
      saleDate: '2026-09-05',
      items: [{ brickType: '6-inch', quantity: 100, rate: '50.00', amount: '5000.00', unitCost: '20.00' }],
      brickTotal: '5000.00',
      transportAmount: '0.00',
      totalBill: '5000.00',
      amountReceived: '0.00',
    },
    {
      _id: 's2',
      invoiceNo: 108,
      saleDate: '2026-09-20',
      items: [{ brickType: '6-inch', quantity: 60, rate: '50.00', amount: '3000.00', unitCost: '20.00' }],
      brickTotal: '3000.00',
      transportAmount: '0.00',
      totalBill: '3000.00',
      amountReceived: '0.00',
    },
  ];
  const payments = [
    { _id: 'p1', paymentDate: '2026-09-25', amount: '4000.00', account: 'Cash' },
  ];

  // Opening 1000 + s1 5000 + s2 3000 = 9000; paid 4000 -> FIFO clears Opening (1000) + 3000 of s1 -> s1 due 2000, s2 due 3000
  const res = computeCustomerLedgerFromData(customer, sales, payments, '2026-09-30');
  assert.equal(res.totalOutstanding, '5000.00');
  assert.equal(res.creditAdvance, '0.00');
  assert.equal(res.unpaidBuckets.length, 2);
  assert.equal(res.unpaidBuckets[0].invoiceNo, 101);
  assert.equal(res.unpaidBuckets[0].remainingDue, '2000.00');
  assert.equal(res.unpaidBuckets[0].dueByDays, 25);
  assert.equal(res.unpaidBuckets[1].invoiceNo, 108);
  assert.equal(res.unpaidBuckets[1].remainingDue, '3000.00');
  assert.equal(res.unpaidBuckets[1].dueByDays, 10);

  // Overpayment: add another 6000 payment -> outstanding 0, creditAdvance 1000
  const resOver = computeCustomerLedgerFromData(
    customer,
    sales,
    [...payments, { _id: 'p2', paymentDate: '2026-09-26', amount: '6000.00', account: 'Bank' }],
    '2026-09-30'
  );
  assert.equal(resOver.totalOutstanding, '0.00');
  assert.equal(resOver.creditAdvance, '1000.00');
});

test('Supplier ledger & Labour ledger calculations', () => {
  const supplier = {
    _id: 'sup1',
    name: 'Jayshree Crusher',
    mobile: '9876543210',
    addressVillage: 'Narsapur',
    openingBalance: '12000.00',
    openingDate: '2026-12-01',
  };
  const purchases = [
    {
      _id: 'pu1',
      purchaseDate: '2026-12-10',
      lines: [{ material: '6mm', unit: 'TON', quantity: '27', rate: '550.00', amount: '14850.00' }],
      totalAmount: '14850.00',
      amountPaid: '0.00',
    },
  ];
  const suppPayments = [
    { _id: 'sp1', paymentDate: '2026-12-12', amount: '10000.00', account: 'Cash' },
  ];
  const supSummary = computeSupplierSummaryFromData(supplier, purchases, suppPayments);
  assert.equal(supSummary.outstanding, '16850.00');
  assert.equal(supSummary.creditAdvance, '0.00');

  const lab = { _id: 'l1', name: 'Ramesh' };
  const labSummary = computeLabourLedgerFromData(lab, [
    { _id: 'lt1', transactionDate: '2026-12-05', type: 'ADVANCE', amount: '7000.00', account: 'Cash' },
    { _id: 'lt2', transactionDate: '2026-12-10', type: 'PAYMENT', amount: '2500.00', account: 'Cash' },
  ]);
  assert.equal(labSummary.outstanding, '4500.00');
});
