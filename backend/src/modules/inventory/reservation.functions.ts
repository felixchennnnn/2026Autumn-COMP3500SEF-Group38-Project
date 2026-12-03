import { onCall } from 'firebase-functions/v2/https';
import {
  reconcileInventoryInput,
  releaseReservationInput,
  reserveOrderInput,
  type OrderStatus,
} from '../../shared/domain';
import { db, FieldValue } from '../../shared/firestore';
import { appError } from '../../shared/app-error';
import { mapDomainErrors } from '../../shared/map-domain-errors';
import { requireRoleWithIdentity } from '../../shared/roles';
import { auditData } from '../../shared/audit';
import { DomainError } from '../../core/domain-error';
import { inventoryDocId } from '../../inventory/ids';

function requestId(request: Parameters<typeof requireRoleWithIdentity>[0]): string | undefined {
  const value = request.rawRequest?.headers?.['x-request-id'];
  return typeof value === 'string' ? value : undefined;
}

function parseReservationItems(raw: unknown): { skuId: string; qty: number }[] {
  if (!Array.isArray(raw) || raw.length === 0) {
    throw new DomainError('VALIDATION_ERROR', { message: '保留紀錄沒有品項' });
  }
  return (raw as { skuId?: unknown; qty?: unknown }[]).map((item) => {
    const skuId = String(item.skuId ?? '');
    const qty = Number(item.qty ?? 0);
    if (!skuId || !Number.isInteger(qty) || qty <= 0) {
      throw new DomainError('VALIDATION_ERROR', { message: '保留紀錄品項格式錯誤' });
    }
    return { skuId, qty };
  });
}

/** E-UC0: reserve stock for an order (idempotent by orderNo). */
export const reserveOrder = onCall({ region: 'asia-east1' }, async (request) => {
  const { uid, role } = requireRoleWithIdentity(request, 'WAREHOUSE_MANAGER');
  const parsed = reserveOrderInput.safeParse(request.data);
  if (!parsed.success) throw appError('VALIDATION_ERROR', { issues: parsed.error.issues });
  const input = parsed.data;

  return mapDomainErrors(async () =>
    db.runTransaction(async (tx) => {
      const reservationRef = db.doc(`reservations/${input.orderNo}`);
      const reservationSnap = await tx.get(reservationRef);
      if (reservationSnap.exists) {
        if (reservationSnap.get('status') === 'ACTIVE') {
          return {
            data: {
              orderNo: input.orderNo,
              status: 'ACTIVE' as const,
              items: parseReservationItems(reservationSnap.get('items')),
              idempotent: true,
            },
          };
        }
        throw new DomainError('INVALID_STATE', {
          reason: 'RESERVATION_EXISTS',
          orderNo: input.orderNo,
          status: reservationSnap.get('status'),
        });
      }

      const orderRef = db.doc(`orders/${input.orderNo}`);
      const orderSnap = await tx.get(orderRef);
      if (!orderSnap.exists) throw new DomainError('NOT_FOUND', { orderNo: input.orderNo });
      const orderStatus = orderSnap.get('status') as OrderStatus;
      if (!['CREATED', 'ALLOCATED', 'PICKING'].includes(orderStatus)) {
        throw new DomainError('INVALID_STATE', {
          currentStatus: orderStatus,
          reason: 'ORDER_NOT_RESERVABLE',
        });
      }
      const companyId =
        typeof orderSnap.get('companyId') === 'string'
          ? orderSnap.get('companyId')
          : '';
      if (!companyId) {
        throw new DomainError('INVALID_STATE', {
          reason: 'ORDER_COMPANY_MISSING',
          orderNo: input.orderNo,
        });
      }

      const orderItemsSnap = await tx.get(orderRef.collection('items'));
      if (orderItemsSnap.empty) {
        throw new DomainError('VALIDATION_ERROR', { message: '訂單沒有品項' });
      }

      const totals = new Map<string, number>();
      for (const doc of orderItemsSnap.docs) {
        const skuId = String(doc.get('skuId') ?? doc.id);
        const qty = Number(doc.get('requiredQty') ?? 0);
        if (!skuId || !Number.isInteger(qty) || qty < 0) {
          throw new DomainError('VALIDATION_ERROR', { message: '訂單品項格式錯誤', itemId: doc.id });
        }
        if (qty > 0) totals.set(skuId, (totals.get(skuId) ?? 0) + qty);
      }
      if (totals.size === 0) {
        throw new DomainError('VALIDATION_ERROR', { message: '訂單沒有可保留的數量' });
      }

      const plans: {
        skuId: string;
        qty: number;
        onHand: number;
        reserved: number;
      }[] = [];
      const shortages: { skuId: string; required: number; available: number }[] = [];

      for (const [skuId, qty] of totals) {
        const inventorySnap = await tx.get(
          db.doc(`inventory/${inventoryDocId(companyId, skuId)}`),
        );
        if (!inventorySnap.exists) {
          shortages.push({ skuId, required: qty, available: 0 });
          continue;
        }
        const onHand = Number(inventorySnap.get('onHand') ?? 0);
        const reserved = Number(inventorySnap.get('reserved') ?? 0);
        const available = onHand - reserved;
        if (available < qty) {
          shortages.push({ skuId, required: qty, available });
          continue;
        }
        plans.push({ skuId, qty, onHand, reserved });
      }

      if (shortages.length > 0) {
        throw new DomainError('INSUFFICIENT_AVAILABLE_STOCK', { shortages });
      }

      const items = Array.from(totals, ([skuId, qty]) => ({ skuId, qty }));
      for (const plan of plans) {
        const afterReserved = plan.reserved + plan.qty;
        tx.update(db.doc(`inventory/${inventoryDocId(companyId, plan.skuId)}`), {
          reserved: afterReserved,
          available: plan.onHand - afterReserved,
          updatedAt: FieldValue.serverTimestamp(),
        });
        tx.create(db.collection('stockMovements').doc(), {
          companyId,
          skuId: plan.skuId,
          type: 'RESERVATION',
          qty: plan.qty,
          refType: 'reservation',
          refId: input.orderNo,
          orderNo: input.orderNo,
          before: { onHand: plan.onHand, reserved: plan.reserved },
          after: { onHand: plan.onHand, reserved: afterReserved },
          createdAt: FieldValue.serverTimestamp(),
        });
      }

      tx.create(reservationRef, {
        orderNo: input.orderNo,
        companyId,
        status: 'ACTIVE',
        items,
        createdBy: uid,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });
      tx.create(
        db.collection('auditLogs').doc(),
        auditData({
          actorUid: uid,
          actorRole: role,
          action: 'RESERVATION_CREATED',
          entityType: 'reservation',
          entityId: input.orderNo,
          after: { items, companyId },
          requestId: requestId(request),
        }),
      );

      return {
        data: {
          orderNo: input.orderNo,
          companyId,
          status: 'ACTIVE' as const,
          items,
          idempotent: false,
        },
      };
    }),
  );
});

/** E-UC0 (release): release an ACTIVE reservation, e.g. before switching orders. */
export const releaseReservation = onCall({ region: 'asia-east1' }, async (request) => {
  const { uid, role } = requireRoleWithIdentity(request, 'WAREHOUSE_MANAGER');
  const parsed = releaseReservationInput.safeParse(request.data);
  if (!parsed.success) throw appError('VALIDATION_ERROR', { issues: parsed.error.issues });
  const input = parsed.data;

  return mapDomainErrors(async () =>
    db.runTransaction(async (tx) => {
      const reservationRef = db.doc(`reservations/${input.orderNo}`);
      const reservationSnap = await tx.get(reservationRef);
      if (!reservationSnap.exists) {
        throw new DomainError('NOT_FOUND', { orderNo: input.orderNo });
      }
      if (reservationSnap.get('status') === 'RELEASED') {
        return {
          data: {
            orderNo: input.orderNo,
            status: 'RELEASED' as const,
            idempotent: true,
          },
        };
      }
      if (reservationSnap.get('status') !== 'ACTIVE') {
        throw new DomainError('INVALID_STATE', {
          reason: 'RESERVATION_NOT_ACTIVE',
          orderNo: input.orderNo,
          status: reservationSnap.get('status'),
        });
      }
      const companyId =
        typeof reservationSnap.get('companyId') === 'string'
          ? reservationSnap.get('companyId')
          : '';
      if (!companyId) {
        throw new DomainError('INVALID_STATE', {
          reason: 'RESERVATION_COMPANY_MISSING',
          orderNo: input.orderNo,
        });
      }

      const items = parseReservationItems(reservationSnap.get('items'));
      const plans: {
        skuId: string;
        qty: number;
        onHand: number;
        reserved: number;
      }[] = [];
      for (const item of items) {
        const inventorySnap = await tx.get(
          db.doc(`inventory/${inventoryDocId(companyId, item.skuId)}`),
        );
        if (!inventorySnap.exists) {
          throw new DomainError('NOT_FOUND', {
            companyId,
            skuId: item.skuId,
            reason: 'INVENTORY_NOT_FOUND',
          });
        }
        plans.push({
          skuId: item.skuId,
          qty: item.qty,
          onHand: Number(inventorySnap.get('onHand') ?? 0),
          reserved: Number(inventorySnap.get('reserved') ?? 0),
        });
      }

      for (const plan of plans) {
        const afterReserved = Math.max(0, plan.reserved - plan.qty);
        tx.update(db.doc(`inventory/${inventoryDocId(companyId, plan.skuId)}`), {
          reserved: afterReserved,
          available: plan.onHand - afterReserved,
          updatedAt: FieldValue.serverTimestamp(),
        });
        tx.create(db.collection('stockMovements').doc(), {
          companyId,
          skuId: plan.skuId,
          type: 'RESERVATION_RELEASE',
          qty: plan.qty,
          refType: 'reservation',
          refId: input.orderNo,
          orderNo: input.orderNo,
          before: { onHand: plan.onHand, reserved: plan.reserved },
          after: { onHand: plan.onHand, reserved: afterReserved },
          createdAt: FieldValue.serverTimestamp(),
        });
      }

      tx.update(reservationRef, {
        status: 'RELEASED',
        reason: input.reason ?? null,
        releasedBy: uid,
        releasedAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });
      tx.create(
        db.collection('auditLogs').doc(),
        auditData({
          actorUid: uid,
          actorRole: role,
          action: 'RESERVATION_RELEASED',
          entityType: 'reservation',
          entityId: input.orderNo,
          after: { items, reason: input.reason ?? null, companyId },
          requestId: requestId(request),
        }),
      );

      return {
        data: {
          orderNo: input.orderNo,
          companyId,
          status: 'RELEASED' as const,
          idempotent: false,
        },
      };
    }),
  );
});

interface InventoryDiscrepancy {
  type: 'RESERVED_MISMATCH' | 'AVAILABLE_MISMATCH' | 'LOCATION_MISMATCH' | 'MISSING_INVENTORY';
  skuId: string;
  stored?: number;
  expected?: number;
  delta?: number;
  locationQty?: number;
  onHand?: number;
}

/**
 * E-UC0 (reconciliation): compare inventory counters with ACTIVE reservations
 * and bin balances. Bin/onHand mismatches are report-only; reserved/available
 * can be repaired with apply=true.
 */
export const reconcileInventory = onCall({ region: 'asia-east1' }, async (request) => {
  const { uid, role } = requireRoleWithIdentity(request, 'WAREHOUSE_MANAGER');
  const parsed = reconcileInventoryInput.safeParse(request.data ?? {});
  if (!parsed.success) throw appError('VALIDATION_ERROR', { issues: parsed.error.issues });
  const apply = parsed.data.apply ?? false;
  const companyId = (parsed.data.companyId ?? '').trim();
  if (!companyId) {
    throw appError('VALIDATION_ERROR', { message: '缺少貨主公司 companyId' });
  }

  return mapDomainErrors(async () =>
    db.runTransaction(async (tx) => {
      const inventorySnap = await tx.get(
        db.collection('inventory').where('companyId', '==', companyId),
      );
      const reservationsSnap = await tx.get(
        db.collection('reservations').where('companyId', '==', companyId),
      );
      const locationsSnap = await tx.get(
        db.collection('inventoryLocations').where('companyId', '==', companyId),
      );

      const expectedReserved = new Map<string, number>();
      for (const doc of reservationsSnap.docs) {
        if (doc.get('status') !== 'ACTIVE') continue;
        for (const item of parseReservationItems(doc.get('items'))) {
          expectedReserved.set(
            item.skuId,
            (expectedReserved.get(item.skuId) ?? 0) + item.qty,
          );
        }
      }

      const locationTotals = new Map<string, number>();
      for (const doc of locationsSnap.docs) {
        const skuId = String(doc.get('skuId') ?? '');
        if (!skuId) continue;
        locationTotals.set(
          skuId,
          (locationTotals.get(skuId) ?? 0) + Number(doc.get('qty') ?? 0),
        );
      }

      const inventoryBySku = new Map<string, { onHand: number; reserved: number; available: number }>();
      const discrepancies: InventoryDiscrepancy[] = [];
      const fixes: { skuId: string; reserved: number; available: number }[] = [];

      for (const doc of inventorySnap.docs) {
        const skuId = String(
          doc.get('skuId') ?? doc.id.split('__')[1] ?? doc.id,
        );
        const onHand = Number(doc.get('onHand') ?? 0);
        const reserved = Number(doc.get('reserved') ?? 0);
        const available = Number(doc.get('available') ?? 0);
        const expected = expectedReserved.get(skuId) ?? 0;
        inventoryBySku.set(skuId, { onHand, reserved, available });

        if (reserved !== expected) {
          discrepancies.push({
            type: 'RESERVED_MISMATCH',
            skuId,
            stored: reserved,
            expected,
            delta: expected - reserved,
          });
        }
        const expectedAvailable = onHand - expected;
        if (available !== expectedAvailable) {
          discrepancies.push({
            type: 'AVAILABLE_MISMATCH',
            skuId,
            stored: available,
            expected: expectedAvailable,
            delta: expectedAvailable - available,
          });
        }
        const locationQty = locationTotals.get(skuId);
        if (locationQty !== undefined && locationQty !== onHand) {
          discrepancies.push({
            type: 'LOCATION_MISMATCH',
            skuId,
            onHand,
            locationQty,
            delta: locationQty - onHand,
          });
        }
        if (reserved !== expected || available !== expectedAvailable) {
          fixes.push({ skuId, reserved: expected, available: expectedAvailable });
        }
      }

      for (const [skuId, expected] of expectedReserved) {
        if (!inventoryBySku.has(skuId)) {
          discrepancies.push({ type: 'MISSING_INVENTORY', skuId, expected });
        }
      }

      if (apply) {
        for (const fix of fixes) {
          tx.update(db.doc(`inventory/${inventoryDocId(companyId, fix.skuId)}`), {
            reserved: fix.reserved,
            available: fix.available,
            updatedAt: FieldValue.serverTimestamp(),
          });
        }
        if (fixes.length > 0) {
          tx.create(
            db.collection('auditLogs').doc(),
            auditData({
              actorUid: uid,
              actorRole: role,
              action: 'INVENTORY_RECONCILED',
              entityType: 'inventory',
              entityId: companyId,
              after: {
                companyId,
                fixed: fixes.length,
                discrepancies: discrepancies.length,
              },
              requestId: requestId(request),
            }),
          );
        }
      }

      return {
        data: {
          companyId,
          checked: inventorySnap.size,
          apply,
          fixed: apply ? fixes.length : 0,
          discrepancies,
        },
      };
    }),
  );
});
