import Decimal from 'decimal.js';
import { Supplier } from '../models/Supplier.js';
import { Purchase } from '../models/Purchase.js';
import { SupplierPayment } from '../models/SupplierPayment.js';
import { AuditEvent } from '../models/AuditEvent.js';
import { withDbTransaction } from '../config/db.js';
import {
  addMoney,
  formatIntCanonical,
  formatTonCanonical,
  moneyStr,
  mulMoney,
  parseNonNegativeMoney,
  parsePositiveMoney,
  parseQuantity,
  roundMoney,
  subMoney,
  toDecimal,
} from '../utils/decimal.js';
import { normalizeDateIso } from '../utils/dates.js';
import { sha256Canonical } from '../utils/idempotency.js';
import {
  validateAccount,
  validateCreateRequestKey,
  validateMobile,
  validateOptionalText,
  validateRequiredText,
} from '../utils/validators.js';
import { getStockSummary } from './stockService.js';

export const MATERIAL_UNITS = {
  Cement: 'BAG',
  '6mm': 'TON',
  Dust: 'TON',
  'Fly Ash': 'VEHICLE',
  'Bed Material': 'VEHICLE',
};

export function validateAndComputeLines(rawLines) {
  if (!Array.isArray(rawLines) || rawLines.length === 0) {
    throw new Error('At least one material line is required');
  }
  const lines = rawLines.map((line, idx) => {
    const material = line?.material;
    const unit = MATERIAL_UNITS[material];
    if (!unit) {
      throw new Error(`Line ${idx + 1}: Invalid material "${material}"`);
    }
    const allowDecimal = unit === 'TON';
    const qtyDec = parseQuantity(line.quantity, { allowDecimal, maxDecimals: 6 });
    const rateDec = parsePositiveMoney(line.rate, `Line ${idx + 1} rate`);
    const amountDec =
      line.amount !== undefined && line.amount !== null && line.amount !== ''
        ? parsePositiveMoney(line.amount, `Line ${idx + 1} amount`)
        : mulMoney(qtyDec, rateDec);

    return {
      material,
      unit,
      quantity: allowDecimal ? qtyDec.toFixed() : qtyDec.toFixed(0),
      canonicalQty: allowDecimal ? formatTonCanonical(qtyDec) : formatIntCanonical(qtyDec),
      rate: moneyStr(rateDec),
      amount: moneyStr(amountDec),
    };
  });

  const totalDec = addMoney(...lines.map((l) => l.amount));
  return {
    lines: lines.map(({ canonicalQty, ...rest }) => rest),
    canonicalLines: lines.map((l) => ({
      material: l.material,
      unit: l.unit,
      quantity: l.canonicalQty,
      rate: l.rate,
      amount: l.amount,
    })),
    totalAmount: moneyStr(totalDec),
  };
}

function buildCanonicalPurchasePayload({
  supplierObj,
  purchaseDate,
  canonicalLines,
  amountPaidStr,
  paymentAccount,
}) {
  return {
    schema_version: 1,
    supplier: supplierObj,
    purchase_date: purchaseDate,
    lines: canonicalLines,
    amount_paid: amountPaidStr,
    payment_account: new Decimal(amountPaidStr).gt(0) ? paymentAccount : null,
  };
}

async function verifyIdempotentReplay(entityType, existingDoc, fingerprint) {
  const createEvent = await AuditEvent.findOne({
    entityType,
    entityId: existingDoc._id,
    action: 'CREATE',
  }).lean();

  const meta = createEvent?.afterData;
  if (
    !meta ||
    meta.create_request_payload_schema_version !== 1 ||
    typeof meta.create_request_payload_sha256 !== 'string'
  ) {
    const err = new Error('Missing or unreadable original create request fingerprint');
    err.statusCode = 409;
    throw err;
  }
  if (meta.create_request_payload_sha256 !== fingerprint) {
    const err = new Error('Submission key conflict: request key already used with different payload');
    err.statusCode = 409;
    throw err;
  }
  return existingDoc;
}

export async function createSupplier(payload) {
  const name = validateRequiredText(payload.name, 'Supplier name', 255);
  const mobile = validateMobile(payload.mobile, 'Supplier mobile', false);
  const addressVillage = validateRequiredText(
    payload.addressVillage ?? payload.address_village,
    'Address/Village',
    255
  );
  const openingDec = parseNonNegativeMoney(payload.openingBalance ?? 0, 'Opening balance');
  const openingDate = openingDec.gt(0) ? normalizeDateIso(payload.openingDate, true) : null;

  const existing = await Supplier.findOne({ name, mobile }).lean();
  if (existing) {
    const err = new Error('Supplier with this name and mobile number already exists');
    err.statusCode = 409;
    throw err;
  }

  return Supplier.create({
    name,
    mobile,
    addressVillage,
    openingBalance: moneyStr(openingDec),
    openingDate,
  });
}

function resolvePurchaseTotal(computedTotal, payload) {
  const hasOverride =
    payload.totalAmount !== undefined && payload.totalAmount !== null && payload.totalAmount !== '';
  if (!hasOverride) {
    return { hasOverride: false, totalAmount: computedTotal };
  }
  return {
    hasOverride: true,
    totalAmount: moneyStr(parseNonNegativeMoney(payload.totalAmount, 'Purchase total')),
  };
}

export async function createPurchase(payload, actorId = null) {
  const createRequestKey = validateCreateRequestKey(
    payload.createRequestKey ?? payload.create_request_key
  );
  const purchaseDate = normalizeDateIso(payload.purchaseDate, true);
  const { lines, canonicalLines, totalAmount: computedTotalAmount } = validateAndComputeLines(
    payload.lines
  );
  const { hasOverride: hasTotalOverride, totalAmount } = resolvePurchaseTotal(
    computedTotalAmount,
    payload
  );
  const amountPaidDec = parseNonNegativeMoney(payload.amountPaid ?? 0, 'Amount paid');
  const amountPaidStr = moneyStr(amountPaidDec);
  const paymentAccount = amountPaidDec.gt(0) ? validateAccount(payload.paymentAccount, true) : null;
  const notes = validateOptionalText(payload.notes, 'Notes', 500);

  const supplierMode = payload.supplierMode === 'new' ? 'new' : 'existing';
  let supplierCanonical;
  let newSupplierInput = null;
  let existingSupplierId = null;

  if (supplierMode === 'new') {
    const ns = payload.newSupplier || {};
    const name = validateRequiredText(ns.name, 'Supplier name', 255);
    const mobile = validateMobile(ns.mobile, 'Supplier mobile', false);
    const addressVillage = validateRequiredText(
      ns.addressVillage ?? ns.address_village,
      'Address/Village',
      255
    );
    newSupplierInput = { name, mobile, addressVillage };
    supplierCanonical = {
      mode: 'new',
      name,
      mobile,
      address_village: addressVillage,
    };
  } else {
    if (!payload.supplierId) {
      throw new Error('Existing supplier selection is required');
    }
    existingSupplierId = String(payload.supplierId).trim();
    supplierCanonical = {
      mode: 'existing',
      supplier_id: existingSupplierId,
    };
  }

  const canonical = buildCanonicalPurchasePayload({
    supplierObj: supplierCanonical,
    purchaseDate,
    canonicalLines,
    amountPaidStr,
    paymentAccount,
  });
  if (hasTotalOverride) {
    canonical.total_amount = totalAmount;
  }
  const fingerprint = sha256Canonical(canonical);

  // Per v15: request-key check occurs BEFORE inline supplier creation
  const existingPurchase = await Purchase.findOne({ createRequestKey }).lean();
  if (existingPurchase) {
    const replayed = await verifyIdempotentReplay('PURCHASE', existingPurchase, fingerprint);
    return { purchase: replayed, idempotentReplay: true };
  }

  try {
    const created = await withDbTransaction(async (session) => {
      let supplierDoc;
      if (supplierMode === 'new') {
        const dup = await Supplier.findOne({
          name: newSupplierInput.name,
          mobile: newSupplierInput.mobile,
        }).session(session);
        if (dup) {
          const err = new Error('Supplier with this name and mobile number already exists');
          err.statusCode = 409;
          throw err;
        }
        const [s] = await Supplier.create(
          [
            {
              name: newSupplierInput.name,
              mobile: newSupplierInput.mobile,
              addressVillage: newSupplierInput.addressVillage,
              openingBalance: '0.00',
              openingDate: null,
            },
          ],
          { session }
        );
        supplierDoc = s;
      } else {
        supplierDoc = await Supplier.findById(existingSupplierId).session(session);
        if (!supplierDoc) {
          const err = new Error('Selected supplier not found');
          err.statusCode = 404;
          throw err;
        }
      }

      const [purchaseDoc] = await Purchase.create(
        [
          {
            purchaseDate,
            supplierId: supplierDoc._id,
            lines,
            totalAmount,
            amountPaid: amountPaidStr,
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
            entityType: 'PURCHASE',
            entityId: purchaseDoc._id,
            action: 'CREATE',
            createRequestKey,
            beforeData: null,
            afterData: {
              create_request_payload_schema_version: 1,
              create_request_payload_sha256: fingerprint,
              purchase: purchaseDoc.toObject(),
            },
            actorId,
          },
        ],
        { session }
      );

      return purchaseDoc;
    });

    return { purchase: created, idempotentReplay: false };
  } catch (err) {
    // Handle unique index races on createRequestKey or supplier (name + mobile)
    if (err?.code === 11000) {
      const racedPurchase = await Purchase.findOne({ createRequestKey }).lean();
      if (racedPurchase) {
        const replayed = await verifyIdempotentReplay('PURCHASE', racedPurchase, fingerprint);
        return { purchase: replayed, idempotentReplay: true };
      }
      const dupErr = new Error('Supplier with this name and mobile number already exists');
      dupErr.statusCode = 409;
      throw dupErr;
    }
    throw err;
  }
}

function sumCementBagsInLines(lines = []) {
  return lines.reduce((sum, l) => (l.material === 'Cement' ? sum + Number(l.quantity) : sum), 0);
}

export async function updatePurchase(purchaseId, payload, actorId = null) {
  const purchaseDate = normalizeDateIso(payload.purchaseDate, true);
  const { lines, totalAmount: computedTotalAmount } = validateAndComputeLines(payload.lines);
  const { totalAmount } = resolvePurchaseTotal(computedTotalAmount, payload);
  const amountPaidDec = parseNonNegativeMoney(payload.amountPaid ?? 0, 'Amount paid');
  const amountPaidStr = moneyStr(amountPaidDec);
  const paymentAccount = amountPaidDec.gt(0) ? validateAccount(payload.paymentAccount, true) : null;
  const notes = validateOptionalText(payload.notes, 'Notes', 500);

  return withDbTransaction(async (session) => {
    const existing = await Purchase.findOne({ _id: purchaseId, isDeleted: false }).session(session);
    if (!existing) {
      const err = new Error('Purchase not found');
      err.statusCode = 404;
      throw err;
    }

    let targetSupplierId = existing.supplierId;
    if (payload.supplierId) {
      const s = await Supplier.findById(payload.supplierId).session(session);
      if (!s) {
        const err = new Error('Supplier not found');
        err.statusCode = 404;
        throw err;
      }
      targetSupplierId = s._id;
    }

    const oldCement = sumCementBagsInLines(existing.lines);
    const newCement = sumCementBagsInLines(lines);
    if (newCement < oldCement) {
      const stock = await getStockSummary(session);
      const projectedCement = stock.cement.bags - oldCement + newCement;
      if (projectedCement < 0) {
        const err = new Error(
          `Cannot reduce cement purchase: ${-projectedCement} cement bags have already been used in production`
        );
        err.statusCode = 400;
        throw err;
      }
    }

    const beforeSnapshot = existing.toObject();
    existing.purchaseDate = purchaseDate;
    existing.supplierId = targetSupplierId;
    existing.lines = lines;
    existing.totalAmount = totalAmount;
    existing.amountPaid = amountPaidStr;
    existing.paymentAccount = paymentAccount;
    existing.notes = notes;
    await existing.save({ session });

    // Preserve original CREATE fingerprint; append UPDATE audit event
    await AuditEvent.create(
      [
        {
          entityType: 'PURCHASE',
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

export async function deletePurchase(purchaseId, actorId = null) {
  return withDbTransaction(async (session) => {
    const existing = await Purchase.findOne({ _id: purchaseId, isDeleted: false }).session(session);
    if (!existing) {
      const err = new Error('Purchase not found');
      err.statusCode = 404;
      throw err;
    }

    const oldCement = sumCementBagsInLines(existing.lines);
    if (oldCement > 0) {
      const stock = await getStockSummary(session);
      if (stock.cement.bags - oldCement < 0) {
        const err = new Error(
          `Cannot delete purchase: ${oldCement - stock.cement.bags} cement bags from this purchase have already been used in production`
        );
        err.statusCode = 400;
        throw err;
      }
    }

    const beforeSnapshot = existing.toObject();
    existing.isDeleted = true;
    existing.deletedAt = new Date();
    await existing.save({ session });

    await AuditEvent.create(
      [
        {
          entityType: 'PURCHASE',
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

export async function createSupplierPayment(payload, actorId = null) {
  const createRequestKey = validateCreateRequestKey(
    payload.createRequestKey ?? payload.create_request_key
  );
  if (!payload.supplierId) {
    throw new Error('Supplier is required');
  }
  const supplierId = String(payload.supplierId).trim();
  const paymentDate = normalizeDateIso(payload.paymentDate, true);
  const amountDec = parsePositiveMoney(payload.amount, 'Payment amount');
  const amountStr = moneyStr(amountDec);
  const account = validateAccount(payload.account, true);
  const notes = validateOptionalText(payload.notes, 'Notes', 500);

  const canonical = {
    schema_version: 1,
    supplier_id: supplierId,
    payment_date: paymentDate,
    amount: amountStr,
    account,
  };
  const fingerprint = sha256Canonical(canonical);

  const existingPayment = await SupplierPayment.findOne({ createRequestKey }).lean();
  if (existingPayment) {
    const replayed = await verifyIdempotentReplay('SUPPLIER_PAYMENT', existingPayment, fingerprint);
    return { payment: replayed, idempotentReplay: true };
  }

  try {
    const created = await withDbTransaction(async (session) => {
      const supplier = await Supplier.findById(supplierId).session(session);
      if (!supplier) {
        const err = new Error('Supplier not found');
        err.statusCode = 404;
        throw err;
      }

      const [paymentDoc] = await SupplierPayment.create(
        [
          {
            supplierId: supplier._id,
            paymentDate,
            amount: amountStr,
            account,
            notes,
            createRequestKey,
          },
        ],
        { session }
      );

      await AuditEvent.create(
        [
          {
            entityType: 'SUPPLIER_PAYMENT',
            entityId: paymentDoc._id,
            action: 'CREATE',
            createRequestKey,
            beforeData: null,
            afterData: {
              create_request_payload_schema_version: 1,
              create_request_payload_sha256: fingerprint,
              payment: paymentDoc.toObject(),
            },
            actorId,
          },
        ],
        { session }
      );

      return paymentDoc;
    });

    return { payment: created, idempotentReplay: false };
  } catch (err) {
    if (err?.code === 11000) {
      const raced = await SupplierPayment.findOne({ createRequestKey }).lean();
      if (raced) {
        const replayed = await verifyIdempotentReplay('SUPPLIER_PAYMENT', raced, fingerprint);
        return { payment: replayed, idempotentReplay: true };
      }
    }
    throw err;
  }
}

export async function deleteSupplierPayment(paymentId, actorId = null) {
  return withDbTransaction(async (session) => {
    const existing = await SupplierPayment.findOne({ _id: paymentId, isDeleted: false }).session(session);
    if (!existing) {
      const err = new Error('Supplier payment not found');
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
          entityType: 'SUPPLIER_PAYMENT',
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

export function computeSupplierSummaryFromData(supplier, purchases, payments) {
  const opening = roundMoney(supplier.openingBalance || 0);
  let totalPurchased = new Decimal(0);
  let totalPaidAtPurchase = new Decimal(0);
  let totalStandalonePayments = new Decimal(0);

  const ledgerEntries = [];
  if (opening.gt(0)) {
    ledgerEntries.push({
      id: `opening-${supplier._id}`,
      type: 'OPENING',
      date: supplier.openingDate || '0000-00-00',
      sortOrder: 0,
      description: 'Opening Supplier Balance',
      purchaseAmount: moneyStr(opening),
      amountPaid: '0.00',
      delta: opening,
    });
  }

  for (const p of purchases) {
    const tot = roundMoney(p.totalAmount);
    const paid = roundMoney(p.amountPaid || 0);
    totalPurchased = totalPurchased.plus(tot);
    totalPaidAtPurchase = totalPaidAtPurchase.plus(paid);
    ledgerEntries.push({
      id: String(p._id),
      type: 'PURCHASE',
      date: p.purchaseDate,
      sortOrder: 1,
      createdAt: p.createdAt,
      lines: p.lines,
      purchaseAmount: moneyStr(tot),
      amountPaid: moneyStr(paid),
      paymentAccount: p.paymentAccount,
      notes: p.notes,
      delta: subMoney(tot, paid),
    });
  }

  for (const pay of payments) {
    const amt = roundMoney(pay.amount);
    totalStandalonePayments = totalStandalonePayments.plus(amt);
    ledgerEntries.push({
      id: String(pay._id),
      type: 'PAYMENT',
      date: pay.paymentDate,
      sortOrder: 2,
      createdAt: pay.createdAt,
      purchaseAmount: '0.00',
      amountPaid: moneyStr(amt),
      paymentAccount: pay.account,
      notes: pay.notes,
      delta: amt.negated(),
    });
  }

  ledgerEntries.sort((a, b) => {
    if (a.date !== b.date) return a.date.localeCompare(b.date);
    if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
    return String(a.createdAt || '').localeCompare(String(b.createdAt || ''));
  });

  let running = new Decimal(0);
  const history = ledgerEntries.map((entry) => {
    running = running.plus(entry.delta).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
    const { delta, sortOrder, ...rest } = entry;
    return {
      ...rest,
      runningOutstanding: running.gt(0) ? moneyStr(running) : '0.00',
      runningCredit: running.lt(0) ? moneyStr(running.abs()) : '0.00',
    };
  });

  const totalPayable = opening.plus(totalPurchased);
  const totalPaid = totalPaidAtPurchase.plus(totalStandalonePayments);
  const net = totalPayable.minus(totalPaid).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  const outstanding = net.gt(0) ? net : new Decimal(0);
  const creditAdvance = net.lt(0) ? net.abs() : new Decimal(0);

  return {
    supplier,
    openingBalance: moneyStr(opening),
    totalPurchased: moneyStr(totalPurchased),
    totalPaidAtPurchase: moneyStr(totalPaidAtPurchase),
    totalStandalonePayments: moneyStr(totalStandalonePayments),
    totalPaid: moneyStr(totalPaid),
    outstanding: moneyStr(outstanding),
    creditAdvance: moneyStr(creditAdvance),
    history,
  };
}

export async function getSupplierLedgerSummaryList() {
  const [suppliers, purchases, payments] = await Promise.all([
    Supplier.find().sort({ name: 1 }).lean(),
    Purchase.find({ isDeleted: false }).lean(),
    SupplierPayment.find({ isDeleted: false }).lean(),
  ]);

  const purchasesBySupplier = new Map();
  for (const p of purchases) {
    const key = String(p.supplierId);
    if (!purchasesBySupplier.has(key)) purchasesBySupplier.set(key, []);
    purchasesBySupplier.get(key).push(p);
  }

  const paymentsBySupplier = new Map();
  for (const pay of payments) {
    const key = String(pay.supplierId);
    if (!paymentsBySupplier.has(key)) paymentsBySupplier.set(key, []);
    paymentsBySupplier.get(key).push(pay);
  }

  let totalOutstanding = new Decimal(0);
  let totalCredit = new Decimal(0);

  const items = suppliers.map((s) => {
    const summary = computeSupplierSummaryFromData(
      s,
      purchasesBySupplier.get(String(s._id)) || [],
      paymentsBySupplier.get(String(s._id)) || []
    );
    totalOutstanding = totalOutstanding.plus(summary.outstanding);
    totalCredit = totalCredit.plus(summary.creditAdvance);
    return {
      _id: s._id,
      name: s.name,
      mobile: s.mobile,
      addressVillage: s.addressVillage,
      openingBalance: summary.openingBalance,
      totalPurchased: summary.totalPurchased,
      totalPaid: summary.totalPaid,
      outstanding: summary.outstanding,
      creditAdvance: summary.creditAdvance,
    };
  });

  return {
    suppliers: items,
    totalSupplierOutstanding: moneyStr(totalOutstanding),
    totalSupplierCredit: moneyStr(totalCredit),
  };
}

export async function getSupplierDetail(supplierId) {
  const supplier = await Supplier.findById(supplierId).lean();
  if (!supplier) {
    const err = new Error('Supplier not found');
    err.statusCode = 404;
    throw err;
  }
  const [purchases, payments] = await Promise.all([
    Purchase.find({ supplierId, isDeleted: false }).lean(),
    SupplierPayment.find({ supplierId, isDeleted: false }).lean(),
  ]);
  return computeSupplierSummaryFromData(supplier, purchases, payments);
}
