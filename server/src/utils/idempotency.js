import crypto from 'crypto';

/**
 * Recursively sorts object keys for deterministic canonical JSON serialization.
 */
export function sortObjectKeys(val) {
  if (Array.isArray(val)) {
    return val.map(sortObjectKeys);
  }
  if (val !== null && typeof val === 'object') {
    const sorted = {};
    for (const key of Object.keys(val).sort()) {
      if (val[key] !== undefined) {
        sorted[key] = sortObjectKeys(val[key]);
      }
    }
    return sorted;
  }
  return val;
}

export function canonicalJson(payload) {
  return JSON.stringify(sortObjectKeys(payload));
}

export function sha256Canonical(payload) {
  return crypto.createHash('sha256').update(canonicalJson(payload), 'utf8').digest('hex');
}
