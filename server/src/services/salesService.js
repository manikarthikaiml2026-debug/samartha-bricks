import Decimal from 'decimal.js';
import { Customer } from '../models/Customer.js';
import { Sale } from '../models/Sale.js';
import { CustomerPayment } from '../models/CustomerPayment.js';
import { AuditEvent } from '../models/AuditEvent.js';
import { getNextSequence } from '../models/Counter.js';
import { withDbTransaction } from '../config/db.js';
import {
  addMoney,
  moneyStr,
  mulMoney,
  parseNonNegativeMoney,
  parsePositiveMoney,
  parseQuantity,
  roundMoney,
  subMoney,
} from '../utils/decimal.js';
import { diffDaysIso, getTodayIso, normalizeDateIso, resolvePeriodRange } from '../utils/dates.js';
import { sha256Canonical } from '../utils/idempotency.js';
import {
  validateAccount,
  validateBrickType,
  validateCreateRequestKey,
  validateMobile,
  validateOptionalText,
  validateRequiredText,
} from '../utils/validators.js';
import { getSettingsDoc } from './settingsService.js';
import { getStockSummary } from './stockService.js';

export function validateAndComputeSaleItems(rawItems, settings, existingItems = []) {
  if (!Array.isArray(rawItems) || rawItems.length === 0) {
    throw new Error('At least one brick item row is required');
  }

  const items = rawItems.map((row, idx) => {
    const brickType = validateBrickType(row?.brickType);
    const qty = Number(parseQuantity(row.quantity, { allowDecimal: false }).toFixed(0));
    const rateDec = parsePositiveMoney(row.rate, `Row ${idx + 1} rate`);
    const amountDec =
      row.amount !== undefined && row.amount !== null && row.amount !== ''
        ? parsePositiveMoney(row.amount, `Row ${idx + 1} amount`)
        : mulMoney(qty, rateDec);

    // Snapshot configurable cost per brick for COGS (preserve existing row unitCost on edit if same brickType)
    const defaultCost =
      brickType === '4-inch' ? settings.costPerBrick4Inch : settings.costPerBrick6Inch;
    const matchedExisting = existingItems[idx];
    const unitCost =
      row.preserveUnitCost && matchedExisting && matchedExisting.brickType === brickType
        ? matchedExisting.unitCost
        : moneyStr(defaultCost || 0);

    return {
      brickType,
      quantity: qty,
      rate: moneyStr(rateDec),
      amount: moneyStr(amountDec),
      unitCost,
    };
  });

  const brickTotalDec = addMoney(...items.map((i) => i.amount));
  return {
    items,
    brickTotal: moneyStr(brickTotalDec),
  };
}

function summarizeRequestedBricks(items) {
  let qty4 = 0;
  let qty6 = 0;
  for (const item of items) {
    if (item.brickType === '4-inch') qty4 += item.quantity;
    if (item.brickType === '6-inch') qty6 += item.quantity;
  }
  return { qty4, qty6 };
}

async function verifySaleIdempotency(existingSale, fingerprint) {
  const createEvent = await AuditEvent.findOne({
    entityType: 'SALE',
    entityId: existingSale._id,
    action: 'CREATE',
  }).lean();
  const meta = createEvent?.afterData;
  if (
    !meta ||
    meta.create_request_payload_schema_version !== 1 ||
    typeof meta.create_request_payload_sha256 !== 'string'
  ) {
    const err = new Error('Missing or unreadable original sale create fingerprint');
    err.statusCode = 409;
    throw err;
  }
  if (meta.create_request_payload_sha256 !== fingerprint) {
    const err = new Error('Submission key conflict: sale key already used with different payload');
    err.statusCode = 409;
    throw err;
  }
  return existingSale;
}

export async function createCustomer(payload) {
  const name = validateRequiredText(payload.name, 'Customer name', 255);
  const mobile = validateMobile(payload.mobile, 'Customer mobile', false);
  const village = validateRequiredText(payload.village, 'Village', 255);
  const openingDec = parseNonNegativeMoney(payload.openingBalance ?? 0, 'Opening balance');
  const openingDate = openingDec.gt(0) ? normalizeDateIso(payload.openingDate, true) : null;

  if (mobile) {
    const existing = await Customer.findOne({ mobile }).lean();
    if (existing) {
      const err = new Error('A customer with this mobile number already exists');
      err.statusCode = 409;
      throw err;
    }
  }

  return Customer.create({
    name,
    mobile,
    village,
    openingBalance: moneyStr(openingDec),
    openingDate,
  });
}

export async function searchCustomers(queryStr = '') {
  const q = String(queryStr || '').trim();
  if (!q) {
    return Customer.find().sort({ name: 1 }).limit(50).lean();
  }
  // Locked rule: Existing customer search is by Customer Name OR Mobile Number only (not village)
  const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const regex = new RegExp(escaped, 'i');
  return Customer.find({
    $or: [{ name: regex }, { mobile: regex }],
  })
    .sort({ name: 1 })
    .limit(30)
    .lean();
}

function resolveSaleTotals({ computedBrickTotal, transportStr, payload }) {
  const hasCustomBrickTotal =
    payload.brickTotal !== undefined && payload.brickTotal !== null && payload.brickTotal !== '';
  const hasCustomTotalBill =
    payload.totalBill !== undefined && payload.totalBill !== null && payload.totalBill !== '';

  if (hasCustomBrickTotal && hasCustomTotalBill) {
    return {
      hasOverride: true,
      brickTotal: moneyStr(parseNonNegativeMoney(payload.brickTotal, 'Brick total')),
      totalBill: moneyStr(parseNonNegativeMoney(payload.totalBill, 'Total bill')),
    };
  }
  if (hasCustomTotalBill) {
    const totalBillDec = parseNonNegativeMoney(payload.totalBill, 'Total bill');
    const brickTotalDec = subMoney(totalBillDec, transportStr);
    if (brickTotalDec.lt(0)) {
      const err = new Error('Total bill cannot be less than transport amount');
      err.statusCode = 400;
      throw err;
    }
    return {
      hasOverride: true,
      brickTotal: moneyStr(brickTotalDec),
      totalBill: moneyStr(totalBillDec),
    };
  }
  if (hasCustomBrickTotal) {
    const brickTotal = moneyStr(parseNonNegativeMoney(payload.brickTotal, 'Brick total'));
    return {
      hasOverride: true,
      brickTotal,
      totalBill: moneyStr(addMoney(brickTotal, transportStr)),
    };
  }
  return {
    hasOverride: false,
    brickTotal: computedBrickTotal,
    totalBill: moneyStr(addMoney(computedBrickTotal, transportStr)),
  };
}

export async function createSale(payload, actorId = null) {
  const createRequestKey = validateCreateRequestKey(
    payload.createRequestKey ?? payload.create_request_key
  );
  const saleDate = normalizeDateIso(payload.saleDate, true);
  const transportDec = parseNonNegativeMoney(payload.transportAmount ?? 0, 'Transport amount');
  const transportStr = moneyStr(transportDec);
  const amountReceivedDec = parseNonNegativeMoney(payload.amountReceived ?? 0, 'Amount received');
  const amountReceivedStr = moneyStr(amountReceivedDec);
  const paymentAccount = amountReceivedDec.gt(0)
    ? validateAccount(payload.paymentAccount, true)
    : null;
  const notes = validateOptionalText(payload.notes, 'Notes', 500);

  const customerMode = payload.customerMode === 'new' ? 'new' : 'existing';
  let customerCanonical;
  let newCustomerInput = null;
  let existingCustomerId = null;

  if (customerMode === 'new') {
    const nc = payload.newCustomer || {};
    const name = validateRequiredText(nc.name, 'Customer name', 255);
    const mobile = validateMobile(nc.mobile, 'Customer mobile', false);
    const village = validateRequiredText(nc.village, 'Village', 255);
    newCustomerInput = { name, mobile, village };
    customerCanonical = { mode: 'new', name, mobile, village };
  } else {
    if (!payload.customerId) {
      throw new Error('Existing customer selection is required');
    }
    existingCustomerId = String(payload.customerId).trim();
    customerCanonical = { mode: 'existing', customer_id: existingCustomerId };
  }

  // Validate items before transaction (read settings once, then re-read inside tx for authoritative cost)
  const preSettings = await getSettingsDoc(null);
  const { items: preItems, brickTotal: preComputedBrickTotal } = validateAndComputeSaleItems(
    payload.items,
    preSettings
  );
  const preTotals = resolveSaleTotals({
    computedBrickTotal: preComputedBrickTotal,
    transportStr,
    payload,
  });

  const canonical = {
    schema_version: 1,
    customer: customerCanonical,
    sale_date: saleDate,
    items: preItems.map((i) => ({
      brick_type: i.brickType,
      quantity: String(i.quantity),
      rate: i.rate,
      amount: i.amount,
    })),
    transport_amount: transportStr,
    ...(preTotals.hasOverride
      ? { brick_total: preTotals.brickTotal, total_bill: preTotals.totalBill }
      : {}),
    amount_received: amountReceivedStr,
    payment_account: paymentAccount,
  };
  const fingerprint = sha256Canonical(canonical);

  const existingSale = await Sale.findOne({ createRequestKey }).lean();
  if (existingSale) {
    const replayed = await verifySaleIdempotency(existingSale, fingerprint);
    return { sale: replayed, idempotentReplay: true };
  }

  try {
    const created = await withDbTransaction(async (session) => {
      const settings = await getSettingsDoc(session);
      const { items, brickTotal: computedBrickTotal } = validateAndComputeSaleItems(
        payload.items,
        settings
      );
      const { brickTotal, totalBill } = resolveSaleTotals({
        computedBrickTotal,
        transportStr,
        payload,
      });

      const { qty4, qty6 } = summarizeRequestedBricks(items);
      const stock = await getStockSummary(session);
      if (qty4 > stock.bricks.fourInch) {
        const err = new Error(
          `Insufficient 4-inch brick stock: ${stock.bricks.fourInch} available, ${qty4} requested`
        );
        err.statusCode = 400;
        throw err;
      }
      if (qty6 > stock.bricks.sixInch) {
        const err = new Error(
          `Insufficient 6-inch brick stock: ${stock.bricks.sixInch} available, ${qty6} requested`
        );
        err.statusCode = 400;
        throw err;
      }

      let customerDoc;
      if (customerMode === 'new') {
        if (newCustomerInput.mobile) {
          const dup = await Customer.findOne({ mobile: newCustomerInput.mobile }).session(session);
          if (dup) {
            const err = new Error('A customer with this mobile number already exists');
            err.statusCode = 409;
            throw err;
          }
        }
        const [c] = await Customer.create(
          [
            {
              name: newCustomerInput.name,
              mobile: newCustomerInput.mobile,
              village: newCustomerInput.village,
              openingBalance: '0.00',
              openingDate: null,
            },
          ],
          { session }
        );
        customerDoc = c;
      } else {
        customerDoc = await Customer.findById(existingCustomerId).session(session);
        if (!customerDoc) {
          const err = new Error('Selected customer not found');
          err.statusCode = 404;
          throw err;
        }
      }

      const invoiceNo = await getNextSequence('sale_invoice_id', session);

      const [saleDoc] = await Sale.create(
        [
          {
            invoiceNo,
            saleDate,
            customerId: customerDoc._id,
            items,
            brickTotal,
            transportAmount: transportStr,
            totalBill,
            amountReceived: amountReceivedStr,
            paymentAccount,
            createRequestKey,
            notes,
          },
        ],
        { session }
      );

      await AuditEvent.create(
        [
          {
            entityType: 'SALE',
            entityId: saleDoc._id,
            action: 'CREATE',
            createRequestKey,
            beforeData: null,
            afterData: {
              create_request_payload_schema_version: 1,
              create_request_payload_sha256: fingerprint,
              sale: saleDoc.toObject(),
            },
            actorId,
          },
        ],
        { session }
      );

      return saleDoc;
    });

    return { sale: created, idempotentReplay: false };
  } catch (err) {
    if (err?.code === 11000) {
      const racedSale = await Sale.findOne({ createRequestKey }).lean();
      if (racedSale) {
        const replayed = await verifySaleIdempotency(racedSale, fingerprint);
        return { sale: replayed, idempotentReplay: true };
      }
      const dupErr = new Error('A customer with this mobile number already exists');
      dupErr.statusCode = 409;
      throw dupErr;
    }
    throw err;
  }
}

export async function updateSale(saleId, payload, actorId = null) {
  const saleDate = normalizeDateIso(payload.saleDate, true);
  const transportDec = parseNonNegativeMoney(payload.transportAmount ?? 0, 'Transport amount');
  const transportStr = moneyStr(transportDec);
  const amountReceivedDec = parseNonNegativeMoney(payload.amountReceived ?? 0, 'Amount received');
  const amountReceivedStr = moneyStr(amountReceivedDec);
  const paymentAccount = amountReceivedDec.gt(0)
    ? validateAccount(payload.paymentAccount, true)
    : null;
  const notes = validateOptionalText(payload.notes, 'Notes', 500);

  return withDbTransaction(async (session) => {
    const existing = await Sale.findOne({ _id: saleId, isDeleted: false }).session(session);
    if (!existing) {
      const err = new Error('Sale not found');
      err.statusCode = 404;
      throw err;
    }

    let targetCustomerId = existing.customerId;
    if (payload.customerId) {
      const c = await Customer.findById(payload.customerId).session(session);
      if (!c) {
        const err = new Error('Customer not found');
        err.statusCode = 404;
        throw err;
      }
      targetCustomerId = c._id;
    }

    const settings = await getSettingsDoc(session);
    const itemsInput = (payload.items || []).map((row) => ({ ...row, preserveUnitCost: true }));
    const { items, brickTotal: computedBrickTotal } = validateAndComputeSaleItems(
      itemsInput,
      settings,
      existing.items
    );
    const { brickTotal, totalBill } = resolveSaleTotals({
      computedBrickTotal,
      transportStr,
      payload,
    });

    // Reverse old stock deduction first, then validate new requested stock
    const oldReq = summarizeRequestedBricks(existing.items);
    const newReq = summarizeRequestedBricks(items);
    const stock = await getStockSummary(session);
    const avail4AfterReverse = stock.bricks.fourInch + oldReq.qty4;
    const avail6AfterReverse = stock.bricks.sixInch + oldReq.qty6;

    if (newReq.qty4 > avail4AfterReverse) {
      const err = new Error(
        `Insufficient 4-inch brick stock: ${avail4AfterReverse} available, ${newReq.qty4} requested`
      );
      err.statusCode = 400;
      throw err;
    }
    if (newReq.qty6 > avail6AfterReverse) {
      const err = new Error(
        `Insufficient 6-inch brick stock: ${avail6AfterReverse} available, ${newReq.qty6} requested`
      );
      err.statusCode = 400;
      throw err;
    }

    const beforeSnapshot = existing.toObject();
    existing.saleDate = saleDate;
    existing.customerId = targetCustomerId;
    existing.items = items;
    existing.brickTotal = brickTotal;
    existing.transportAmount = transportStr;
    existing.totalBill = totalBill;
    existing.amountReceived = amountReceivedStr;
    existing.paymentAccount = paymentAccount;
    existing.notes = notes;
    await existing.save({ session });

    await AuditEvent.create(
      [
        {
          entityType: 'SALE',
          entityId: existing._id,
          action: 'UPDATE',
          createRequestKey: existing.createRequestKey,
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

export async function deleteSale(saleId, actorId = null) {
  return withDbTransaction(async (session) => {
    const existing = await Sale.findOne({ _id: saleId, isDeleted: false }).session(session);
    if (!existing) {
      const err = new Error('Sale not found');
      err.statusCode = 404;
      throw err;
    }
    const beforeSnapshot = existing.toObject();
    existing.isDeleted = true;
    existing.deletedAt = new Date();
    await existing.save({ session });

    await AuditEvent.create(
      [
        {
          entityType: 'SALE',
          entityId: existing._id,
          action: 'DELETE',
          createRequestKey: existing.createRequestKey,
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

export async function listSales(query = {}) {
  const filter = { isDeleted: false };
  if (query.period && query.period !== 'all') {
    const { start, end } = resolvePeriodRange(query);
    filter.saleDate = { $gte: start, $lte: end };
  }
  if (query.customerId) {
    filter.customerId = query.customerId;
  }
  const sales = await Sale.find(filter)
    .populate('customerId', 'name mobile village')
    .sort({ saleDate: -1, invoiceNo: -1 })
    .lean();

  let totalBrickRevenue = new Decimal(0);
  let totalTransportRevenue = new Decimal(0);
  let totalBilled = new Decimal(0);
  let totalReceivedAtSale = new Decimal(0);
  for (const s of sales) {
    totalBrickRevenue = totalBrickRevenue.plus(s.brickTotal);
    totalTransportRevenue = totalTransportRevenue.plus(s.transportAmount);
    totalBilled = totalBilled.plus(s.totalBill);
    totalReceivedAtSale = totalReceivedAtSale.plus(s.amountReceived);
  }

  return {
    sales,
    summary: {
      count: sales.length,
      totalBrickRevenue: moneyStr(totalBrickRevenue),
      totalTransportRevenue: moneyStr(totalTransportRevenue),
      totalBilled: moneyStr(totalBilled),
      totalReceivedAtSale: moneyStr(totalReceivedAtSale),
    },
  };
}

export async function createCustomerPayment(payload, actorId = null) {
  if (!payload.customerId) {
    throw new Error('Customer is required');
  }
  const paymentDate = normalizeDateIso(payload.paymentDate, true);
  const amountDec = parsePositiveMoney(payload.amount, 'Payment amount');
  const account = validateAccount(payload.account, true);
  const notes = validateOptionalText(payload.notes, 'Notes', 500);

  return withDbTransaction(async (session) => {
    const customer = await Customer.findById(payload.customerId).session(session);
    if (!customer) {
      const err = new Error('Customer not found');
      err.statusCode = 404;
      throw err;
    }

    const [doc] = await CustomerPayment.create(
      [
        {
          customerId: customer._id,
          paymentDate,
          amount: moneyStr(amountDec),
          account,
          notes,
        },
      ],
      { session }
    );

    await AuditEvent.create(
      [
        {
          entityType: 'CUSTOMER_PAYMENT',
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

export async function deleteCustomerPayment(paymentId, actorId = null) {
  return withDbTransaction(async (session) => {
    const existing = await CustomerPayment.findOne({ _id: paymentId, isDeleted: false }).session(session);
    if (!existing) {
      const err = new Error('Customer payment not found');
      err.statusCode = 404;
      throw err;
    }
    const beforeSnapshot = existing.toObject();
    existing.isDeleted = true;
    existing.deletedAt = new Date();
    await existing.save({ session });

    await AuditEvent.create(
      [
        {
          entityType: 'CUSTOMER_PAYMENT',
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

/**
 * Deterministic FIFO Allocation Engine (Internal Only, per locked PDF Page 16-17 & v11 Rules #7-#9).
 * Customer pays against total outstanding; system internally allocates oldest-unpaid-first
 * so sale-level remaining due & Due By Days remain accurate across edits/deletes/overpayments.
 */
export function computeCustomerLedgerFromData(customer, sales, standalonePayments, refTodayIso = getTodayIso()) {
  const opening = roundMoney(customer.openingBalance || 0);
  const sortedSales = [...sales].sort((a, b) => {
    if (a.saleDate !== b.saleDate) return a.saleDate.localeCompare(b.saleDate);
    return a.invoiceNo - b.invoiceNo;
  });
  const sortedPayments = [...standalonePayments].sort((a, b) => {
    if (a.paymentDate !== b.paymentDate) return a.paymentDate.localeCompare(b.paymentDate);
    return String(a.createdAt || '').localeCompare(String(b.createdAt || ''));
  });

  // Step 1: Build FIFO obligation buckets (Opening Balance first, then Sales oldest-first)
  const buckets = [];
  if (opening.gt(0)) {
    const openDate = customer.openingDate || (sortedSales[0]?.saleDate ?? refTodayIso);
    buckets.push({
      type: 'OPENING',
      id: `opening-${customer._id}`,
      invoiceNo: null,
      date: openDate,
      totalBill: opening,
      initialPaid: new Decimal(0),
      fifoAllocated: new Decimal(0),
      remainingDue: opening,
    });
  }

  let excessInitialCredit = new Decimal(0);
  let totalBilledSales = new Decimal(0);
  let totalInitialPaid = new Decimal(0);

  for (const s of sortedSales) {
    const totalBill = roundMoney(s.totalBill);
    const initialPaid = roundMoney(s.amountReceived || 0);
    totalBilledSales = totalBilledSales.plus(totalBill);
    totalInitialPaid = totalInitialPaid.plus(initialPaid);

    const absorbed = Decimal.min(totalBill, initialPaid);
    if (initialPaid.gt(totalBill)) {
      excessInitialCredit = excessInitialCredit.plus(initialPaid.minus(totalBill));
    }

    buckets.push({
      type: 'SALE',
      id: String(s._id),
      invoiceNo: s.invoiceNo,
      date: s.saleDate,
      items: s.items,
      brickTotal: s.brickTotal,
      transportAmount: s.transportAmount,
      totalBill,
      initialPaid,
      paymentAccount: s.paymentAccount,
      notes: s.notes,
      fifoAllocated: new Decimal(0),
      remainingDue: totalBill.minus(absorbed).toDecimalPlaces(2, Decimal.ROUND_HALF_UP),
    });
  }

  // Step 2: Pool all standalone payments + any excess initial payments and allocate FIFO
  let totalStandalonePaid = new Decimal(0);
  for (const p of sortedPayments) {
    totalStandalonePaid = totalStandalonePaid.plus(roundMoney(p.amount));
  }
  let creditPool = totalStandalonePaid.plus(excessInitialCredit);

  for (const bucket of buckets) {
    if (creditPool.lte(0)) break;
    if (bucket.remainingDue.gt(0)) {
      const apply = Decimal.min(bucket.remainingDue, creditPool).toDecimalPlaces(
        2,
        Decimal.ROUND_HALF_UP
      );
      bucket.fifoAllocated = bucket.fifoAllocated.plus(apply);
      bucket.remainingDue = bucket.remainingDue.minus(apply).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
      creditPool = creditPool.minus(apply).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
    }
  }

  // Step 3: Compute totals & Due By Days
  let totalOutstanding = new Decimal(0);
  const unpaidBuckets = [];
  const saleHistory = [];

  for (const b of buckets) {
    totalOutstanding = totalOutstanding.plus(b.remainingDue);
    const dueByDays = b.remainingDue.gt(0) ? Math.max(0, diffDaysIso(b.date, refTodayIso)) : 0;
    if (b.remainingDue.gt(0)) {
      unpaidBuckets.push({
        type: b.type,
        id: b.id,
        invoiceNo: b.invoiceNo,
        date: b.date,
        totalBill: moneyStr(b.totalBill),
        remainingDue: moneyStr(b.remainingDue),
        dueByDays,
      });
    }
    if (b.type === 'SALE') {
      saleHistory.push({
        _id: b.id,
        invoiceNo: b.invoiceNo,
        saleDate: b.date,
        items: b.items,
        brickTotal: b.brickTotal,
        transportAmount: b.transportAmount,
        totalBill: moneyStr(b.totalBill),
        amountReceived: moneyStr(b.initialPaid),
        saleBalance: moneyStr(b.totalBill.minus(b.initialPaid)),
        fifoAllocated: moneyStr(b.fifoAllocated),
        remainingDue: moneyStr(b.remainingDue),
        dueByDays,
        paymentAccount: b.paymentAccount,
        notes: b.notes,
      });
    }
  }

  const creditAdvance = creditPool.gt(0) ? creditPool : new Decimal(0);

  // Build chronological timeline with resulting customer outstanding after each event
  const timelineEvents = [];
  if (opening.gt(0)) {
    timelineEvents.push({
      id: `opening-${customer._id}`,
      type: 'OPENING',
      date: customer.openingDate || '0000-00-00',
      sortOrder: 0,
      description: 'Opening Receivable Balance',
      debit: moneyStr(opening),
      credit: '0.00',
      delta: opening,
    });
  }
  for (const s of sortedSales) {
    const bill = roundMoney(s.totalBill);
    const paid = roundMoney(s.amountReceived || 0);
    timelineEvents.push({
      id: String(s._id),
      type: 'SALE',
      invoiceNo: s.invoiceNo,
      date: s.saleDate,
      sortOrder: 1,
      createdAt: s.createdAt,
      description: `Sale #${s.invoiceNo}`,
      debit: moneyStr(bill),
      credit: moneyStr(paid),
      delta: bill.minus(paid),
    });
  }
  for (const p of sortedPayments) {
    const amt = roundMoney(p.amount);
    timelineEvents.push({
      id: String(p._id),
      type: 'PAYMENT',
      date: p.paymentDate,
      sortOrder: 2,
      createdAt: p.createdAt,
      account: p.account,
      notes: p.notes,
      description: `Payment Received (${p.account})`,
      debit: '0.00',
      credit: moneyStr(amt),
      delta: amt.negated(),
    });
  }
  timelineEvents.sort((a, b) => {
    if (a.date !== b.date) return a.date.localeCompare(b.date);
    if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
    return String(a.createdAt || '').localeCompare(String(b.createdAt || ''));
  });

  let running = new Decimal(0);
  const timeline = timelineEvents.map((ev) => {
    running = running.plus(ev.delta).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
    const { delta, sortOrder, ...rest } = ev;
    return {
      ...rest,
      resultingOutstanding: running.gt(0) ? moneyStr(running) : '0.00',
      resultingCredit: running.lt(0) ? moneyStr(running.abs()) : '0.00',
    };
  });

  return {
    customer,
    openingBalance: moneyStr(opening),
    totalBilledSales: moneyStr(totalBilledSales),
    totalInitialPaid: moneyStr(totalInitialPaid),
    totalStandalonePaid: moneyStr(totalStandalonePaid),
    totalOutstanding: moneyStr(totalOutstanding),
    creditAdvance: moneyStr(creditAdvance),
    unpaidBuckets,
    sales: saleHistory.reverse(),
    payments: [...sortedPayments].reverse(),
    timeline,
  };
}

export async function getCustomerOutstandingList(includeZero = false) {
  const [customers, sales, payments] = await Promise.all([
    Customer.find().sort({ name: 1 }).lean(),
    Sale.find({ isDeleted: false }).lean(),
    CustomerPayment.find({ isDeleted: false }).lean(),
  ]);

  const salesByCustomer = new Map();
  for (const s of sales) {
    const k = String(s.customerId);
    if (!salesByCustomer.has(k)) salesByCustomer.set(k, []);
    salesByCustomer.get(k).push(s);
  }

  const paymentsByCustomer = new Map();
  for (const p of payments) {
    const k = String(p.customerId);
    if (!paymentsByCustomer.has(k)) paymentsByCustomer.set(k, []);
    paymentsByCustomer.get(k).push(p);
  }

  let grandTotalOutstanding = new Decimal(0);
  let grandTotalCredit = new Decimal(0);

  const all = customers.map((c) => {
    const ledger = computeCustomerLedgerFromData(
      c,
      salesByCustomer.get(String(c._id)) || [],
      paymentsByCustomer.get(String(c._id)) || []
    );
    grandTotalOutstanding = grandTotalOutstanding.plus(ledger.totalOutstanding);
    grandTotalCredit = grandTotalCredit.plus(ledger.creditAdvance);
    const maxDueDays = ledger.unpaidBuckets.reduce((m, b) => Math.max(m, b.dueByDays), 0);
    return {
      _id: c._id,
      name: c.name,
      mobile: c.mobile,
      village: c.village,
      openingBalance: ledger.openingBalance,
      totalOutstanding: ledger.totalOutstanding,
      creditAdvance: ledger.creditAdvance,
      unpaidCount: ledger.unpaidBuckets.length,
      maxDueDays,
    };
  });

  const rows = includeZero
    ? all
    : all.filter((r) => new Decimal(r.totalOutstanding).gt(0) || new Decimal(r.creditAdvance).gt(0));

  return {
    customers: rows,
    totalCustomerOutstanding: moneyStr(grandTotalOutstanding),
    totalCustomerCredit: moneyStr(grandTotalCredit),
  };
}

export async function getCustomerDetail(customerId) {
  const customer = await Customer.findById(customerId).lean();
  if (!customer) {
    const err = new Error('Customer not found');
    err.statusCode = 404;
    throw err;
  }
  const [sales, payments] = await Promise.all([
    Sale.find({ customerId, isDeleted: false }).lean(),
    CustomerPayment.find({ customerId, isDeleted: false }).lean(),
  ]);
  return computeCustomerLedgerFromData(customer, sales, payments);
}
