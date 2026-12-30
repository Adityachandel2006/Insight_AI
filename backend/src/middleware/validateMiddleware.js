import mongoose from 'mongoose';
import { ApiError } from '../utils/ApiError.js';

export function validateObjectIdParam(paramName = 'id') {
  return (req, _res, next) => {
    const val = req.params?.[paramName];
    if (!val || !mongoose.Types.ObjectId.isValid(val)) {
      return next(new ApiError(400, `Invalid ${paramName} identifier.`));
    }
    return next();
  };
}

/**
 * Lightweight declarative body validator.
 * Each rule supports: { required, type, minLength, maxLength, enum, pattern, label }
 */
export function validateBody(schema) {
  return (req, _res, next) => {
    const body = req.body || {};
    const errors = [];

    for (const [field, rule] of Object.entries(schema)) {
      const value = body[field];
      const label = rule.label || field;

      const isMissing =
        value === undefined ||
        value === null ||
        (typeof value === 'string' && value.trim() === '');

      if (rule.required && isMissing) {
        errors.push({ field, message: `${label} is required.` });
        continue;
      }

      if (value === undefined || value === null || value === '') continue;

      if (rule.type === 'string' && typeof value !== 'string') {
        errors.push({ field, message: `${label} must be a string.` });
        continue;
      }

      if (rule.type === 'array' && !Array.isArray(value)) {
        errors.push({ field, message: `${label} must be an array.` });
        continue;
      }

      if (typeof value === 'string') {
        const trimmed = value.trim();
        if (rule.minLength && trimmed.length < rule.minLength) {
          errors.push({
            field,
            message: `${label} must be at least ${rule.minLength} characters.`,
          });
        }
        if (rule.maxLength && value.length > rule.maxLength) {
          errors.push({
            field,
            message: `${label} cannot exceed ${rule.maxLength} characters.`,
          });
        }
        if (rule.pattern && !rule.pattern.test(trimmed)) {
          errors.push({
            field,
            message: rule.patternMessage || `${label} format is invalid.`,
          });
        }
      }

      if (rule.enum && !rule.enum.includes(value)) {
        errors.push({
          field,
          message: `${label} must be one of: ${rule.enum.join(', ')}.`,
        });
      }
    }

    if (errors.length > 0) {
      return next(new ApiError(400, errors[0].message, errors));
    }
    return next();
  };
}
