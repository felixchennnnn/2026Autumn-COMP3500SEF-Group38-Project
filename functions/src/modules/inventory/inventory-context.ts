import type { CallableRequest } from 'firebase-functions/v2/https';
import type { Role } from '../../shared/domain';
import { db } from '../../shared/firestore';
import { appError } from '../../shared/app-error';
import { requireRoleWithIdentity } from '../../shared/roles';
import { requireCompanyContext } from '../company/company-context';

export interface InventoryActor {
  uid: string;
  role: Role;
  companyId: string;
  companyName: string;
  kind: 'company' | 'staff';
}

interface InventoryActorOptions {
  staffRoles: readonly Role[];
  /** Company selected by warehouse staff for the operation. */
  inputCompanyId?: string;
  /** Company already derived from an existing document (receipt/count). */
  expectedCompanyId?: string;
}

/**
 * Resolve the inventory owner company for an operation.
 * Company roles are forced to their own claim company; warehouse staff must
 * select a company (or the company is derived from the document being edited).
 */
export async function requireInventoryActor(
  request: CallableRequest,
  options: InventoryActorOptions,
): Promise<InventoryActor> {
  const activeRole = request.auth?.token.role as Role | undefined;
  if (activeRole === 'COMPANY_ADMIN' || activeRole === 'COMPANY_STAFF') {
    const context = await requireCompanyContext(request, 'COMPANY_ADMIN', 'COMPANY_STAFF');
    if (
      options.expectedCompanyId &&
      options.expectedCompanyId !== context.companyId
    ) {
      throw appError('FORBIDDEN', { reason: 'COMPANY_MISMATCH' });
    }
    return { ...context, kind: 'company' };
  }

  const { uid, role } = requireRoleWithIdentity(request, ...options.staffRoles);
  const companyId = (
    options.inputCompanyId ??
    options.expectedCompanyId ??
    ''
  ).trim();
  if (!companyId) {
    throw appError('VALIDATION_ERROR', { message: '缺少貨主公司 companyId' });
  }
  const companySnap = await db.doc(`companies/${companyId}`).get();
  if (!companySnap.exists || companySnap.get('active') !== true) {
    throw appError('NOT_FOUND', { companyId });
  }
  return {
    uid,
    role,
    companyId,
    companyName: String(companySnap.get('name') ?? companyId),
    kind: 'staff',
  };
}
