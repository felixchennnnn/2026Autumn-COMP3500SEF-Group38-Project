import { canTransitionOrder, type OrderStatus } from '../shared/domain';
import { DomainError } from './domain-error';

export function assertOrderTransition(from: OrderStatus, to: OrderStatus): void {
  if (!canTransitionOrder(from, to)) {
    throw new DomainError('INVALID_STATE', { from, to });
  }
}
