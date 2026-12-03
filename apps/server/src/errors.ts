/** A rejected intent. `code` is stable and machine-readable; the client maps it to i18n text. */
export class GameError extends Error {
  constructor(
    readonly code: string,
    message?: string,
    readonly status = 409,
  ) {
    super(message ?? code);
  }
}

export const badRequest = (code: string, msg?: string) => new GameError(code, msg, 400);
export const notFound = (code: string, msg?: string) => new GameError(code, msg, 404);
export const unauthorized = (code = 'unauthorized', msg?: string) => new GameError(code, msg, 401);
