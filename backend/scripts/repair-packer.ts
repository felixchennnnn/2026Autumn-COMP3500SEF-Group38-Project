/**
 * Restore the demo Packer account to role PACKER.
 *
 * A role edit in Manager > User Access can leave the system without an active
 * PACKER. Company order creation then fails with NO_PACKER_AVAILABLE
 * (INVALID_STATE), and packer@wms.local appears as Company Staff. This script
 * repairs that one account in Auth claims + Firestore and nothing else.
 *
 * Emulator:
 *   npm run emulators
 *   npm run seed
 *   npm run repair:packer
 *
 * Real project (writes to wms-phase1-prod):
 *   npm run repair:packer:real
 *
 * The script refuses to touch a real project unless ALLOW_REAL_FIX=true.
 */
const useRealProject = process.env.ALLOW_REAL_FIX === 'true';
const hasExplicitEmulator = Boolean(process.env.FIRESTORE_EMULATOR_HOST);
process.env.GCLOUD_PROJECT ??= useRealProject ? 'wms-phase1-prod' : 'demo-wms';
if (!useRealProject) {
  process.env.FIRESTORE_EMULATOR_HOST ??= 'localhost:8080';
  process.env.FIREBASE_AUTH_EMULATOR_HOST ??= 'localhost:9099';
}

import { getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';

if (!useRealProject && !hasExplicitEmulator) {
  throw new Error(
    'Refusing to repair a real project. Use the emulator or set ALLOW_REAL_FIX=true.',
  );
}

const EMAIL = (process.argv[2] ?? 'packer@wms.local').trim().toLowerCase();
const ROLE = 'PACKER';

if (!getApps().length) initializeApp({ projectId: process.env.GCLOUD_PROJECT });
const db = getFirestore();
const auth = getAuth();

function rolesFrom(data: FirebaseFirestore.DocumentData | undefined): string[] {
  if (!data) return [];
  const values = Array.isArray(data.roles) ? data.roles : [data.role];
  return Array.isArray(values)
    ? values.filter((value): value is string => typeof value === 'string')
    : [];
}

function sameRoles(roles: string[]): boolean {
  return roles.length === 1 && roles[0] === ROLE;
}

async function main() {
  const allowedRef = db.doc(`allowedUsers/${EMAIL}`);
  const allowedSnap = await allowedRef.get();
  if (!allowedSnap.exists) {
    throw new Error(`allowedUsers/${EMAIL} does not exist`);
  }

  const authUser = await auth.getUserByEmail(EMAIL);
  const usersSnap = await db.collection('users').where('email', '==', EMAIL).get();
  const claims = (authUser.customClaims ?? {}) as Record<string, unknown>;

  const before = {
    allowed: {
      roles: rolesFrom(allowedSnap.data()),
      active: allowedSnap.get('active') === true,
      companyId: allowedSnap.get('companyId') ?? null,
    },
    claims: {
      role: claims.role ?? null,
      roles: claims.roles ?? null,
      companyId: claims.companyId ?? null,
    },
    users: usersSnap.docs.map((doc) => ({
      uid: doc.id,
      roles: rolesFrom(doc.data()),
      active: doc.get('active') === true,
      companyId: doc.get('companyId') ?? null,
    })),
  };
  console.log('Before:', JSON.stringify(before, null, 2));

  const clean =
    sameRoles(before.allowed.roles) &&
    before.allowed.active &&
    before.allowed.companyId === null &&
    before.claims.role === ROLE &&
    Array.isArray(before.claims.roles) &&
    sameRoles(before.claims.roles as string[]) &&
    before.claims.companyId === null &&
    before.users.every(
      (user) => sameRoles(user.roles) && user.active && user.companyId === null,
    ) &&
    usersSnap.docs.some((doc) => doc.id === authUser.uid);

  if (clean) {
    console.log(`${EMAIL} is already an active ${ROLE}; nothing to do.`);
    return;
  }

  const name = String(allowedSnap.get('name') ?? 'Demo Packer');
  const now = FieldValue.serverTimestamp();

  await allowedRef.set(
    {
      email: EMAIL,
      name,
      role: ROLE,
      roles: [ROLE],
      active: true,
      companyId: FieldValue.delete(),
      companyName: FieldValue.delete(),
      updatedAt: now,
    },
    { merge: true },
  );

  for (const doc of usersSnap.docs) {
    await doc.ref.set(
      {
        email: EMAIL,
        name,
        role: ROLE,
        roles: [ROLE],
        active: true,
        companyId: FieldValue.delete(),
        companyName: FieldValue.delete(),
        updatedAt: now,
      },
      { merge: true },
    );
  }

  // The account's users/{uid} document is keyed by UID, not email. Create or
  // update it explicitly when the email query did not find the Auth user.
  if (!usersSnap.docs.some((doc) => doc.id === authUser.uid)) {
    await db.doc(`users/${authUser.uid}`).set(
      {
        email: EMAIL,
        name,
        role: ROLE,
        roles: [ROLE],
        active: true,
        createdAt: now,
        updatedAt: now,
      },
      { merge: true },
    );
  }

  const nextClaims: Record<string, unknown> = {
    ...claims,
    role: ROLE,
    roles: [ROLE],
  };
  delete nextClaims.companyId;
  delete nextClaims.companyName;
  await auth.setCustomUserClaims(authUser.uid, nextClaims);
  // Force the next token refresh to pick up the repaired claims.
  await auth.revokeRefreshTokens(authUser.uid);

  await db.collection('auditLogs').add({
    actorUid: 'repair-packer-script',
    actorRole: 'SYSTEM',
    action: 'DEMO_PACKER_REPAIRED',
    entityType: 'allowedUser',
    entityId: EMAIL,
    before,
    after: { roles: [ROLE], active: true, companyId: null, uid: authUser.uid },
    requestId: null,
    createdAt: now,
  });

  const allowedAfter = await allowedRef.get();
  const authAfter = await auth.getUserByEmail(EMAIL);
  console.log(
    'After:',
    JSON.stringify(
      {
        allowed: {
          roles: rolesFrom(allowedAfter.data()),
          active: allowedAfter.get('active') === true,
          companyId: allowedAfter.get('companyId') ?? null,
        },
        claimsRole: authAfter.customClaims?.role ?? null,
        claimsRoles: authAfter.customClaims?.roles ?? null,
        claimsCompanyId: authAfter.customClaims?.companyId ?? null,
        note: 'Users must sign in again (or wait for token refresh) to get the new role.',
      },
      null,
      2,
    ),
  );
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
