import type { Transaction } from 'firebase-admin/firestore';
import { FieldValue } from 'firebase-admin/firestore';
import { db } from '../shared/firestore';
import { DomainError } from '../core/domain-error';
import { inventoryDocId, inventoryLocationDocId } from './ids';
import type {
  ConsumeInput,
  ConsumeItemPlan,
  ConsumeLocationPlan,
  ConsumePlan,
  InventoryPort,
  ReservationReleasePlan,
} from './inventory.port';

/**
 * Company-owned inventory implementation (3PL model).
 *
 * Data model:
 *   inventory/{companyId}__{skuId}                       onHand / reserved / available
 *   inventoryLocations/{companyId}__{skuId}__{loc}       physical bin balance
 *   reservations/{orderNo}                                ACTIVE until handover consumes it
 *   stockMovements/{autoId}                               append-only audit trail
 *
 * Invariants:
 *   available = onHand - reserved >= 0
 *   sum(company inventoryLocations.qty) = company onHand
 */
export class FirestoreInventoryPort implements InventoryPort {
  async planConsume(tx: Transaction, input: ConsumeInput): Promise<ConsumePlan> {
    const totals = new Map<string, number>();
    for (const item of input.items) {
      if (!Number.isInteger(item.qty) || item.qty <= 0) {
        throw new DomainError('VALIDATION_ERROR', {
          message: '庫存扣減數量必須是正整數',
          skuId: item.skuId,
        });
      }
      totals.set(item.skuId, (totals.get(item.skuId) ?? 0) + item.qty);
    }

    const reservationRef = db.doc(`reservations/${input.orderNo}`);
    const reservationSnap = await tx.get(reservationRef);
    if (!reservationSnap.exists) {
      throw new DomainError('VALIDATION_ERROR', {
        message: '找不到訂單的庫存保留紀錄',
        orderNo: input.orderNo,
      });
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

    const rawReservationItems = reservationSnap.get('items');
    if (!Array.isArray(rawReservationItems) || rawReservationItems.length === 0) {
      throw new DomainError('VALIDATION_ERROR', {
        message: '庫存保留紀錄沒有品項',
        orderNo: input.orderNo,
      });
    }

    const reservedBySku = new Map<string, number>();
    for (const raw of rawReservationItems as { skuId?: unknown; qty?: unknown }[]) {
      const skuId = String(raw.skuId ?? '');
      const reservedQty = Number(raw.qty ?? 0);
      if (!skuId || !Number.isInteger(reservedQty) || reservedQty <= 0) {
        throw new DomainError('VALIDATION_ERROR', {
          message: '庫存保留紀錄品項格式錯誤',
          orderNo: input.orderNo,
        });
      }
      reservedBySku.set(skuId, (reservedBySku.get(skuId) ?? 0) + reservedQty);
    }

    // One company-scoped bin read covers every SKU in this handover.
    const locationSnap = await tx.get(
      db.collection('inventoryLocations').where('companyId', '==', companyId),
    );
    const locationsBySku = new Map<
      string,
      { locationCode: string; qty: number }[]
    >();
    for (const doc of locationSnap.docs) {
      const skuId = String(doc.get('skuId') ?? '');
      const qty = Number(doc.get('qty') ?? 0);
      const locationCode = String(doc.get('locationCode') ?? '');
      if (!skuId || !locationCode || qty <= 0) continue;
      const list = locationsBySku.get(skuId) ?? [];
      list.push({ locationCode, qty });
      locationsBySku.set(skuId, list);
    }

    const items: ConsumeItemPlan[] = [];
    const releases: ReservationReleasePlan[] = [];
    const shortages: {
      skuId: string;
      required: number;
      onHand: number;
      reserved: number;
      locationQty?: number;
    }[] = [];

    for (const [skuId, qty] of totals) {
      const snap = await tx.get(db.doc(`inventory/${inventoryDocId(companyId, skuId)}`));
      const onHand = snap.exists ? Number(snap.get('onHand') ?? 0) : 0;
      const reserved = snap.exists ? Number(snap.get('reserved') ?? 0) : 0;
      const reservedQty = reservedBySku.get(skuId) ?? 0;
      if (!snap.exists || onHand < qty || reserved < reservedQty) {
        shortages.push({ skuId, required: qty, onHand, reserved });
        continue;
      }

      const locationDocs = (locationsBySku.get(skuId) ?? []).sort((a, b) =>
        a.locationCode.localeCompare(b.locationCode),
      );
      const locations: ConsumeLocationPlan[] = [];
      if (locationDocs.length > 0) {
        const locationQty = locationDocs.reduce((sum, doc) => sum + doc.qty, 0);
        if (locationQty < qty) {
          shortages.push({ skuId, required: qty, onHand, reserved, locationQty });
          continue;
        }
        let remaining = qty;
        for (const location of locationDocs) {
          if (remaining === 0) break;
          const take = Math.min(remaining, location.qty);
          locations.push({
            locationCode: location.locationCode,
            qty: take,
            beforeQty: location.qty,
          });
          remaining -= take;
        }
      }

      items.push({
        skuId,
        qty,
        reservedQty,
        beforeOnHand: onHand,
        beforeReserved: reserved,
        locations,
      });
    }

    if (shortages.length > 0) {
      throw new DomainError('INSUFFICIENT_AVAILABLE_STOCK', { shortages });
    }

    // Reserved SKUs that are entirely short-picked still need to be released.
    for (const [skuId, reservedQty] of reservedBySku) {
      if (totals.has(skuId)) continue;
      const snap = await tx.get(db.doc(`inventory/${inventoryDocId(companyId, skuId)}`));
      if (!snap.exists) {
        throw new DomainError('NOT_FOUND', { skuId, reason: 'INVENTORY_NOT_FOUND' });
      }
      const onHand = Number(snap.get('onHand') ?? 0);
      const reserved = Number(snap.get('reserved') ?? 0);
      if (reserved < reservedQty) {
        throw new DomainError('INVALID_STATE', {
          reason: 'RESERVATION_MISMATCH',
          orderNo: input.orderNo,
          skuId,
          reserved,
          reservedQty,
        });
      }
      releases.push({ skuId, qty: reservedQty, beforeOnHand: onHand, beforeReserved: reserved });
    }

    return {
      _brand: 'ConsumePlan',
      dispatchNo: input.dispatchNo,
      orderNo: input.orderNo,
      companyId,
      items,
      releases,
    };
  }

  applyConsume(tx: Transaction, plan: ConsumePlan): void {
    for (const item of plan.items) {
      const afterOnHand = item.beforeOnHand - item.qty;
      const afterReserved = item.beforeReserved - item.reservedQty;
      tx.update(db.doc(`inventory/${inventoryDocId(plan.companyId, item.skuId)}`), {
        onHand: afterOnHand,
        reserved: afterReserved,
        available: afterOnHand - afterReserved,
        updatedAt: FieldValue.serverTimestamp(),
      });

      for (const location of item.locations) {
        tx.update(
          db.doc(
            `inventoryLocations/${inventoryLocationDocId(
              plan.companyId,
              item.skuId,
              location.locationCode,
            )}`,
          ),
          {
            qty: FieldValue.increment(-location.qty),
            updatedAt: FieldValue.serverTimestamp(),
          },
        );
      }

      tx.create(db.collection('stockMovements').doc(), {
        companyId: plan.companyId,
        skuId: item.skuId,
        type: 'DISPATCH',
        qty: item.qty,
        refType: 'dispatchOrder',
        refId: plan.dispatchNo,
        orderNo: plan.orderNo,
        before: { onHand: item.beforeOnHand, reserved: item.beforeReserved },
        after: { onHand: afterOnHand, reserved: afterReserved },
        createdAt: FieldValue.serverTimestamp(),
      });

      const releasedQty = item.reservedQty - item.qty;
      if (releasedQty > 0) {
        tx.create(db.collection('stockMovements').doc(), {
          companyId: plan.companyId,
          skuId: item.skuId,
          type: 'RESERVATION_RELEASE',
          qty: releasedQty,
          refType: 'reservation',
          refId: plan.orderNo,
          orderNo: plan.orderNo,
          before: { onHand: afterOnHand, reserved: item.beforeReserved },
          after: { onHand: afterOnHand, reserved: afterReserved },
          createdAt: FieldValue.serverTimestamp(),
        });
      }
    }

    for (const release of plan.releases) {
      const afterReserved = release.beforeReserved - release.qty;
      tx.update(
        db.doc(`inventory/${inventoryDocId(plan.companyId, release.skuId)}`),
        {
          reserved: afterReserved,
          available: release.beforeOnHand - afterReserved,
          updatedAt: FieldValue.serverTimestamp(),
        },
      );
      tx.create(db.collection('stockMovements').doc(), {
        companyId: plan.companyId,
        skuId: release.skuId,
        type: 'RESERVATION_RELEASE',
        qty: release.qty,
        refType: 'reservation',
        refId: plan.orderNo,
        orderNo: plan.orderNo,
        before: { onHand: release.beforeOnHand, reserved: release.beforeReserved },
        after: { onHand: release.beforeOnHand, reserved: afterReserved },
        createdAt: FieldValue.serverTimestamp(),
      });
    }

    tx.update(db.doc(`reservations/${plan.orderNo}`), {
      status: 'CONSUMED',
      consumedAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });
  }

  async assertReservation(tx: Transaction, orderNo: string): Promise<void> {
    const snap = await tx.get(db.doc(`reservations/${orderNo}`));
    if (!snap.exists) {
      throw new DomainError('VALIDATION_ERROR', {
        message: '找不到訂單的庫存保留紀錄',
        orderNo,
      });
    }
    if (snap.get('status') !== 'ACTIVE') {
      throw new DomainError('INVALID_STATE', {
        reason: 'RESERVATION_NOT_ACTIVE',
        orderNo,
        status: snap.get('status'),
      });
    }
    if (typeof snap.get('companyId') !== 'string' || !snap.get('companyId')) {
      throw new DomainError('INVALID_STATE', {
        reason: 'RESERVATION_COMPANY_MISSING',
        orderNo,
      });
    }
    const items = snap.get('items');
    if (!Array.isArray(items) || items.length === 0) {
      throw new DomainError('VALIDATION_ERROR', {
        message: '庫存保留紀錄沒有品項',
        orderNo,
      });
    }
  }
}
