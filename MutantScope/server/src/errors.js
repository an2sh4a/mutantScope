export class AppError extends Error {
  constructor(status, code, message, details = undefined) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function errorHandler(error, req, res, _next) {
  const status = error.status || 500;
  const isExpected = status < 500;
  if (!isExpected) console.error(error);
  res.status(status).json({ error: {
    code: error.code || 'INTERNAL_ERROR',
    message: isExpected ? error.message : 'An unexpected server error occurred.',
    ...(error.details ? { details: error.details } : {}),
    requestId: req.id,
  } });
}
