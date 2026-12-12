import mongoose from 'mongoose';
import multer from 'multer';
import { ZodError } from 'zod';
import { IMAGE_RULES } from '../config/property.js';
import AppError from '../utils/AppError.js';

// Every error in the app ends up here, so all failures share ONE response shape:
//   { success: false, error: { code, message, details? } }
// The frontend can then handle errors in one place.

export function notFound(req, res, next) {
  next(new AppError(404, 'NOT_FOUND', `Route not found: ${req.method} ${req.originalUrl}`));
}

function toAppError(err) {
  if (err instanceof AppError) return err;

  // Request body failed our Zod schema.
  if (err instanceof ZodError) {
    const details = err.issues.map((i) => ({ field: i.path.join('.'), message: i.message }));
    return new AppError(400, 'VALIDATION_ERROR', 'Some fields are invalid.', details);
  }

  // Document failed a Mongoose schema rule (second line of defence after Zod).
  if (err instanceof mongoose.Error.ValidationError) {
    const details = Object.values(err.errors).map((e) => ({ field: e.path, message: e.message }));
    return new AppError(400, 'VALIDATION_ERROR', 'Some fields are invalid.', details);
  }

  // Malformed ObjectId, e.g. GET /properties/not-an-id.
  if (err instanceof mongoose.Error.CastError) {
    return new AppError(400, 'INVALID_ID', `Invalid ${err.path}.`);
  }

  // Optimistic concurrency: someone else saved this document after we loaded it.
  if (err instanceof mongoose.Error.VersionError) {
    return new AppError(409, 'CONFLICT', 'This record was changed by someone else. Reload and try again.');
  }

  // MongoDB unique index violation (e.g. two users with the same email).
  if (err.code === 11000) {
    const field = Object.keys(err.keyValue ?? {})[0] ?? 'field';
    return new AppError(409, 'DUPLICATE', `That ${field} is already in use.`, [{ field, message: 'Already in use' }]);
  }

  // Upload limits enforced by multer while it reads the request (middleware/upload.js).
  if (err instanceof multer.MulterError) {
    const byCode = {
      LIMIT_FILE_SIZE: ['FILE_TOO_LARGE', `Each image must be at most ${IMAGE_RULES.maxFileBytes / 1024 / 1024} MB.`],
      LIMIT_FILE_COUNT: ['TOO_MANY_FILES', `Upload at most ${IMAGE_RULES.maxFilesPerRequest} images at a time.`],
      LIMIT_UNEXPECTED_FILE: ['UNEXPECTED_FIELD', 'Send images in the form field "images".'],
    };
    const [code, message] = byCode[err.code] ?? ['UPLOAD_ERROR', err.message];
    return new AppError(400, code, message);
  }

  // Invalid JSON in the request body.
  if (err.type === 'entity.parse.failed') {
    return new AppError(400, 'INVALID_JSON', 'Request body is not valid JSON.');
  }

  return null; // unexpected → 500
}

// Express recognises an error handler by its 4 arguments.
// eslint-disable-next-line no-unused-vars
export function errorHandler(err, req, res, next) {
  const appErr = toAppError(err);

  if (!appErr) {
    // A bug, not a user mistake: log everything, but don't leak internals to the client.
    console.error(err);
    return res.status(500).json({ success: false, error: { code: 'INTERNAL', message: 'Something went wrong.' } });
  }

  const body = { code: appErr.code, message: appErr.message };
  if (appErr.details) body.details = appErr.details;
  res.status(appErr.statusCode).json({ success: false, error: body });
}
