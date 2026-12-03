import type { CallableRequest } from 'firebase-functions/v2/https';
import type { Role } from '../../shared/domain';
import { db } from '../../shared/firestore';
import { appError } from '../../shared/app-error';
import { requireRoleWithIdentity } from '../../shared/roles';

export interface CompanyContext {
  uid: string;
  role: Role;
  email: string;
  companyId: string;
  companyName: string;
}

/**
 * Company portal authorization: the active role must be a company role and
 * the ID-token companyId must still match an active users/{uid} document.
 * This makes deactivating a company user take effect immediately.
 */
export async function requireCompanyContext(
  request: CallableRequest,
  ...roles: Role[]
): Promise<CompanyContext> {
  const { uid, role } = requireRoleWithIdentity(request, ...roles);
  const companyId =
    typeof request.auth?.token.companyId === 'string'
      ? request.auth.token.companyId
      : '';
  if (!companyId) {
    throw appError('FORBIDDEN', { reason: 'COMPANY_NOT_ASSIGNED' });
  }

  const userSnap = await db.doc(`users/${uid}`).get();
  if (
    !userSnap.exists ||
    userSnap.get('active') !== true ||
    userSnap.get('companyId') !== companyId
  ) {
    throw appError('FORBIDDEN', { reason: 'COMPANY_USER_INACTIVE' });
  }

  const email = String(request.auth?.token.email ?? '')
    .trim()
    .toLowerCase();
  const claimName =
    typeof request.auth?.token.companyName === 'string'
      ? request.auth.token.companyName
      : '';
  const companyName =
    claimName || String(userSnap.get('companyName') ?? companyId);

  return { uid, role, email, companyId, companyName };
}
