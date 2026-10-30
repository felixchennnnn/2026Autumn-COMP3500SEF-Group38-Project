import { canTransitionDispatch, type DispatchStatus } from '../shared/domain';
import { DomainError } from './domain-error';

export function assertDispatchTransition(
  from: DispatchStatus,
  to: DispatchStatus,
): void {
  if (!canTransitionDispatch(from, to)) {
    throw new DomainError('INVALID_STATE', { from, to });
  }
}
