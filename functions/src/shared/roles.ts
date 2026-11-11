import type { CallableRequest } from 'firebase-functions/v2/https';
import type { Role } from './domain';
import { appError } from './app-error';

export function getUid(request: CallableRequest): string {
  if (!request.auth) throw appError('UNAUTHORIZED');
  return request.auth.uid;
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
