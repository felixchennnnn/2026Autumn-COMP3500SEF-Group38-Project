import { canTransitionPackage, type PackageStatus } from '../shared/domain';
import { DomainError } from './domain-error';

export function assertPackageTransition(from: PackageStatus, to: PackageStatus): void {
  if (!canTransitionPackage(from, to)) {
    throw new DomainError('INVALID_STATE', { from, to });
  }
}
