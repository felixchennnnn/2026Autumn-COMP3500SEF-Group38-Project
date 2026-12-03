import { DomainError } from '../core/domain-error';

export function assertVersion(current: unknown, expected: number): asserts current is number {
  if (typeof current !== 'number' || current !== expected) {
    throw new DomainError('VERSION_CONFLICT', { currentVersion: current });
  }
}
