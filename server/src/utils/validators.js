export function trimString(value) {
  if (value === null || value === undefined) return '';
  return String(value).trim();
}

export function validateRequiredText(value, fieldName, maxLen = 255) {
  const s = trimString(value);
  if (!s) {
    throw new Error(`${fieldName} is required`);
  }
  if (s.length > maxLen) {
    throw new Error(`${fieldName} cannot exceed ${maxLen} characters`);
  }
  return s;
}

export function validateOptionalText(value, fieldName, maxLen = 255) {
  const s = trimString(value);
  if (s.length > maxLen) {
    throw new Error(`${fieldName} cannot exceed ${maxLen} characters`);
  }
  return s;
}

/**
 * Validates optional or required 10-digit Indian mobile number starting with 6, 7, 8, or 9.
 */
export function validateMobile(value, fieldName = 'Mobile number', required = false) {
  const s = trimString(value);
  if (!s) {
    if (required) {
      throw new Error(`${fieldName} is required`);
    }
    return '';
  }
  if (!/^[6-9]\d{9}$/.test(s)) {
    throw new Error(`${fieldName} must be 10 digits and begin with 6, 7, 8, or 9`);
  }
  return s;
}

export function validateBrickType(value) {
  if (value !== '4-inch' && value !== '6-inch') {
    throw new Error('Brick type must be 4-inch or 6-inch');
  }
  return value;
}

export function validateAccount(value, required = true) {
  if (!value && !required) return null;
  if (value !== 'Cash' && value !== 'Bank') {
    throw new Error('Payment account must be Cash or Bank');
  }
  return value;
}

export function validateCreateRequestKey(value) {
  const s = trimString(value);
  if (!/^[a-fA-F0-9]{64}$/.test(s)) {
    throw new Error('Valid 64-character hex create_request_key (32 random bytes) is required');
  }
  return s.toLowerCase();
}
