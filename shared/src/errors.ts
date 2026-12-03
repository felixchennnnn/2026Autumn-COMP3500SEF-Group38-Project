export const ERROR_CODES = [
  'VALIDATION_ERROR',
  'UNAUTHORIZED',
  'FORBIDDEN',
  'NOT_FOUND',
  'INVALID_STATE',
  'VERSION_CONFLICT',
  'IDEMPOTENCY_KEY_REUSED',
  'INSUFFICIENT_AVAILABLE_STOCK',
  'PICK_QTY_EXCEEDED',
  'PACK_QTY_EXCEEDED',
  'PACKAGE_NOT_LABELED',
  'PACKAGE_ALREADY_DISPATCHED',
  'MULTI_ORDER_NOT_SUPPORTED',
  'PARTIAL_DISPATCH_NOT_SUPPORTED',
  'FLEET_CARRIER_MISMATCH',
  'HANDOVER_ALREADY_COMPLETED',
  'RATE_LIMITED',
  'INTERNAL_ERROR',
] as const;

export type ErrorCode = (typeof ERROR_CODES)[number];

export type HttpsErrorCode =
  | 'invalid-argument'
  | 'unauthenticated'
  | 'permission-denied'
  | 'not-found'
  | 'failed-precondition'
  | 'aborted'
  | 'already-exists'
  | 'resource-exhausted'
  | 'internal';

export const ERROR_HTTPS: Readonly<Record<ErrorCode, HttpsErrorCode>> = {
  VALIDATION_ERROR: 'invalid-argument',
  UNAUTHORIZED: 'unauthenticated',
  FORBIDDEN: 'permission-denied',
  NOT_FOUND: 'not-found',
  INVALID_STATE: 'failed-precondition',
  VERSION_CONFLICT: 'aborted',
  IDEMPOTENCY_KEY_REUSED: 'already-exists',
  INSUFFICIENT_AVAILABLE_STOCK: 'failed-precondition',
  PICK_QTY_EXCEEDED: 'failed-precondition',
  PACK_QTY_EXCEEDED: 'failed-precondition',
  PACKAGE_NOT_LABELED: 'failed-precondition',
  PACKAGE_ALREADY_DISPATCHED: 'already-exists',
  MULTI_ORDER_NOT_SUPPORTED: 'invalid-argument',
  PARTIAL_DISPATCH_NOT_SUPPORTED: 'invalid-argument',
  FLEET_CARRIER_MISMATCH: 'invalid-argument',
  HANDOVER_ALREADY_COMPLETED: 'already-exists',
  RATE_LIMITED: 'resource-exhausted',
  INTERNAL_ERROR: 'internal',
};

export const ERROR_HTTP: Readonly<Record<ErrorCode, number>> = {
  VALIDATION_ERROR: 400,
  UNAUTHORIZED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  INVALID_STATE: 409,
  VERSION_CONFLICT: 409,
  IDEMPOTENCY_KEY_REUSED: 409,
  INSUFFICIENT_AVAILABLE_STOCK: 409,
  PICK_QTY_EXCEEDED: 409,
  PACK_QTY_EXCEEDED: 409,
  PACKAGE_NOT_LABELED: 409,
  PACKAGE_ALREADY_DISPATCHED: 409,
  MULTI_ORDER_NOT_SUPPORTED: 400,
  PARTIAL_DISPATCH_NOT_SUPPORTED: 400,
  FLEET_CARRIER_MISMATCH: 400,
  HANDOVER_ALREADY_COMPLETED: 409,
  RATE_LIMITED: 429,
  INTERNAL_ERROR: 500,
};
