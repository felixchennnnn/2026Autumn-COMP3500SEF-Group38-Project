import type { CallableRequest } from 'firebase-functions/v2/https';
import { isRole, type Role } from './domain';
import { appError } from './app-error';

export function getUid(request: CallableRequest): string {
  if (!request.auth) throw appError('UNAUTHORIZED');
  return request.auth.uid;
}

/**
 * Resolve every role granted to an allowedUsers document.
 * `roles[]` is the multi-role assignment; the legacy single `role` field is
 * still honoured so existing production records keep working.
 */
export function rolesFromAllowedUser(
  data: FirebaseFirestore.DocumentData | undefined,
): Role[] {
  if (!data) return [];
  const values = Array.isArray(data.roles) ? data.roles : [data.role];
  const roles: Role[] = [];
  for (const value of values) {
    if (isRole(value) && !roles.includes(value)) roles.push(value);
  }
  return roles;
}

/** Pick the role that stays active after login/refresh. */
export function resolveActiveRole(roles: Role[], currentClaim: unknown): Role | null {
  if (currentClaim && isRole(currentClaim) && roles.includes(currentClaim)) {
    return currentClaim;
  }
  return roles[0] ?? null;
}

export interface PackerRemovalInput {
  /** Roles on the allowedUsers document before the update. */
  previousRoles: Role[];
  /** Whether the account was active before the update. */
  previousActive: boolean;
  /** Roles submitted by the manager. */
  nextRoles: Role[];
  /** Whether the account stays active after the update. */
  nextActive: boolean;
  /** Active PACKER accounts other than the one being edited. */
  otherActivePackers: number;
}

/**
 * Company order creation assigns every new pick list to an active PACKER and
 * fails with NO_PACKER_AVAILABLE when none exists. Block the edit that would
 * remove the last active Packer instead of leaving the warehouse stuck.
 */
export function wouldRemoveLastActivePacker(input: PackerRemovalInput): boolean {
  const wasActivePacker =
    input.previousActive && input.previousRoles.includes('PACKER');
  const staysActivePacker = input.nextActive && input.nextRoles.includes('PACKER');
  return wasActivePacker && !staysActivePacker && input.otherActivePackers === 0;
}

export function requireRoleWithIdentity(
  request: CallableRequest,
  ...roles: Role[]
): { uid: string; role: Role } {
  const uid = getUid(request);
  const role = request.auth?.token.role as Role | undefined;
  if (!role || !roles.includes(role)) throw appError('FORBIDDEN');
  return { uid, role };
}

export function requireRole(request: CallableRequest, ...roles: Role[]): string {
  return requireRoleWithIdentity(request, ...roles).uid;
}
