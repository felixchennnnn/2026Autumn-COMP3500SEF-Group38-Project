import { onCall } from 'firebase-functions/v2/https';
import { upsertLocationInput, upsertSkuInput } from '../../shared/domain';
import { db, FieldValue } from '../../shared/firestore';
import { appError } from '../../shared/app-error';
import { mapDomainErrors } from '../../shared/map-domain-errors';
import { requireRoleWithIdentity } from '../../shared/roles';
import { auditData } from '../../shared/audit';
import { DomainError } from '../../core/domain-error';

function requestId(request: Parameters<typeof requireRoleWithIdentity>[0]): string | undefined {
  const value = request.rawRequest?.headers?.['x-request-id'];
  return typeof value === 'string' ? value : undefined;
}

/** Manager-only SKU master data upsert (create or update with version lock). */
export const upsertSku = onCall({ region: 'asia-east1' }, async (request) => {
  const { uid, role } = requireRoleWithIdentity(request, 'WAREHOUSE_MANAGER');
  const parsed = upsertSkuInput.safeParse(request.data);
  if (!parsed.success) throw appError('VALIDATION_ERROR', { issues: parsed.error.issues });
  const input = parsed.data;

  return mapDomainErrors(async () =>
    db.runTransaction(async (tx) => {
      const skuRef = db.doc(`skus/${input.skuId}`);
      const skuSnap = await tx.get(skuRef);
      const exists = skuSnap.exists;

      if (exists && input.version == null) {
        throw new DomainError('VALIDATION_ERROR', {
          message: '更新 SKU 時必須提供 version',
          skuId: input.skuId,
        });
      }
      if (exists && Number(skuSnap.get('version') ?? 1) !== input.version) {
        throw new DomainError('VERSION_CONFLICT', {
          currentVersion: Number(skuSnap.get('version') ?? 1),
        });
      }

      const oldBarcode = exists ? (skuSnap.get('barcode') as string | null) : null;
      const newBarcode = input.barcode?.trim() || null;
      if (newBarcode) {
        const keyRef = db.doc(`uniqueKeys/skuBarcode_${newBarcode}`);
        const keySnap = await tx.get(keyRef);
        if (keySnap.exists && keySnap.get('entityId') !== input.skuId) {
          throw new DomainError('VALIDATION_ERROR', {
            message: 'barcode 已被其他 SKU 使用',
            barcode: newBarcode,
          });
        }
        tx.set(
          keyRef,
          {
            type: 'skuBarcode',
            value: newBarcode,
            entityId: input.skuId,
            updatedAt: FieldValue.serverTimestamp(),
          },
          { merge: true },
        );
      }
      if (oldBarcode && oldBarcode !== newBarcode) {
        tx.delete(db.doc(`uniqueKeys/skuBarcode_${oldBarcode}`));
      }

      const nextVersion = exists ? input.version! + 1 : 1;
      const data = {
        skuId: input.skuId,
        name: input.name.trim(),
        barcode: newBarcode,
        uom: input.uom,
        weightKg: input.weightKg ?? null,
        lengthCm: input.lengthCm ?? null,
        widthCm: input.widthCm ?? null,
        heightCm: input.heightCm ?? null,
        reorderPoint: input.reorderPoint ?? null,
        active: input.active,
        version: nextVersion,
        updatedBy: uid,
        updatedAt: FieldValue.serverTimestamp(),
        ...(exists ? {} : { createdBy: uid, createdAt: FieldValue.serverTimestamp() }),
      };
      if (exists) tx.update(skuRef, data);
      else tx.create(skuRef, data);

      tx.create(
        db.collection('auditLogs').doc(),
        auditData({
          actorUid: uid,
          actorRole: role,
          action: exists ? 'SKU_UPDATED' : 'SKU_CREATED',
          entityType: 'sku',
          entityId: input.skuId,
          before: exists
            ? {
                name: skuSnap.get('name'),
                barcode: oldBarcode,
                active: skuSnap.get('active'),
                version: skuSnap.get('version'),
              }
            : null,
          after: { name: input.name, barcode: newBarcode, active: input.active, version: nextVersion },
          requestId: requestId(request),
        }),
      );

      return {
        data: {
          skuId: input.skuId,
          active: input.active,
          version: nextVersion,
        },
      };
    }),
  );
});

/** Manager-only location master data upsert (create or update with version lock). */
export const upsertLocation = onCall({ region: 'asia-east1' }, async (request) => {
  const { uid, role } = requireRoleWithIdentity(request, 'WAREHOUSE_MANAGER');
  const parsed = upsertLocationInput.safeParse(request.data);
  if (!parsed.success) throw appError('VALIDATION_ERROR', { issues: parsed.error.issues });
  const input = parsed.data;

  return mapDomainErrors(async () =>
    db.runTransaction(async (tx) => {
      const locationRef = db.doc(`locations/${input.locationCode}`);
      const locationSnap = await tx.get(locationRef);
      const exists = locationSnap.exists;

      if (exists && input.version == null) {
        throw new DomainError('VALIDATION_ERROR', {
          message: '更新庫位時必須提供 version',
          locationCode: input.locationCode,
        });
      }
      if (exists && Number(locationSnap.get('version') ?? 1) !== input.version) {
        throw new DomainError('VERSION_CONFLICT', {
          currentVersion: Number(locationSnap.get('version') ?? 1),
        });
      }

      const nextVersion = exists ? input.version! + 1 : 1;
      const data = {
        locationCode: input.locationCode,
        zone: input.zone.trim(),
        aisle: input.aisle?.trim() || null,
        capacity: input.capacity ?? null,
        active: input.active,
        version: nextVersion,
        updatedBy: uid,
        updatedAt: FieldValue.serverTimestamp(),
        ...(exists ? {} : { createdBy: uid, createdAt: FieldValue.serverTimestamp() }),
      };
      if (exists) tx.update(locationRef, data);
      else tx.create(locationRef, data);

      tx.create(
        db.collection('auditLogs').doc(),
        auditData({
          actorUid: uid,
          actorRole: role,
          action: exists ? 'LOCATION_UPDATED' : 'LOCATION_CREATED',
          entityType: 'location',
          entityId: input.locationCode,
          before: exists
            ? {
                zone: locationSnap.get('zone'),
                active: locationSnap.get('active'),
                version: locationSnap.get('version'),
              }
            : null,
          after: { zone: input.zone, active: input.active, version: nextVersion },
          requestId: requestId(request),
        }),
      );

      return {
        data: {
          locationCode: input.locationCode,
          active: input.active,
          version: nextVersion,
        },
      };
    }),
  );
});
