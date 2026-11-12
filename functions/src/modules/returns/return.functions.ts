import { onCall } from 'firebase-functions/v2/https';
import type { DocumentReference } from 'firebase-admin/firestore';
import {
  createReturnInput,
  type DispatchStatus,
  type OrderStatus,
} from '../../shared/domain';
import { db, FieldValue } from '../../shared/firestore';
import { appError } from '../../shared/app-error';
import { mapDomainErrors } from '../../shared/map-domain-errors';
import { requireRoleWithIdentity } from '../../shared/roles';
import { auditData } from '../../shared/audit';
import { requireActiveLocation } from '../../shared/master-data';
import { DomainError } from '../../core/domain-error';
import { assertDispatchTransition } from '../../core/dispatch-state';
import { assertOrderTransition } from '../../core/order-state';

function requestId(request: Parameters<typeof requireRoleWithIdentity>[0]): string | undefined {
  const value = request.rawRequest?.headers?.['x-request-id'];
  return typeof value === 'string' ? value : undefined;
}

/**
 * Exception flow: return every package of a handed-over dispatch back to stock.
 *
 * MVP scope: one full-dispatch return, deterministic by dispatchNo. Partial
 * returns are intentionally left for a later phase.
 */
export const createReturn = onCall({ region: 'asia-east1' }, async (request) => {
  const { uid, role } = requireRoleWithIdentity(request, 'WAREHOUSE_MANAGER');
  const parsed = createReturnInput.safeParse(request.data);
  if (!parsed.success) throw appError('VALIDATION_ERROR', { issues: parsed.error.issues });
  const input = parsed.data;

  return mapDomainErrors(async () =>
    db.runTransaction(async (tx) => {
      const returnRef = db.doc(`returns/${input.dispatchNo}`);
      const returnSnap = await tx.get(returnRef);
      if (returnSnap.exists) {
        return { data: returnSnap.get('response') };
      }

      const dispatchRef = db.doc(`dispatchOrders/${input.dispatchNo}`);
      const dispatchSnap = await tx.get(dispatchRef);
      if (!dispatchSnap.exists) {
        throw new DomainError('NOT_FOUND', { dispatchNo: input.dispatchNo });
      }
      const dispatch = dispatchSnap.data() as {
        orderNo: string;
        status: DispatchStatus;
        version: number;
      };
      assertDispatchTransition(dispatch.status, 'RETURNED');

      const orderRef = db.doc(`orders/${dispatch.orderNo}`);
      const orderSnap = await tx.get(orderRef);
      if (!orderSnap.exists) throw new DomainError('NOT_FOUND', { orderNo: dispatch.orderNo });
      const orderStatus = orderSnap.get('status') as OrderStatus;
      assertOrderTransition(orderStatus, 'RETURNED');

      const location = await requireActiveLocation(tx, input.locationCode);

      const packageLinksSnap = await tx.get(
        dispatchRef.collection('packages').where('active', '==', true),
      );
      if (packageLinksSnap.empty) {
        throw new DomainError('INVALID_STATE', {
          reason: 'NO_ACTIVE_PACKAGES',
          dispatchNo: input.dispatchNo,
        });
      }

      const totals = new Map<string, number>();
      for (const link of packageLinksSnap.docs) {
        const packageRef = db.doc(`packages/${link.id}`);
        const packageSnap = await tx.get(packageRef);
        if (!packageSnap.exists) throw new DomainError('NOT_FOUND', { packageNo: link.id });
        const itemSnaps = await tx.get(packageRef.collection('items'));
        for (const item of itemSnaps.docs) {
          const qty = Number(item.get('qty') ?? 0);
          if (!Number.isInteger(qty) || qty <= 0) {
            throw new DomainError('VALIDATION_ERROR', {
              message: '包裝品項數量錯誤',
              packageNo: link.id,
              orderItemId: item.id,
            });
          }
          totals.set(item.id, (totals.get(item.id) ?? 0) + qty);
        }
      }
      if (totals.size === 0) {
        throw new DomainError('INVALID_STATE', {
          reason: 'NO_RETURN_ITEMS',
          dispatchNo: input.dispatchNo,
        });
      }

      const inventoryPlans: {
        skuId: string;
        qty: number;
        onHand: number;
        reserved: number;
        locationQty: number;
        locationRef: DocumentReference;
      }[] = [];

      for (const [skuId, qty] of totals) {
        const inventoryRef = db.doc(`inventory/${skuId}`);
        const inventorySnap = await tx.get(inventoryRef);
        if (!inventorySnap.exists) {
          throw new DomainError('NOT_FOUND', { skuId, reason: 'INVENTORY_NOT_FOUND' });
        }
        const locationRef = db.doc(
          `inventoryLocations/${skuId}__${input.locationCode}`,
        );
        const locationSnap = await tx.get(locationRef);
        inventoryPlans.push({
          skuId,
          qty,
          onHand: Number(inventorySnap.get('onHand') ?? 0),
          reserved: Number(inventorySnap.get('reserved') ?? 0),
          locationQty: locationSnap.exists ? Number(locationSnap.get('qty') ?? 0) : 0,
          locationRef,
        });
      }

      // ---- writes ----
      for (const plan of inventoryPlans) {
        const afterOnHand = plan.onHand + plan.qty;
        tx.update(db.doc(`inventory/${plan.skuId}`), {
          onHand: afterOnHand,
          available: afterOnHand - plan.reserved,
          updatedAt: FieldValue.serverTimestamp(),
        });
        tx.set(
          plan.locationRef,
          {
            skuId: plan.skuId,
            locationCode: input.locationCode,
            qty: plan.locationQty + plan.qty,
            updatedAt: FieldValue.serverTimestamp(),
          },
          { merge: true },
        );
        tx.create(db.collection('stockMovements').doc(), {
          skuId: plan.skuId,
          type: 'RETURN',
          qty: plan.qty,
          refType: 'return',
          refId: input.dispatchNo,
          orderNo: dispatch.orderNo,
          before: {
            onHand: plan.onHand,
            reserved: plan.reserved,
            locationQty: plan.locationQty,
          },
          after: {
            onHand: afterOnHand,
            reserved: plan.reserved,
            locationQty: plan.locationQty + plan.qty,
          },
          note: input.reason.trim(),
          createdAt: FieldValue.serverTimestamp(),
        });
      }

      const response = {
        dispatchNo: input.dispatchNo,
        orderNo: dispatch.orderNo,
        status: 'RETURNED',
        orderStatus: 'RETURNED',
        locationCode: input.locationCode,
        items: Array.from(totals, ([skuId, qty]) => ({ skuId, qty })),
      };

      tx.create(returnRef, {
        returnNo: input.dispatchNo,
        dispatchNo: input.dispatchNo,
        orderNo: dispatch.orderNo,
        locationCode: input.locationCode,
        locationZone: location.zone,
        items: response.items,
        reason: input.reason.trim(),
        note: input.note?.trim() || null,
        returnedBy: uid,
        returnedAt: FieldValue.serverTimestamp(),
        response,
      });
      tx.update(dispatchRef, {
        status: 'RETURNED',
        returnedAt: FieldValue.serverTimestamp(),
        version: FieldValue.increment(1),
        updatedAt: FieldValue.serverTimestamp(),
      });
      tx.update(orderRef, {
        status: 'RETURNED',
        version: FieldValue.increment(1),
        updatedAt: FieldValue.serverTimestamp(),
      });
      tx.create(
        db.collection('auditLogs').doc(),
        auditData({
          actorUid: uid,
          actorRole: role,
          action: 'RETURN_CREATED',
          entityType: 'dispatchOrder',
          entityId: input.dispatchNo,
          before: { dispatchStatus: dispatch.status, orderStatus },
          after: {
            dispatchStatus: 'RETURNED',
            orderStatus: 'RETURNED',
            locationCode: input.locationCode,
            items: response.items,
            reason: input.reason.trim(),
          },
          requestId: requestId(request),
        }),
      );

      return { data: response };
    }),
  );
});
