import Decimal from 'decimal.js';

// Configure precision sufficient for financial and 6-decimal ton calculations
Decimal.set({
  precision: 28,
  rounding: Decimal.ROUND_HALF_UP,
});

export function toDecimal(value) {
  if (value === null || value === undefined || value === '') {
    throw new Error('Numeric value is required');
  }
  const d = new Decimal(String(value).trim());
  if (!d.isFinite()) {
    throw new Error('Invalid numeric value');
  }
  return d;
}

export function roundMoney(value) {
  return toDecimal(value).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
}

export function moneyStr(value) {
  return roundMoney(value).toFixed(2);
}

export function moneyNum(value) {
  return Number(moneyStr(value));
}

export function addMoney(...values) {
  return values.reduce((acc, v) => acc.plus(roundMoney(v)), new Decimal(0)).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
}

export function subMoney(a, b) {
  return roundMoney(a).minus(roundMoney(b)).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
}

export function mulMoney(a, b) {
  return toDecimal(a).times(toDecimal(b)).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
}

/**
 * Validates positive decimal quantity (for TON up to 6 fractional digits, max 99999999999999.999999)
 * or whole positive integer (for BAG / VEHICLE / BRICK).
 */
export function parseQuantity(value, { allowDecimal = false, maxDecimals = 6, allowZero = false } = {}) {
  if (value === null || value === undefined || value === '') {
    throw new Error('Quantity is required');
  }
  const raw = String(value).trim();
  if (!/^\d+(\.\d+)?$/.test(raw)) {
    throw new Error('Quantity must be a valid non-negative number');
  }
  const d = new Decimal(raw);
  if (allowZero ? d.lt(0) : d.lte(0)) {
    throw new Error(allowZero ? 'Quantity cannot be negative' : 'Quantity must be greater than zero');
  }
  if (!allowDecimal && !d.isInteger()) {
    throw new Error('Quantity must be a whole number for this unit');
  }
  const parts = raw.split('.');
  if (parts[1] && parts[1].length > maxDecimals) {
    throw new Error(`Quantity cannot have more than ${maxDecimals} decimal places`);
  }
  if (d.gt(new Decimal('99999999999999.999999'))) {
    throw new Error('Quantity exceeds maximum allowed limit');
  }
  return d;
}

export function formatTonCanonical(value) {
  return toDecimal(value).toFixed(6);
}

export function formatIntCanonical(value) {
  const d = toDecimal(value);
  if (!d.isInteger()) {
    throw new Error('Expected whole integer');
  }
  return d.toFixed(0);
}

export function parseNonNegativeMoney(value, fieldName = 'Amount') {
  if (value === null || value === undefined || value === '') {
    return new Decimal(0);
  }
  const raw = String(value).trim();
  if (!/^\d+(\.\d+)?$/.test(raw)) {
    throw new Error(`${fieldName} must be a valid non-negative number`);
  }
  const parts = raw.split('.');
  if (parts[1] && parts[1].length > 2) {
    throw new Error(`${fieldName} cannot have more than 2 decimal places`);
  }
  const d = roundMoney(raw);
  if (d.lt(0)) {
    throw new Error(`${fieldName} cannot be negative`);
  }
  return d;
}

export function parsePositiveMoney(value, fieldName = 'Amount') {
  const d = parseNonNegativeMoney(value, fieldName);
  if (d.lte(0)) {
    throw new Error(`${fieldName} must be greater than zero`);
  }
  return d;
}
