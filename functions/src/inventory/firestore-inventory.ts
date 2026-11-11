import type { Transaction } from 'firebase-admin/firestore';
import { FieldValue } from 'firebase-admin/firestore';
import { db } from '../shared/firestore';
import { DomainError } from '../core/domain-error';
import type {
  ConsumeInput,
  ConsumeItemPlan,
  ConsumeLocationPlan,
  ConsumePlan,
  InventoryPort,
} from './inventory.port';

export function inventoryLocationId(skuId: string, locationCode: string): string {
  return `${skuId}__${locationCode}`;
}

/**
 * E's inventory implementation.
 *
 * Data model:
 *   inventory/{skuId}                     onHand / reserved / available
 *   inventoryLocations/{skuId}__{loc}     physical bin balance
 *   reservations/{orderNo}                ACTIVE until handover consumes it
 *   stockMovements/{autoId}               append-only audit trail
 *
 * Invariants:
 *   available = onHand - reserved >= 0
 *   sum(inventoryLocations.qty) = onHand (when location tracking is used)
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

    const items: ConsumeItemPlan[] = [];
    const shortages: {
      skuId: string;
      required: number;
      onHand: number;
      reserved: number;
      locationQty?: number;
    }[] = [];

    for (const [skuId, qty] of totals) {
      const snap = await tx.get(db.doc(`inventory/${skuId}`));
      const onHand = snap.exists ? Number(snap.get('onHand') ?? 0) : 0;
      const reserved = snap.exists ? Number(snap.get('reserved') ?? 0) : 0;
      if (!snap.exists || onHand < qty || reserved < qty) {
        shortages.push({ skuId, required: qty, onHand, reserved });
        continue;
      }

      const locationSnap = await tx.get(
        db
          .collection('inventoryLocations')
          .where('skuId', '==', skuId)
          .where('qty', '>', 0),
      );
      const locationDocs = locationSnap.docs
        .map((doc) => ({
          locationCode: String(doc.get('locationCode') ?? doc.id.split('__')[1] ?? doc.id),
          qty: Number(doc.get('qty') ?? 0),
        }))
        .sort((a, b) => a.locationCode.localeCompare(b.locationCode));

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

      items.push({ skuId, qty, beforeOnHand: onHand, beforeReserved: reserved, locations });
    }

    if (shortages.length > 0) {
      throw new DomainError('INSUFFICIENT_AVAILABLE_STOCK', { shortages });
    }

    return {
      _brand: 'ConsumePlan',
      dispatchNo: input.dispatchNo,
      orderNo: input.orderNo,
      items,
    };
  }

  applyConsume(tx: Transaction, plan: ConsumePlan): void {
    for (const item of plan.items) {
      tx.update(db.doc(`inventory/${item.skuId}`), {
        onHand: FieldValue.increment(-item.qty),
        reserved: FieldValue.increment(-item.qty),
        available: item.beforeOnHand - item.beforeReserved,
        updatedAt: FieldValue.serverTimestamp(),
      });

      for (const location of item.locations) {
        tx.update(
          db.doc(`inventoryLocations/${inventoryLocationId(item.skuId, location.locationCode)}`),
          {
            qty: FieldValue.increment(-location.qty),
            updatedAt: FieldValue.serverTimestamp(),
          },
        );
      }

      tx.create(db.collection('stockMovements').doc(), {
        skuId: item.skuId,
        type: 'DISPATCH',
        qty: item.qty,
        refType: 'dispatchOrder',
        refId: plan.dispatchNo,
        orderNo: plan.orderNo,
        before: { onHand: item.beforeOnHand, reserved: item.beforeReserved },
        after: {
          onHand: item.beforeOnHand - item.qty,
          reserved: item.beforeReserved - item.qty,
        },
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
    const items = snap.get('items');
    if (!Array.isArray(items) || items.length === 0) {
      throw new DomainError('VALIDATION_ERROR', {
        message: '庫存保留紀錄沒有品項',
        orderNo,
      });
    }
  }
}
