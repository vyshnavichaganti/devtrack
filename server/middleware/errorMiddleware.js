/**
 * Handle requests to undefined routes and forward a 404 error
 * to the centralized error handler.
 */
const notFound = (req, res, next) => {
  const error = new Error(`Route not found: ${req.originalUrl}`);
  error.statusCode = 404;
  next(error);
};

/**
 * Centralized Express error-handling middleware.
 * Formats errors into a consistent JSON shape and hides stack traces outside development.
 */
const errorHandler = (err, req, res, next) => {
  let statusCode =
    err.statusCode || err.status || (res.statusCode !== 200 ? res.statusCode : 500);
  let message = err.message || 'Internal Server Error';
  let errors = err.errors;

  // Map Mongoose validation and cast errors cleanly in case any bypass route validators
  if (err.name === 'CastError') {
    statusCode = 400;
    message = `Invalid ${err.path}: ${err.value}`;
  } else if (err.name === 'ValidationError' && err.errors && !Array.isArray(err.errors)) {
    statusCode = 400;
    errors = Object.values(err.errors).map((item) => item.message);
    message = errors[0] || 'Validation failed';
  } else if (err.code === 11000) {
    const dupFields = Object.keys(err.keyPattern || {});
    statusCode = 409;
    message =
      dupFields.length > 0
        ? `Duplicate value for unique field: ${dupFields.join(', ')}`
        : 'Duplicate value conflicts with an existing record';
  }

  const response = {
    success: false,
    message,
  };

  if (Array.isArray(errors) && errors.length > 0) {
    response.errors = errors;
  }

  if (process.env.NODE_ENV === 'development') {
    response.stack = err.stack;
  }

  res.status(statusCode).json(response);
};

module.exports = { notFound, errorHandler };
