import { onCall } from 'firebase-functions/v2/https';
import { getAuth } from 'firebase-admin/auth';
import { db, FieldValue } from '../../shared/firestore';
import { appError } from '../../shared/app-error';
import type { Role } from '../../shared/domain';

/**
 * Google sign-in bootstrap: map the verified email to an allowed role and set
 * a custom claim. The client must refresh its ID token afterwards.
 */
export const syncMyRole = onCall({ region: 'asia-east1' }, async (request) => {
  if (!request.auth?.token.email) throw appError('UNAUTHORIZED');
  const uid = request.auth.uid;
  const email = String(request.auth.token.email).toLowerCase();

  const allowedRef = db.doc(`allowedUsers/${email}`);
  const allowed = await allowedRef.get();
  if (!allowed.exists || allowed.get('active') !== true) {
    throw appError('FORBIDDEN', { reason: 'EMAIL_NOT_ALLOWED' });
  }

  const role = allowed.get('role') as Role | undefined;
  if (!role) throw appError('FORBIDDEN', { reason: 'ROLE_NOT_ASSIGNED' });

  await getAuth().setCustomUserClaims(uid, { role });

  const userRef = db.doc(`users/${uid}`);
  const existing = await userRef.get();
  await userRef.set(
    {
      email,
      name: String(allowed.get('name') ?? request.auth.token.name ?? email),
      role,
      active: true,
      updatedAt: FieldValue.serverTimestamp(),
      ...(existing.exists ? {} : { createdAt: FieldValue.serverTimestamp() }),
    },
    { merge: true },
  );

  return { data: { role } };
});
