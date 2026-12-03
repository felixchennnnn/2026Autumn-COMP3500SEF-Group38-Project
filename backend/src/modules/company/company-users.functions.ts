import { onCall, type CallableRequest } from 'firebase-functions/v2/https';
import { getAuth } from 'firebase-admin/auth';
import {
  createCompanyUserInput,
  setCompanyUserActiveInput,
  type CompanyUserSummary,
  type Role,
} from '../../shared/domain';
import { db, FieldValue } from '../../shared/firestore';
import { appError } from '../../shared/app-error';
import { mapDomainErrors } from '../../shared/map-domain-errors';
import { auditData } from '../../shared/audit';
import { DomainError } from '../../core/domain-error';
import { requireCompanyContext } from './company-context';
import { toIso } from './company-shared';

function requestId(request: CallableRequest): string | undefined {
  const value = request.rawRequest?.headers?.['x-request-id'];
  return typeof value === 'string' ? value : undefined;
}

/** Company admin: list the sub-accounts that belong to this company. */
export const listCompanyUsers = onCall({ region: 'asia-east1' }, async (request) => {
  const context = await requireCompanyContext(request, 'COMPANY_ADMIN');

  const snap = await db
    .collection('users')
    .where('companyId', '==', context.companyId)
    .limit(200)
    .get();

  const users: CompanyUserSummary[] = snap.docs
    .map((doc) => ({
      uid: doc.id,
      email: String(doc.get('email') ?? ''),
      name: String(doc.get('name') ?? doc.get('email') ?? doc.id),
      role: String(doc.get('role') ?? 'COMPANY_STAFF') as Role,
      active: doc.get('active') === true,
      createdAt: toIso(doc.get('createdAt')),
    }))
    .sort((a, b) => {
      if (a.role !== b.role) return a.role.localeCompare(b.role);
      return a.email.localeCompare(b.email);
    });

  return { data: { users } };
});

/** Company admin: create a COMPANY_STAFF sub-account for the same company. */
export const createCompanyUser = onCall({ region: 'asia-east1' }, async (request) => {
  const context = await requireCompanyContext(request, 'COMPANY_ADMIN');
  const parsed = createCompanyUserInput.safeParse(request.data);
  if (!parsed.success) throw appError('VALIDATION_ERROR', { issues: parsed.error.issues });
  const input = parsed.data;
  const email = input.email.trim().toLowerCase();
  const name = input.name.trim();

  return mapDomainErrors(async () => {
    let existingAuth = false;
    try {
      await getAuth().getUserByEmail(email);
      existingAuth = true;
    } catch (error) {
      if ((error as { code?: string }).code !== 'auth/user-not-found') throw error;
    }
    const allowedRef = db.doc(`allowedUsers/${email}`);
    const allowedSnap = await allowedRef.get();
    if (existingAuth || allowedSnap.exists) {
      throw new DomainError('VALIDATION_ERROR', {
        message: '此 Email 已存在',
        email,
      });
    }

    const authUser = await getAuth().createUser({
      email,
      password: input.password,
      displayName: name,
      emailVerified: true,
    });

    try {
      await getAuth().setCustomUserClaims(authUser.uid, {
        role: 'COMPANY_STAFF',
        roles: ['COMPANY_STAFF'],
        companyId: context.companyId,
        companyName: context.companyName,
      });

      await allowedRef.set({
        email,
        name,
        role: 'COMPANY_STAFF',
        roles: ['COMPANY_STAFF'],
        companyId: context.companyId,
        companyName: context.companyName,
        active: true,
        createdBy: context.uid,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });

      const userRef = db.doc(`users/${authUser.uid}`);
      await userRef.set({
        email,
        name,
        role: 'COMPANY_STAFF',
        roles: ['COMPANY_STAFF'],
        companyId: context.companyId,
        companyName: context.companyName,
        active: true,
        createdBy: context.uid,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });

      await db.collection('auditLogs').add(
        auditData({
          actorUid: context.uid,
          actorRole: context.role,
          action: 'COMPANY_USER_CREATED',
          entityType: 'user',
          entityId: authUser.uid,
          after: { email, role: 'COMPANY_STAFF', companyId: context.companyId },
          requestId: requestId(request),
        }),
      );
    } catch (error) {
      // Avoid an orphaned Auth account when the Firestore writes fail.
      await getAuth()
        .deleteUser(authUser.uid)
        .catch(() => undefined);
      throw error;
    }

    return {
      data: {
        uid: authUser.uid,
        email,
        name,
        role: 'COMPANY_STAFF' as const,
        active: true,
      },
    };
  });
});

/** Company admin: enable/disable a COMPANY_STAFF sub-account. */
export const setCompanyUserActive = onCall({ region: 'asia-east1' }, async (request) => {
  const context = await requireCompanyContext(request, 'COMPANY_ADMIN');
  const parsed = setCompanyUserActiveInput.safeParse(request.data);
  if (!parsed.success) throw appError('VALIDATION_ERROR', { issues: parsed.error.issues });
  const input = parsed.data;

  return mapDomainErrors(async () => {
    const userRef = db.doc(`users/${input.uid}`);
    const userSnap = await userRef.get();
    if (!userSnap.exists) throw new DomainError('NOT_FOUND', { uid: input.uid });
    if (userSnap.get('companyId') !== context.companyId) {
      throw new DomainError('FORBIDDEN');
    }
    if (String(userSnap.get('role')) !== 'COMPANY_STAFF') {
      throw new DomainError('FORBIDDEN', { reason: 'ONLY_COMPANY_STAFF_CAN_BE_CHANGED' });
    }
    const email = String(userSnap.get('email') ?? '').toLowerCase();
    if (!email) throw new DomainError('INVALID_STATE', { reason: 'USER_EMAIL_MISSING' });

    await getAuth().updateUser(input.uid, { disabled: !input.active });
    if (!input.active) {
      await getAuth().revokeRefreshTokens(input.uid);
    }

    await userRef.set(
      { active: input.active, updatedAt: FieldValue.serverTimestamp() },
      { merge: true },
    );
    await db.doc(`allowedUsers/${email}`).set(
      { active: input.active, updatedAt: FieldValue.serverTimestamp() },
      { merge: true },
    );

    await db.collection('auditLogs').add(
      auditData({
        actorUid: context.uid,
        actorRole: context.role,
        action: input.active ? 'COMPANY_USER_ENABLED' : 'COMPANY_USER_DISABLED',
        entityType: 'user',
        entityId: input.uid,
        after: { email, active: input.active, companyId: context.companyId },
        requestId: requestId(request),
      }),
    );

    return { data: { uid: input.uid, active: input.active } };
  });
});
