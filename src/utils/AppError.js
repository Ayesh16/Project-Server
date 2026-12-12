// An error we throw on purpose, with an HTTP status and a stable machine-readable
// code the frontend can rely on (e.g. 'EMAIL_TAKEN'), unlike the human message.
export default class AppError extends Error {
  constructor(statusCode, code, message, details) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}
