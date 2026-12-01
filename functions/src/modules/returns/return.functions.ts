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
import { hashRequest } from '../../shared/idempotency';
import { requireActiveLocation } from '../../shared/master-data';
import { DomainError } from '../../core/domain-error';
import { assertDispatchTransition } from '../../core/dispatch-state';
import { assertOrderTransition } from '../../core/order-state';
import { inventoryDocId, inventoryLocationDocId } from '../../inventory/ids';

const RETURNABLE_DISPATCH_STATUSES: DispatchStatus[] = [
  'HANDED_OVER',
  'IN_TRANSIT',
  'AWAITING_PICKUP',
  'DELIVERED',
  'EXCEPTION',
  'RETURNED',
];
const RETURNABLE_ORDER_STATUSES: OrderStatus[] = ['DISPATCHED', 'DELIVERED', 'RETURNED'];

function requestId(request: Parameters<typeof requireRoleWithIdentity>[0]): string | undefined {
  const value = request.rawRequest?.headers?.['x-request-id'];
  return typeof value === 'string' ? value : undefined;
}

function addQty(map: Map<string, number>, skuId: string, qty: number): void {
  map.set(skuId, (map.get(skuId) ?? 0) + qty);
}

function parseReturnItems(raw: unknown): { skuId: string; qty: number }[] {
  if (!Array.isArray(raw) || raw.length === 0) {
    throw new DomainError('VALIDATION_ERROR', { message: '退貨紀錄沒有品項' });
  }
  return (raw as { skuId?: unknown; qty?: unknown }[]).map((item) => {
    const skuId = String(item.skuId ?? '');
    const qty = Number(item.qty ?? 0);
    if (!skuId || !Number.isInteger(qty) || qty <= 0) {
      throw new DomainError('VALIDATION_ERROR', { message: '退貨紀錄品項格式錯誤' });
    }
    return { skuId, qty };
  });
}

/**
 * Exception flow: return some or all dispatched quantities.
 *
 * Each call creates a deterministic `returns/{returnNo}` document. Cumulative
 * returned quantities are capped by the dispatched package contents. Dispatch
 * and order only move to RETURNED when every dispatched unit has been returned.
 */
export const createReturn = onCall({ region: 'asia-east1' }, async (request) => {
  const { uid, role } = requireRoleWithIdentity(request, 'WAREHOUSE_MANAGER');
  const parsed = createReturnInput.safeParse(request.data);
  if (!parsed.success) throw appError('VALIDATION_ERROR', { issues: parsed.error.issues });
  const input = parsed.data;

  return mapDomainErrors(async () =>
    db.runTransaction(async (tx) => {
      const requestHash = hashRequest(input);
      const returnRef = db.doc(`returns/${input.returnNo}`);
      const returnSnap = await tx.get(returnRef);
      if (returnSnap.exists) {
        if (returnSnap.get('requestHash') !== requestHash) {
          throw new DomainError('IDEMPOTENCY_KEY_REUSED', { returnNo: input.returnNo });
        }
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
      if (!RETURNABLE_DISPATCH_STATUSES.includes(dispatch.status)) {
        throw new DomainError('INVALID_STATE', {
          currentStatus: dispatch.status,
          reason: 'DISPATCH_NOT_RETURNABLE',
        });
      }

      const orderRef = db.doc(`orders/${dispatch.orderNo}`);
      const orderSnap = await tx.get(orderRef);
      if (!orderSnap.exists) throw new DomainError('NOT_FOUND', { orderNo: dispatch.orderNo });
      const orderStatus = orderSnap.get('status') as OrderStatus;
      if (!RETURNABLE_ORDER_STATUSES.includes(orderStatus)) {
        throw new DomainError('INVALID_STATE', {
          currentStatus: orderStatus,
          reason: 'ORDER_NOT_RETURNABLE',
        });
      }
      const companyId =
        (typeof orderSnap.get('companyId') === 'string'
          ? orderSnap.get('companyId')
          : null) ||
        (typeof dispatchSnap.get('companyId') === 'string'
          ? dispatchSnap.get('companyId')
          : '');
      if (!companyId) {
        throw new DomainError('INVALID_STATE', {
          reason: 'ORDER_COMPANY_MISSING',
          orderNo: dispatch.orderNo,
        });
      }

      await requireActiveLocation(tx, input.locationCode);

      const previousReturnsSnap = await tx.get(
        db.collection('returns').where('dispatchNo', '==', input.dispatchNo),
      );
      const returnedBySku = new Map<string, number>();
      for (const doc of previousReturnsSnap.docs) {
        for (const item of parseReturnItems(doc.get('items'))) {
          addQty(returnedBySku, item.skuId, item.qty);
        }
      }

      const packageLinksSnap = await tx.get(
        dispatchRef.collection('packages').where('active', '==', true),
      );
      if (packageLinksSnap.empty) {
        throw new DomainError('INVALID_STATE', {
          reason: 'NO_ACTIVE_PACKAGES',
          dispatchNo: input.dispatchNo,
        });
      }

      const dispatchedBySku = new Map<string, number>();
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
          addQty(dispatchedBySku, item.id, qty);
        }
      }
      if (dispatchedBySku.size === 0) {
        throw new DomainError('INVALID_STATE', {
          reason: 'NO_RETURN_ITEMS',
          dispatchNo: input.dispatchNo,
        });
      }

      const requestedBySku = new Map<string, number>();
      for (const item of input.items) {
        const dispatchedQty = dispatchedBySku.get(item.skuId);
        if (!dispatchedQty) {
          throw new DomainError('VALIDATION_ERROR', {
            message: '退貨 SKU 不在派送單中',
            skuId: item.skuId,
          });
        }
        const returnedQty = returnedBySku.get(item.skuId) ?? 0;
        const remaining = dispatchedQty - returnedQty;
        if (item.qty > remaining) {
          throw new DomainError('VALIDATION_ERROR', {
            message: '退貨數量超過未退數量',
            skuId: item.skuId,
            requested: item.qty,
            remaining,
          });
        }
        addQty(requestedBySku, item.skuId, item.qty);
      }

      const requestedItems = Array.from(requestedBySku, ([skuId, qty]) => ({ skuId, qty }));
      const totalDispatched = Array.from(dispatchedBySku.values()).reduce(
        (sum, qty) => sum + qty,
        0,
      );
      const totalReturnedBefore = Array.from(returnedBySku.values()).reduce(
        (sum, qty) => sum + qty,
        0,
      );
      const totalRequested = requestedItems.reduce((sum, item) => sum + item.qty, 0);
      const fullyReturned = totalReturnedBefore + totalRequested === totalDispatched;

      const inventoryPlans: {
        skuId: string;
        qty: number;
        onHand: number;
        reserved: number;
        locationQty: number;
        locationRef: DocumentReference;
      }[] = [];

      for (const item of requestedItems) {
        const inventoryRef = db.doc(`inventory/${inventoryDocId(companyId, item.skuId)}`);
        const inventorySnap = await tx.get(inventoryRef);
        if (!inventorySnap.exists) {
          throw new DomainError('NOT_FOUND', {
            companyId,
            skuId: item.skuId,
            reason: 'INVENTORY_NOT_FOUND',
          });
        }
        const locationRef = db.doc(
          `inventoryLocations/${inventoryLocationDocId(
            companyId,
            item.skuId,
            input.locationCode,
          )}`,
        );
        const locationSnap = await tx.get(locationRef);
        inventoryPlans.push({
          skuId: item.skuId,
          qty: item.qty,
          onHand: Number(inventorySnap.get('onHand') ?? 0),
          reserved: Number(inventorySnap.get('reserved') ?? 0),
          locationQty: locationSnap.exists ? Number(locationSnap.get('qty') ?? 0) : 0,
          locationRef,
        });
      }

      // ---- writes ----
      for (const plan of inventoryPlans) {
        const afterOnHand = plan.onHand + plan.qty;
        tx.update(db.doc(`inventory/${inventoryDocId(companyId, plan.skuId)}`), {
          onHand: afterOnHand,
          available: afterOnHand - plan.reserved,
          updatedAt: FieldValue.serverTimestamp(),
        });
        tx.set(
          plan.locationRef,
          {
            companyId,
            skuId: plan.skuId,
            locationCode: input.locationCode,
            qty: plan.locationQty + plan.qty,
            updatedAt: FieldValue.serverTimestamp(),
          },
          { merge: true },
        );
        tx.create(db.collection('stockMovements').doc(), {
          companyId,
          skuId: plan.skuId,
          type: 'RETURN',
          qty: plan.qty,
          refType: 'return',
          refId: input.returnNo,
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

      const remaining = Array.from(dispatchedBySku, ([skuId, qty]) => {
        const returned = (returnedBySku.get(skuId) ?? 0) + (requestedBySku.get(skuId) ?? 0);
        return { skuId, qty: Math.max(0, qty - returned) };
      }).filter((item) => item.qty > 0);

      const response = {
        returnNo: input.returnNo,
        dispatchNo: input.dispatchNo,
        orderNo: dispatch.orderNo,
        status: fullyReturned ? 'RETURNED' : dispatch.status,
        orderStatus: fullyReturned ? 'RETURNED' : orderStatus,
        fullyReturned,
        items: requestedItems,
        remaining,
      };

      tx.create(returnRef, {
        returnNo: input.returnNo,
        dispatchNo: input.dispatchNo,
        orderNo: dispatch.orderNo,
        companyId,
        locationCode: input.locationCode,
        items: requestedItems,
        reason: input.reason.trim(),
        note: input.note?.trim() || null,
        fullyReturned,
        returnedBy: uid,
        returnedAt: FieldValue.serverTimestamp(),
        requestHash,
        response,
      });

      tx.update(dispatchRef, {
        hasReturns: true,
        lastReturnAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
        ...(fullyReturned
          ? {
              status: 'RETURNED',
              returnedAt: FieldValue.serverTimestamp(),
              version: FieldValue.increment(1),
            }
          : {}),
      });
      if (fullyReturned) {
        if (dispatch.status !== 'RETURNED') {
          assertDispatchTransition(dispatch.status, 'RETURNED');
        }
        if (orderStatus !== 'RETURNED') {
          assertOrderTransition(orderStatus, 'RETURNED');
        }
        tx.update(orderRef, {
          status: 'RETURNED',
          version: FieldValue.increment(1),
          updatedAt: FieldValue.serverTimestamp(),
        });
      }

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
            dispatchStatus: fullyReturned ? 'RETURNED' : dispatch.status,
            orderStatus: fullyReturned ? 'RETURNED' : orderStatus,
            returnNo: input.returnNo,
            items: requestedItems,
            fullyReturned,
            reason: input.reason.trim(),
            companyId,
          },
          requestId: requestId(request),
        }),
      );

      return { data: response };
    }),
  );
});
