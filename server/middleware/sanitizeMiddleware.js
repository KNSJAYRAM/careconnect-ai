/**
 * Input Sanitization & Injection Awareness Middleware
 *
 * Protects Express routes against NoSQL operator injection (e.g., `{"$ne": null}`
 * or keys containing `.` / `$`) and strips unsafe null-byte characters from strings
 * without mutating legitimate passwords or medical descriptions.
 */

const CONTROL_CHAR_REGEX = /\0/g;

/**
 * Recursively sanitizes an input value:
 * - Removes keys starting with `$` or containing `.` from plain objects.
 * - Strips null bytes from strings.
 * - Preserves arrays, dates, and primitive values safely.
 */
export const sanitizeValue = (value, { trimStrings = false } = {}) => {
  if (typeof value === 'string') {
    const cleaned = value.replace(CONTROL_CHAR_REGEX, '');
    return trimStrings ? cleaned.trim() : cleaned;
  }

  if (Array.isArray(value)) {
    return value.map((item) => sanitizeValue(item, { trimStrings }));
  }

  if (value !== null && typeof value === 'object' && !(value instanceof Date)) {
    const sanitizedObj = {};
    for (const [key, val] of Object.entries(value)) {
      // Block MongoDB operator keys ($gt, $ne, $where, etc.) and dotted path injections
      if (key.startsWith('$') || key.includes('.')) {
        continue;
      }
      // Avoid prototype pollution keys
      if (key === '__proto__' || key === 'constructor' || key === 'prototype') {
        continue;
      }
      sanitizedObj[key] = sanitizeValue(val, { trimStrings });
    }
    return sanitizedObj;
  }

  return value;
};

/**
 * Escapes regex metacharacters for safe partial-match queries.
 */
export const escapeRegex = (input) => {
  if (typeof input !== 'string') return '';
  return input.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
};

/**
 * Express middleware that sanitizes req.body, req.query, and req.params in place.
 */
export const sanitizeRequest = (req, _res, next) => {
  if (req.body && typeof req.body === 'object') {
    req.body = sanitizeValue(req.body);
  }
  if (req.query && typeof req.query === 'object') {
    const sanitizedQuery = sanitizeValue(req.query, { trimStrings: true });
    Object.keys(req.query).forEach((k) => delete req.query[k]);
    Object.assign(req.query, sanitizedQuery);
  }
  if (req.params && typeof req.params === 'object') {
    const sanitizedParams = sanitizeValue(req.params, { trimStrings: true });
    Object.keys(req.params).forEach((k) => delete req.params[k]);
    Object.assign(req.params, sanitizedParams);
  }
  next();
};
