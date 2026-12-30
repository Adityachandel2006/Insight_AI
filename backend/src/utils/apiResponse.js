export function sendSuccess(res, { statusCode = 200, message = 'OK', data = null, meta = null } = {}) {
  const body = {
    success: true,
    message,
    data,
  };
  if (meta) {
    body.meta = meta;
  }
  return res.status(statusCode).json(body);
}

export function sendError(res, { statusCode = 500, error = 'Internal server error', details = null } = {}) {
  const body = {
    success: false,
    error,
  };
  if (details) {
    body.details = details;
  }
  return res.status(statusCode).json(body);
}
