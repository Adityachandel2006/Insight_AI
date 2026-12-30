const FORBIDDEN_PROPS = new Set(['__proto__', 'constructor', 'prototype']);

function sanitizeValue(val) {
  if (Array.isArray(val)) {
    return val.map(sanitizeValue);
  }
  if (val && typeof val === 'object' && !(val instanceof Date)) {
    const clean = {};
    for (const [key, nestedVal] of Object.entries(val)) {
      // Strip MongoDB operators ($gt, $ne, $where, etc.), dotted paths, and prototype keys
      if (key.startsWith('$') || key.includes('.') || FORBIDDEN_PROPS.has(key)) {
        continue;
      }
      clean[key] = sanitizeValue(nestedVal);
    }
    return clean;
  }
  return val;
}

function mutateCleanObject(target, sanitized) {
  if (!target || typeof target !== 'object') return;
  for (const key of Object.keys(target)) {
    delete target[key];
  }
  Object.assign(target, sanitized);
}

/**
 * Protects against NoSQL operator injection ($gt, $ne, $regex, dotted keys)
 * across req.body, req.query, and req.params.
 */
export function sanitizeNoSql(req, _res, next) {
  if (req.body && typeof req.body === 'object') {
    req.body = sanitizeValue(req.body);
  }
  if (req.query && typeof req.query === 'object') {
    mutateCleanObject(req.query, sanitizeValue(req.query));
  }
  if (req.params && typeof req.params === 'object') {
    mutateCleanObject(req.params, sanitizeValue(req.params));
  }
  next();
}
