import multer from 'multer';
import { sendError } from '../utils/apiResponse.js';

export function notFoundHandler(req, res) {
  return sendError(res, {
    statusCode: 404,
    error: `API route not found: ${req.method} ${req.originalUrl}`,
  });
}

export function errorHandler(err, _req, res, _next) {
  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      return sendError(res, {
        statusCode: 400,
        error: `Uploaded file exceeds the ${process.env.MAX_UPLOAD_MB || 5} MB limit.`,
      });
    }
    return sendError(res, { statusCode: 400, error: err.message });
  }

  if (err.message && err.message.includes('Invalid file type')) {
    return sendError(res, { statusCode: 400, error: err.message });
  }

  if (err.name === 'ValidationError') {
    const details = Object.values(err.errors || {}).map((e) => ({
      field: e.path,
      message: e.message,
    }));
    return sendError(res, {
      statusCode: 400,
      error: details[0]?.message || 'Validation failed.',
      details,
    });
  }

  if (err.name === 'CastError') {
    return sendError(res, {
      statusCode: 400,
      error: `Invalid ${err.path || 'identifier'} value.`,
    });
  }

  if (err.code === 11000) {
    const dupField = Object.keys(err.keyPattern || {})[0] || 'record';
    return sendError(res, {
      statusCode: 409,
      error: `Duplicate ${dupField} already exists.`,
    });
  }

  const statusCode = err.statusCode || err.status || 500;
  if (statusCode >= 500) {
    console.error('[Backend Error]', err);
  }

  return sendError(res, {
    statusCode,
    error: err.message || 'Internal server error',
    details: err.details || null,
  });
}
