import { onCall } from 'firebase-functions/v2/https';
import type { DocumentReference } from 'firebase-admin/firestore';
import {
  adjustStockInput,
  approveCycleCountInput,
  putAwayInput,
  receiveInboundInput,
  submitCycleCountInput,
  type CycleCountStatus,
} from '../../shared/domain';
import { db, FieldValue } from '../../shared/firestore';
import { appError } from '../../shared/app-error';
import { mapDomainErrors } from '../../shared/map-domain-errors';
import { requireRoleWithIdentity } from '../../shared/roles';
import { auditData } from '../../shared/audit';
import { requireActiveLocation, requireActiveSku } from '../../shared/master-data';
import { DomainError } from '../../core/domain-error';
import { inventoryDocId, inventoryLocationDocId } from '../../inventory/ids';
import { requireInventoryActor } from './inventory-context';

const STAFF_ROLES = ['WAREHOUSE_STAFF', 'WAREHOUSE_MANAGER'] as const;
const MANAGER_ROLES = ['WAREHOUSE_MANAGER'] as const;

function requestId(request: Parameters<typeof requireRoleWithIdentity>[0]): string | undefined {
  const value = request.rawRequest?.headers?.['x-request-id'];
  return typeof value === 'string' ? value : undefined;
}

/**
 * E-UC1: receive goods from a supplier into a company-owned inventory pool.
 * Increases company onHand and the receiving-dock bin balance.
 */
export const receiveInbound = onCall({ region: 'asia-east1' }, async (request) => {
  const parsed = receiveInboundInput.safeParse(request.data);
  if (!parsed.success) throw appError('VALIDATION_ERROR', { issues: parsed.error.issues });
  const input = parsed.data;
  const actor = await requireInventoryActor(request, {
    staffRoles: STAFF_ROLES,
    inputCompanyId: input.companyId,
  });

  return mapDomainErrors(async () =>
    db.runTransaction(async (tx) => {
      const receiptRef = db.doc(`inboundReceipts/${input.receiptNo}`);
      const receiptSnap = await tx.get(receiptRef);
      if (receiptSnap.exists) {
        const sameReceipt =
          receiptSnap.get('companyId') === actor.companyId &&
          receiptSnap.get('skuId') === input.skuId &&
          Number(receiptSnap.get('qty') ?? 0) === input.qty;
        if (!sameReceipt) {
          throw new DomainError('IDEMPOTENCY_KEY_REUSED', { receiptNo: input.receiptNo });
        }
        return {
          data: {
            receiptNo: input.receiptNo,
            companyId: actor.companyId,
            skuId: input.skuId,
            qty: input.qty,
            locationCode: String(receiptSnap.get('locationCode') ?? 'RECEIVING'),
            idempotent: true,
          },
        };
      }

      await requireActiveSku(tx, input.skuId);
      const locationCode = input.locationCode ?? 'RECEIVING';
      await requireActiveLocation(tx, locationCode);
      const inventoryRef = db.doc(
        `inventory/${inventoryDocId(actor.companyId, input.skuId)}`,
      );
      const inventorySnap = await tx.get(inventoryRef);
      const onHand = inventorySnap.exists ? Number(inventorySnap.get('onHand') ?? 0) : 0;
      const reserved = inventorySnap.exists ? Number(inventorySnap.get('reserved') ?? 0) : 0;

      const locationRef = db.doc(
        `inventoryLocations/${inventoryLocationDocId(
          actor.companyId,
          input.skuId,
          locationCode,
        )}`,
      );
      const locationSnap = await tx.get(locationRef);
      const beforeLocationQty = locationSnap.exists
        ? Number(locationSnap.get('qty') ?? 0)
        : 0;

      const afterOnHand = onHand + input.qty;
      tx.set(
        inventoryRef,
        {
          companyId: actor.companyId,
          skuId: input.skuId,
          onHand: afterOnHand,
          reserved,
          available: afterOnHand - reserved,
          updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true },
      );
      tx.set(
        locationRef,
        {
          companyId: actor.companyId,
          skuId: input.skuId,
          locationCode,
          qty: beforeLocationQty + input.qty,
          updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true },
      );
      tx.create(receiptRef, {
        receiptNo: input.receiptNo,
        companyId: actor.companyId,
        companyName: actor.companyName,
        skuId: input.skuId,
        qty: input.qty,
        putAwayQty: 0,
        supplierName: input.supplierName ?? null,
        locationCode,
        status: 'RECEIVED',
        note: input.note ?? null,
        receivedBy: actor.uid,
        receivedAt: FieldValue.serverTimestamp(),
      });
      tx.create(db.collection('stockMovements').doc(), {
        companyId: actor.companyId,
        skuId: input.skuId,
        type: 'INBOUND',
        qty: input.qty,
        refType: 'inboundReceipt',
        refId: input.receiptNo,
        before: { onHand, reserved, locationQty: beforeLocationQty },
        after: {
          onHand: afterOnHand,
          reserved,
          locationQty: beforeLocationQty + input.qty,
        },
        createdAt: FieldValue.serverTimestamp(),
      });
      tx.create(
        db.collection('auditLogs').doc(),
        auditData({
          actorUid: actor.uid,
          actorRole: actor.role,
          action: 'INBOUND_RECEIVED',
          entityType: 'inboundReceipt',
          entityId: input.receiptNo,
          after: {
            companyId: actor.companyId,
            skuId: input.skuId,
            qty: input.qty,
            locationCode,
          },
          requestId: requestId(request),
        }),
      );

      return {
        data: {
          receiptNo: input.receiptNo,
          companyId: actor.companyId,
          skuId: input.skuId,
          qty: input.qty,
          locationCode,
          onHand: afterOnHand,
          idempotent: false,
        },
      };
    }),
  );
});

/** E-UC2: move received company goods from the dock to a storage location. */
export const putAway = onCall({ region: 'asia-east1' }, async (request) => {
  const parsed = putAwayInput.safeParse(request.data);
  if (!parsed.success) throw appError('VALIDATION_ERROR', { issues: parsed.error.issues });
  const input = parsed.data;

  const receiptPreview = await db.doc(`inboundReceipts/${input.receiptNo}`).get();
  if (!receiptPreview.exists) {
    throw new DomainError('NOT_FOUND', { receiptNo: input.receiptNo });
  }
  const receiptCompanyId = String(receiptPreview.get('companyId') ?? '');
  if (!receiptCompanyId) {
    throw new DomainError('INVALID_STATE', {
      reason: 'RECEIPT_COMPANY_MISSING',
      receiptNo: input.receiptNo,
    });
  }
  const actor = await requireInventoryActor(request, {
    staffRoles: STAFF_ROLES,
    expectedCompanyId: receiptCompanyId,
  });

  return mapDomainErrors(async () =>
    db.runTransaction(async (tx) => {
      const receiptRef = db.doc(`inboundReceipts/${input.receiptNo}`);
      const receiptSnap = await tx.get(receiptRef);
      if (!receiptSnap.exists) {
        throw new DomainError('NOT_FOUND', { receiptNo: input.receiptNo });
      }
      if (receiptSnap.get('companyId') !== actor.companyId) {
        throw new DomainError('FORBIDDEN', { reason: 'COMPANY_MISMATCH' });
      }
      if (receiptSnap.get('skuId') !== input.skuId) {
        throw new DomainError('VALIDATION_ERROR', {
          message: '收貨單的 SKU 與輸入不符',
          receiptNo: input.receiptNo,
        });
      }

      const receivedQty = Number(receiptSnap.get('qty') ?? 0);
      const beforePutAwayQty = Number(receiptSnap.get('putAwayQty') ?? 0);
      const remaining = receivedQty - beforePutAwayQty;
      if (input.qty > remaining) {
        throw new DomainError('VALIDATION_ERROR', {
          message: '上架數量超過收貨單剩餘數量',
          remaining,
          qty: input.qty,
        });
      }

      await requireActiveSku(tx, input.skuId);
      await requireActiveLocation(tx, input.toLocationCode);

      const fromLocation = String(receiptSnap.get('locationCode') ?? 'RECEIVING');
      if (fromLocation === input.toLocationCode) {
        throw new DomainError('VALIDATION_ERROR', {
          message: '上架目標庫位不可與來源庫位相同',
        });
      }

      const inventoryRef = db.doc(
        `inventory/${inventoryDocId(actor.companyId, input.skuId)}`,
      );
      const inventorySnap = await tx.get(inventoryRef);
      if (!inventorySnap.exists) {
        throw new DomainError('NOT_FOUND', {
          companyId: actor.companyId,
          skuId: input.skuId,
        });
      }

      const fromRef = db.doc(
        `inventoryLocations/${inventoryLocationDocId(
          actor.companyId,
          input.skuId,
          fromLocation,
        )}`,
      );
      const fromSnap = await tx.get(fromRef);
      const beforeFromQty = fromSnap.exists ? Number(fromSnap.get('qty') ?? 0) : 0;
      if (beforeFromQty < input.qty) {
        throw new DomainError('INSUFFICIENT_AVAILABLE_STOCK', {
          skuId: input.skuId,
          locationCode: fromLocation,
          locationQty: beforeFromQty,
          required: input.qty,
        });
      }

      const toRef = db.doc(
        `inventoryLocations/${inventoryLocationDocId(
          actor.companyId,
          input.skuId,
          input.toLocationCode,
        )}`,
      );
      const toSnap = await tx.get(toRef);
      const beforeToQty = toSnap.exists ? Number(toSnap.get('qty') ?? 0) : 0;

      const afterPutAwayQty = beforePutAwayQty + input.qty;
      tx.update(receiptRef, {
        putAwayQty: afterPutAwayQty,
        status: afterPutAwayQty === receivedQty ? 'PUT_AWAY' : 'RECEIVED',
      });
      tx.update(fromRef, {
        qty: beforeFromQty - input.qty,
        updatedAt: FieldValue.serverTimestamp(),
      });
      tx.set(
        toRef,
        {
          companyId: actor.companyId,
          skuId: input.skuId,
          locationCode: input.toLocationCode,
          qty: beforeToQty + input.qty,
          updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true },
      );
      tx.create(db.collection('stockMovements').doc(), {
        companyId: actor.companyId,
        skuId: input.skuId,
        type: 'PUT_AWAY',
        qty: input.qty,
        refType: 'inboundReceipt',
        refId: input.receiptNo,
        before: { locationQty: beforeFromQty },
        after: { locationQty: beforeFromQty - input.qty },
        metadata: { fromLocation, toLocation: input.toLocationCode },
        createdAt: FieldValue.serverTimestamp(),
      });
      tx.create(
        db.collection('auditLogs').doc(),
        auditData({
          actorUid: actor.uid,
          actorRole: actor.role,
          action: 'PUT_AWAY',
          entityType: 'inboundReceipt',
          entityId: input.receiptNo,
          after: {
            companyId: actor.companyId,
            skuId: input.skuId,
            qty: input.qty,
            fromLocation,
            toLocation: input.toLocationCode,
          },
          requestId: requestId(request),
        }),
      );

      return {
        data: {
          receiptNo: input.receiptNo,
          companyId: actor.companyId,
          skuId: input.skuId,
          qty: input.qty,
          fromLocation,
          toLocation: input.toLocationCode,
          remaining: receivedQty - afterPutAwayQty,
          status: afterPutAwayQty === receivedQty ? 'PUT_AWAY' : 'RECEIVED',
        },
      };
    }),
  );
});

/** E-UC3: submit a company cycle count for manager approval. */
export const submitCycleCount = onCall({ region: 'asia-east1' }, async (request) => {
  const parsed = submitCycleCountInput.safeParse(request.data);
  if (!parsed.success) throw appError('VALIDATION_ERROR', { issues: parsed.error.issues });
  const input = parsed.data;
  const actor = await requireInventoryActor(request, {
    staffRoles: STAFF_ROLES,
    inputCompanyId: input.companyId,
  });

  return mapDomainErrors(async () =>
    db.runTransaction(async (tx) => {
      const countRef = db.doc(`cycleCounts/${input.countId}`);
      const countSnap = await tx.get(countRef);
      if (countSnap.exists) {
        throw new DomainError('IDEMPOTENCY_KEY_REUSED', { countId: input.countId });
      }

      await requireActiveSku(tx, input.skuId);
      if (input.locationCode) await requireActiveLocation(tx, input.locationCode);

      const inventoryRef = db.doc(
        `inventory/${inventoryDocId(actor.companyId, input.skuId)}`,
      );
      const inventorySnap = await tx.get(inventoryRef);
      if (!inventorySnap.exists) {
        throw new DomainError('NOT_FOUND', {
          companyId: actor.companyId,
          skuId: input.skuId,
        });
      }

      let systemQty = Number(inventorySnap.get('onHand') ?? 0);
      if (input.locationCode) {
        const locationSnap = await tx.get(
          db.doc(
            `inventoryLocations/${inventoryLocationDocId(
              actor.companyId,
              input.skuId,
              input.locationCode,
            )}`,
          ),
        );
        if (!locationSnap.exists) {
          throw new DomainError('NOT_FOUND', {
            companyId: actor.companyId,
            skuId: input.skuId,
            locationCode: input.locationCode,
          });
        }
        systemQty = Number(locationSnap.get('qty') ?? 0);
      }

      const difference = input.countedQty - systemQty;
      tx.create(countRef, {
        countId: input.countId,
        companyId: actor.companyId,
        companyName: actor.companyName,
        skuId: input.skuId,
        locationCode: input.locationCode ?? null,
        systemQty,
        countedQty: input.countedQty,
        difference,
        status: 'PENDING' as CycleCountStatus,
        version: 1,
        countedBy: actor.uid,
        countedAt: FieldValue.serverTimestamp(),
        note: input.note ?? null,
      });
      tx.create(
        db.collection('auditLogs').doc(),
        auditData({
          actorUid: actor.uid,
          actorRole: actor.role,
          action: 'CYCLE_COUNT_SUBMITTED',
          entityType: 'cycleCount',
          entityId: input.countId,
          after: {
            companyId: actor.companyId,
            skuId: input.skuId,
            systemQty,
            countedQty: input.countedQty,
            difference,
          },
          requestId: requestId(request),
        }),
      );

      return {
        data: {
          countId: input.countId,
          companyId: actor.companyId,
          skuId: input.skuId,
          systemQty,
          countedQty: input.countedQty,
          difference,
          status: 'PENDING' as const,
          version: 1,
        },
      };
    }),
  );
});

/** E-UC3 (approval): manager approves or rejects a company cycle count. */
export const approveCycleCount = onCall({ region: 'asia-east1' }, async (request) => {
  const { uid, role } = requireRoleWithIdentity(request, 'WAREHOUSE_MANAGER');
  const parsed = approveCycleCountInput.safeParse(request.data);
  if (!parsed.success) throw appError('VALIDATION_ERROR', { issues: parsed.error.issues });
  const input = parsed.data;

  return mapDomainErrors(async () =>
    db.runTransaction(async (tx) => {
      const countRef = db.doc(`cycleCounts/${input.countId}`);
      const countSnap = await tx.get(countRef);
      if (!countSnap.exists) throw new DomainError('NOT_FOUND', { countId: input.countId });

      const count = countSnap.data() as {
        companyId?: string;
        skuId: string;
        locationCode: string | null;
        systemQty: number;
        countedQty: number;
        difference: number;
        status: CycleCountStatus;
        version: number;
        note?: string | null;
      };
      if (!count.companyId) {
        throw new DomainError('INVALID_STATE', {
          reason: 'COUNT_COMPANY_MISSING',
          countId: input.countId,
        });
      }
      if (count.version !== input.version) {
        throw new DomainError('VERSION_CONFLICT', { currentVersion: count.version });
      }
      if (count.status !== 'PENDING') {
        throw new DomainError('INVALID_STATE', { currentStatus: count.status });
      }

      const inventoryRef = db.doc(
        `inventory/${inventoryDocId(count.companyId, count.skuId)}`,
      );
      const inventorySnap = await tx.get(inventoryRef);
      if (!inventorySnap.exists) {
        throw new DomainError('NOT_FOUND', {
          companyId: count.companyId,
          skuId: count.skuId,
        });
      }
      const onHand = Number(inventorySnap.get('onHand') ?? 0);
      const reserved = Number(inventorySnap.get('reserved') ?? 0);

      let locationRef: DocumentReference | null = null;
      let locationQty = 0;
      if (count.locationCode) {
        locationRef = db.doc(
          `inventoryLocations/${inventoryLocationDocId(
            count.companyId,
            count.skuId,
            count.locationCode,
          )}`,
        );
        const locationSnap = await tx.get(locationRef);
        locationQty = locationSnap.exists ? Number(locationSnap.get('qty') ?? 0) : 0;
      }

      const nextVersion = count.version + 1;
      if (input.approve) {
        if (count.difference !== 0) {
          const afterOnHand = onHand + count.difference;
          if (afterOnHand < 0 || afterOnHand < reserved) {
            throw new DomainError('INSUFFICIENT_AVAILABLE_STOCK', {
              skuId: count.skuId,
              onHand,
              reserved,
              difference: count.difference,
              reason: afterOnHand < 0 ? 'ON_HAND_NEGATIVE' : 'AVAILABLE_NEGATIVE',
            });
          }
          tx.update(inventoryRef, {
            onHand: afterOnHand,
            available: afterOnHand - reserved,
            updatedAt: FieldValue.serverTimestamp(),
          });
          if (locationRef) {
            const afterLocationQty = locationQty + count.difference;
            if (afterLocationQty < 0) {
              throw new DomainError('INSUFFICIENT_AVAILABLE_STOCK', {
                skuId: count.skuId,
                locationCode: count.locationCode,
                locationQty,
                difference: count.difference,
              });
            }
            tx.update(locationRef, {
              qty: afterLocationQty,
              updatedAt: FieldValue.serverTimestamp(),
            });
          }
          tx.create(db.collection('stockMovements').doc(), {
            companyId: count.companyId,
            skuId: count.skuId,
            type: 'ADJUSTMENT',
            qty: count.difference,
            reason: 'SYSTEM_CORRECTION',
            refType: 'cycleCount',
            refId: input.countId,
            before: { onHand, reserved, locationQty },
            after: {
              onHand: onHand + count.difference,
              reserved,
              locationQty: locationQty + count.difference,
            },
            createdAt: FieldValue.serverTimestamp(),
          });
        }
        tx.update(countRef, {
          status: 'APPROVED' as CycleCountStatus,
          version: nextVersion,
          approvedBy: uid,
          approvedAt: FieldValue.serverTimestamp(),
          approvalNote: input.note ?? null,
        });
      } else {
        tx.update(countRef, {
          status: 'REJECTED' as CycleCountStatus,
          version: nextVersion,
          approvedBy: uid,
          approvedAt: FieldValue.serverTimestamp(),
          approvalNote: input.note ?? null,
        });
      }

      tx.create(
        db.collection('auditLogs').doc(),
        auditData({
          actorUid: uid,
          actorRole: role,
          action: input.approve ? 'CYCLE_COUNT_APPROVED' : 'CYCLE_COUNT_REJECTED',
          entityType: 'cycleCount',
          entityId: input.countId,
          before: { status: count.status, version: count.version },
          after: {
            status: input.approve ? 'APPROVED' : 'REJECTED',
            version: nextVersion,
            difference: count.difference,
            companyId: count.companyId,
          },
          requestId: requestId(request),
        }),
      );

      return {
        data: {
          countId: input.countId,
          companyId: count.companyId,
          status: input.approve ? ('APPROVED' as const) : ('REJECTED' as const),
          version: nextVersion,
          onHand: input.approve ? onHand + count.difference : onHand,
        },
      };
    }),
  );
});

/** E-UC4: company inventory adjustment (+/-) outside a cycle count. */
export const adjustStock = onCall({ region: 'asia-east1' }, async (request) => {
  const parsed = adjustStockInput.safeParse(request.data);
  if (!parsed.success) throw appError('VALIDATION_ERROR', { issues: parsed.error.issues });
  const input = parsed.data;
  const actor = await requireInventoryActor(request, {
    staffRoles: MANAGER_ROLES,
    inputCompanyId: input.companyId,
  });

  return mapDomainErrors(async () =>
    db.runTransaction(async (tx) => {
      const adjustmentRef = db.doc(`stockAdjustments/${input.adjustmentId}`);
      const adjustmentSnap = await tx.get(adjustmentRef);
      if (adjustmentSnap.exists) {
        const sameAdjustment =
          adjustmentSnap.get('companyId') === actor.companyId &&
          adjustmentSnap.get('skuId') === input.skuId &&
          Number(adjustmentSnap.get('qtyDelta') ?? 0) === input.qtyDelta;
        if (!sameAdjustment) {
          throw new DomainError('IDEMPOTENCY_KEY_REUSED', {
            adjustmentId: input.adjustmentId,
          });
        }
        return { data: adjustmentSnap.get('response') };
      }

      await requireActiveSku(tx, input.skuId);
      if (input.locationCode) await requireActiveLocation(tx, input.locationCode);

      const inventoryRef = db.doc(
        `inventory/${inventoryDocId(actor.companyId, input.skuId)}`,
      );
      const inventorySnap = await tx.get(inventoryRef);
      if (!inventorySnap.exists) {
        throw new DomainError('NOT_FOUND', {
          companyId: actor.companyId,
          skuId: input.skuId,
        });
      }
      const onHand = Number(inventorySnap.get('onHand') ?? 0);
      const reserved = Number(inventorySnap.get('reserved') ?? 0);
      const afterOnHand = onHand + input.qtyDelta;
      if (afterOnHand < 0 || afterOnHand < reserved) {
        throw new DomainError('INSUFFICIENT_AVAILABLE_STOCK', {
          skuId: input.skuId,
          onHand,
          reserved,
          qtyDelta: input.qtyDelta,
          reason: afterOnHand < 0 ? 'ON_HAND_NEGATIVE' : 'AVAILABLE_NEGATIVE',
        });
      }

      let locationRef: DocumentReference | null = null;
      let locationQty = 0;
      if (input.locationCode) {
        locationRef = db.doc(
          `inventoryLocations/${inventoryLocationDocId(
            actor.companyId,
            input.skuId,
            input.locationCode,
          )}`,
        );
        const locationSnap = await tx.get(locationRef);
        if (!locationSnap.exists) {
          throw new DomainError('NOT_FOUND', {
            companyId: actor.companyId,
            skuId: input.skuId,
            locationCode: input.locationCode,
          });
        }
        locationQty = Number(locationSnap.get('qty') ?? 0);
        if (locationQty + input.qtyDelta < 0) {
          throw new DomainError('INSUFFICIENT_AVAILABLE_STOCK', {
            skuId: input.skuId,
            locationCode: input.locationCode,
            locationQty,
            qtyDelta: input.qtyDelta,
          });
        }
      }

      tx.update(inventoryRef, {
        onHand: afterOnHand,
        available: afterOnHand - reserved,
        updatedAt: FieldValue.serverTimestamp(),
      });
      if (locationRef) {
        tx.update(locationRef, {
          qty: locationQty + input.qtyDelta,
          updatedAt: FieldValue.serverTimestamp(),
        });
      }
      tx.create(db.collection('stockMovements').doc(), {
        companyId: actor.companyId,
        skuId: input.skuId,
        type: 'ADJUSTMENT',
        qty: input.qtyDelta,
        reason: input.reason,
        refType: 'stockAdjustment',
        refId: input.adjustmentId,
        before: { onHand, reserved, locationQty },
        after: { onHand: afterOnHand, reserved, locationQty: locationQty + input.qtyDelta },
        note: input.note ?? null,
        createdAt: FieldValue.serverTimestamp(),
      });
      const response = {
        adjustmentId: input.adjustmentId,
        companyId: actor.companyId,
        skuId: input.skuId,
        qtyDelta: input.qtyDelta,
        onHand: afterOnHand,
      };
      tx.create(adjustmentRef, {
        adjustmentId: input.adjustmentId,
        companyId: actor.companyId,
        companyName: actor.companyName,
        skuId: input.skuId,
        qtyDelta: input.qtyDelta,
        reason: input.reason,
        locationCode: input.locationCode ?? null,
        note: input.note ?? null,
        beforeOnHand: onHand,
        afterOnHand,
        adjustedBy: actor.uid,
        createdAt: FieldValue.serverTimestamp(),
        response,
      });
      tx.create(
        db.collection('auditLogs').doc(),
        auditData({
          actorUid: actor.uid,
          actorRole: actor.role,
          action: 'STOCK_ADJUSTED',
          entityType: 'inventory',
          entityId: input.skuId,
          before: { onHand },
          after: {
            companyId: actor.companyId,
            onHand: afterOnHand,
            qtyDelta: input.qtyDelta,
            reason: input.reason,
          },
          requestId: requestId(request),
        }),
      );

      return { data: response };
    }),
  );
});
