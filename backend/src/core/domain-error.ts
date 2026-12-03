import type { ErrorCode } from '../shared/domain';

/** Pure domain error; mapping to HttpsError happens at the callable boundary. */
export class DomainError extends Error {
  constructor(
    public readonly code: ErrorCode,
    public readonly details: Record<string, unknown> = {},
  ) {
    super(code);
    this.name = 'DomainError';
  }
}
