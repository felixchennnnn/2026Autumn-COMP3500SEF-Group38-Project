import { HttpsError } from 'firebase-functions/v2/https';
import { ERROR_HTTPS, type ErrorCode } from './domain';

type HttpsCode = ConstructorParameters<typeof HttpsError>[0];

export function appError(
  code: ErrorCode,
  details: Record<string, unknown> = {},
): HttpsError {
  return new HttpsError(ERROR_HTTPS[code] as HttpsCode, code, { code, ...details });
}
