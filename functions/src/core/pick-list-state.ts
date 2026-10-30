import { canTransitionPickList, type PickListStatus } from '../shared/domain';
import { DomainError } from './domain-error';

export function assertPickListTransition(
  from: PickListStatus,
  to: PickListStatus,
): void {
  if (!canTransitionPickList(from, to)) {
    throw new DomainError('INVALID_STATE', { from, to });
  }
}
