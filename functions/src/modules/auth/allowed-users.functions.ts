import { onCall, type CallableRequest } from 'firebase-functions/v2/https';
import { getAuth } from 'firebase-admin/auth';
import {
  upsertAllowedUserInput,
  type AllowedUserSummary,
  type Role,
} from '../../shared/domain';
import { db, FieldValue } from '../../shared/firestore';
import { appError } from '../../shared/app-error';
import { auditData } from '../../shared/audit';
import {
  requireRoleWithIdentity,
  resolveActiveRole,
  rolesFromAllowedUser,
  wouldRemoveLastActivePacker,
} from '../../shared/roles';

function requestId(request: CallableRequest): string | undefined {
  const value = request.rawRequest?.headers?.['x-request-id'];
  return typeof value === 'string' ? value : undefined;
}

function toIso(value: unknown): string | null {
  if (!value) return null;
  if (typeof value === 'string') return value;
  if (typeof value === 'object' && value !== null && 'toDate' in value) {
    return (value as { toDate: () => Date }).toDate().toISOString();
  }
  if (value instanceof Date) return value.toISOString();
  return null;
}

function summary(email: string, data: FirebaseFirestore.DocumentData): AllowedUserSummary {
  const roles = rolesFromAllowedUser(data);
  const claimedRole = data.role;
  const role =
    typeof claimedRole === 'string' && roles.includes(claimedRole as Role)
      ? (claimedRole as Role)
      : roles[0] ?? null;
  const companyId = typeof data.companyId === 'string' && data.companyId.trim()
    ? data.companyId
    : null;
  const companyName = typeof data.companyName === 'string' && data.companyName.trim()
    ? data.companyName
    : null;
  return {
    email,
    name: String(data.name ?? email),
    role,
    roles,
    active: data.active === true,
    selfProvisioned: data.selfProvisioned === true,
    companyId,
    companyName,
    createdAt: toIso(data.createdAt),
    updatedAt: toIso(data.updatedAt),
  };
}

/** Manager: list every account that may sign in (allowedUsers collection). */
export const listAllowedUsers = onCall({ region: 'asia-east1' }, async (request) => {
  requireRoleWithIdentity(request, 'WAREHOUSE_MANAGER');
  const snap = await db.collection('allowedUsers').limit(500).get();
  const users = snap.docs
    .map((doc) => summary(doc.id, doc.data()))
    .sort((a, b) => a.email.localeCompare(b.email));
  return { data: { users } };
});

/**
 * Manager: create or update a Google / email account. The email is the
 * allowedUsers document id and must match the Google account exactly
 * (case-insensitive). Existing Auth users get their custom claims refreshed
 * immediately; new accounts are provisioned by syncMyRole on first sign-in.
 */
export const upsertAllowedUser = onCall({ region: 'asia-east1' }, async (request) => {
  const actor = requireRoleWithIdentity(request, 'WAREHOUSE_MANAGER');
  const parsed = upsertAllowedUserInput.safeParse(request.data);
  if (!parsed.success) {
    throw appError('VALIDATION_ERROR', { issues: parsed.error.issues });
  }

  const email = parsed.data.email.trim().toLowerCase();
  const name = parsed.data.name.trim();
  const roles = parsed.data.roles;
  const active = parsed.data.active;
  const companyId = parsed.data.companyId?.trim() || undefined;
  const callerEmail = String(request.auth?.token.email ?? '').toLowerCase();

  if (email === callerEmail && (!active || !roles.includes('WAREHOUSE_MANAGER'))) {
    throw appError('VALIDATION_ERROR', { reason: 'CANNOT_DEMOTE_SELF' });
  }

  let companyName: string | undefined;
  if (companyId) {
    const company = await db.doc(`companies/${companyId}`).get();
    if (!company.exists) {
      throw appError('NOT_FOUND', { entity: 'company', companyId });
    }
    companyName = String(company.get('name') ?? companyId);
  }

  const allowedRef = db.doc(`allowedUsers/${email}`);
  const previous = await allowedRef.get();
  const before = previous.exists
    ? {
        roles: rolesFromAllowedUser(previous.data()),
        active: previous.get('active') === true,
        companyId: previous.get('companyId') ?? null,
      }
    : null;

  // Company order creation auto-assigns a pick list to an active PACKER and
  // fails with NO_PACKER_AVAILABLE when none exists. Refuse to remove or
  // disable the last active Packer so the warehouse cannot be locked out.
  if (before) {
    const keepsPacker = active && roles.includes('PACKER');
    if (before.active && before.roles.includes('PACKER') && !keepsPacker) {
      const allUsers = await db.collection('allowedUsers').limit(500).get();
      const otherActivePackers = allUsers.docs.filter(
        (doc) =>
          doc.id !== email &&
          doc.get('active') === true &&
          rolesFromAllowedUser(doc.data()).includes('PACKER'),
      ).length;
      if (
        wouldRemoveLastActivePacker({
          previousRoles: before.roles,
          previousActive: true,
          nextRoles: roles,
          nextActive: active,
          otherActivePackers,
        })
      ) {
        throw appError('VALIDATION_ERROR', { reason: 'LAST_PACKER_ROLE' });
      }
    }
  }

  await allowedRef.set(
    {
      email,
      name,
      role: roles[0],
      roles,
      active,
      ...(companyId
        ? { companyId, companyName }
        : { companyId: FieldValue.delete(), companyName: FieldValue.delete() }),
      updatedAt: FieldValue.serverTimestamp(),
      ...(previous.exists
        ? {}
        : { createdAt: FieldValue.serverTimestamp(), createdBy: actor.uid }),
    },
    { merge: true },
  );

  // Keep existing Firebase Auth accounts and their claims in sync. Accounts
  // that have not signed in yet are provisioned by syncMyRole on first login.
  try {
    const authUser = await getAuth().getUserByEmail(email);
    const activeRole: Role =
      (email === callerEmail && roles.includes('WAREHOUSE_MANAGER')
        ? 'WAREHOUSE_MANAGER'
        : resolveActiveRole(roles, authUser.customClaims?.role)) ?? roles[0]!;

    if (active) {
      await getAuth().setCustomUserClaims(authUser.uid, {
        role: activeRole,
        roles,
        ...(companyId ? { companyId, companyName } : {}),
      });
      if (authUser.disabled) {
        await getAuth().updateUser(authUser.uid, { disabled: false });
      }
    } else {
      await getAuth().setCustomUserClaims(authUser.uid, {});
      await getAuth().updateUser(authUser.uid, { disabled: true });
      await getAuth().revokeRefreshTokens(authUser.uid);
    }

    const userRef = db.doc(`users/${authUser.uid}`);
    const existingUser = await userRef.get();
    await userRef.set(
      {
        email,
        name,
        role: activeRole,
        roles,
        active,
        ...(companyId
          ? { companyId, companyName }
          : { companyId: FieldValue.delete(), companyName: FieldValue.delete() }),
        updatedAt: FieldValue.serverTimestamp(),
        ...(existingUser.exists ? {} : { createdAt: FieldValue.serverTimestamp() }),
      },
      { merge: true },
    );
  } catch (error) {
    if ((error as { code?: string }).code !== 'auth/user-not-found') throw error;
  }

  await db.collection('auditLogs').add(
    auditData({
      actorUid: actor.uid,
      actorRole: actor.role,
      action: previous.exists ? 'ALLOWED_USER_UPDATED' : 'ALLOWED_USER_CREATED',
      entityType: 'allowedUser',
      entityId: email,
      before,
      after: { roles, active, companyId: companyId ?? null },
      requestId: requestId(request),
    }),
  );

  const fresh = await allowedRef.get();
  return { data: { user: summary(email, fresh.data() ?? {}) } };
});
