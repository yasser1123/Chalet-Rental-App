/** An error the app can explain to the person who caused it. `code` picks the message, see src/messages.js. */
export class AppError extends Error {
  constructor(code, details) {
    super(code);
    this.name = 'AppError';
    this.code = code;
    this.details = details;
  }
}
