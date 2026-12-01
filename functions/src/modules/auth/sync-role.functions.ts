import { onCall } from 'firebase-functions/v2/https';
import { getAuth } from 'firebase-admin/auth';
import { db, FieldValue } from '../../shared/firestore';
import { appError } from '../../shared/app-error';
import { auditData } from '../../shared/audit';
import { selectRoleInput } from '../../shared/domain';
import { resolveActiveRole, rolesFromAllowedUser } from '../../shared/roles';

function companyFields(allowed: FirebaseFirestore.DocumentData): {
  companyId?: string;
  companyName?: string;
} {
  const rawId = allowed.companyId;
  const rawName = allowed.companyName;
  const companyId = typeof rawId === 'string' && rawId.trim() ? rawId.trim() : undefined;
  const companyName =
    typeof rawName === 'string' && rawName.trim() ? rawName.trim() : undefined;
  return { companyId, companyName };
}

function claimsWithCompany(
  base: Record<string, unknown>,
  companyId?: string,
  companyName?: string,
): Record<string, unknown> {
  const claims = { ...base };
  if (companyId) {
    claims.companyId = companyId;
    claims.companyName = companyName ?? companyId;
  } else {
    delete claims.companyId;
    delete claims.companyName;
  }
  return claims;
}

/**
 * Sign-in bootstrap: map the verified email to its allowed role set and set
 * custom claims. The active role is kept across reloads when it is still
 * allowed; otherwise the first assigned role becomes active.
 */
export const syncMyRole = onCall({ region: 'asia-east1' }, async (request) => {
  if (!request.auth?.token.email) throw appError('UNAUTHORIZED');
  const uid = request.auth.uid;
  const email = String(request.auth.token.email).toLowerCase();

  const allowedRef = db.doc(`allowedUsers/${email}`);
  const allowedState = await db.runTransaction(async (transaction) => {
    const snap = await transaction.get(allowedRef);
    if (snap.exists) {
      return { created: false, data: snap.data() ?? {} };
    }

    // Self-service customer onboarding: any verified email may create a
    // CUSTOMER account. Internal and company roles are never self-assigned;
    // they must be provisioned by a warehouse manager.
    if (request.auth?.token.email_verified !== true) {
      throw appError('FORBIDDEN', { reason: 'EMAIL_NOT_VERIFIED' });
    }
    const name = String(request.auth.token.name ?? email);
    const data: FirebaseFirestore.DocumentData = {
      email,
      name,
      role: 'CUSTOMER',
      roles: ['CUSTOMER'],
      active: true,
      selfProvisioned: true,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    };
    transaction.set(allowedRef, data);
    return { created: true, data };
  });

  if (allowedState.created) {
    const name = String(allowedState.data.name ?? email);
    const now = FieldValue.serverTimestamp();
    await db.doc(`users/${uid}`).set(
      {
        email,
        name,
        role: 'CUSTOMER',
        roles: ['CUSTOMER'],
        active: true,
        createdAt: now,
        updatedAt: now,
      },
      { merge: true },
    );
    await getAuth().setCustomUserClaims(uid, {
      role: 'CUSTOMER',
      roles: ['CUSTOMER'],
    });
    await db.collection('auditLogs').add(
      auditData({
        actorUid: uid,
        actorRole: 'CUSTOMER',
        action: 'ALLOWED_USER_SELF_PROVISIONED',
        entityType: 'allowedUser',
        entityId: email,
        after: {
          roles: ['CUSTOMER'],
          active: true,
          selfProvisioned: true,
          provider: request.auth?.token.firebase?.sign_in_provider ?? null,
        },
      }),
    );
    return {
      data: {
        role: 'CUSTOMER' as const,
        roles: ['CUSTOMER' as const],
        companyId: null,
        companyName: null,
      },
    };
  }

  if (allowedState.data.active !== true) {
    throw appError('FORBIDDEN', { reason: 'EMAIL_NOT_ALLOWED' });
  }

  const roles = rolesFromAllowedUser(allowedState.data);
  if (roles.length === 0) throw appError('FORBIDDEN', { reason: 'ROLE_NOT_ASSIGNED' });
  const { companyId, companyName } = companyFields(allowedState.data);

  const authUser = await getAuth().getUser(uid);
  const role = resolveActiveRole(roles, authUser.customClaims?.role);
  if (!role) throw appError('FORBIDDEN', { reason: 'ROLE_NOT_ASSIGNED' });

  // allowedUsers is the source of truth: refresh role/roles on every sync so
  // a changed assignment can never be masked by stale custom claims.
  await getAuth().setCustomUserClaims(
    uid,
    claimsWithCompany(
      { ...(authUser.customClaims ?? {}), role, roles },
      companyId,
      companyName,
    ),
  );

  const userRef = db.doc(`users/${uid}`);
  const existing = await userRef.get();
  await userRef.set(
    {
      email,
      name: String(allowedState.data.name ?? request.auth.token.name ?? email),
      role,
      roles,
      ...(companyId
        ? { companyId, companyName: companyName ?? companyId }
        : { companyId: FieldValue.delete(), companyName: FieldValue.delete() }),
      active: true,
      updatedAt: FieldValue.serverTimestamp(),
      ...(existing.exists ? {} : { createdAt: FieldValue.serverTimestamp() }),
    },
    { merge: true },
  );

  return {
    data: {
      role,
      roles,
      companyId: companyId ?? null,
      companyName: companyName ?? null,
    },
  };
});

/**
 * Multi-role login: switch the active role on the ID token. Only roles granted
 * in allowedUsers can be selected; the client must refresh its token after.
 */
export const selectMyRole = onCall({ region: 'asia-east1' }, async (request) => {
  if (!request.auth?.token.email) throw appError('UNAUTHORIZED');
  const uid = request.auth.uid;
  const email = String(request.auth.token.email).toLowerCase();

  const parsed = selectRoleInput.safeParse(request.data);
  if (!parsed.success) throw appError('VALIDATION_ERROR', { issues: parsed.error.issues });
  const requestedRole = parsed.data.role;

  const allowed = await db.doc(`allowedUsers/${email}`).get();
  if (!allowed.exists || allowed.get('active') !== true) {
    throw appError('FORBIDDEN', { reason: 'EMAIL_NOT_ALLOWED' });
  }
  const roles = rolesFromAllowedUser(allowed.data());
  if (!roles.includes(requestedRole)) {
    throw appError('FORBIDDEN', { reason: 'ROLE_NOT_ASSIGNED' });
  }
  const { companyId, companyName } = companyFields(allowed.data() ?? {});

  const authUser = await getAuth().getUser(uid);
  await getAuth().setCustomUserClaims(
    uid,
    claimsWithCompany(
      { ...(authUser.customClaims ?? {}), role: requestedRole, roles },
      companyId,
      companyName,
    ),
  );

  await db.doc(`users/${uid}`).set(
    {
      role: requestedRole,
      roles,
      ...(companyId
        ? { companyId, companyName: companyName ?? companyId }
        : { companyId: FieldValue.delete(), companyName: FieldValue.delete() }),
      updatedAt: FieldValue.serverTimestamp(),
    },
    { merge: true },
  );

  return {
    data: {
      role: requestedRole,
      roles,
      companyId: companyId ?? null,
      companyName: companyName ?? null,
    },
  };
});
