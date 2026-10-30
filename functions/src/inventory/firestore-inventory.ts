import type { Transaction } from 'firebase-admin/firestore';
import { FieldValue } from 'firebase-admin/firestore';
import { db } from '../shared/firestore';
import { DomainError } from '../core/domain-error';
import type {
  ConsumeInput,
  ConsumeItemPlan,
  ConsumePlan,
  InventoryPort,
} from './inventory.port';

/**
 * Reference implementation of E's inventory contract.
 * E owns this model; replace or extend it when the real inventory module lands.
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
    const shortages: { skuId: string; required: number; onHand: number; reserved: number }[] = [];

    for (const [skuId, qty] of totals) {
      const snap = await tx.get(db.doc(`inventory/${skuId}`));
      const onHand = snap.exists ? Number(snap.get('onHand') ?? 0) : 0;
      const reserved = snap.exists ? Number(snap.get('reserved') ?? 0) : 0;
      if (!snap.exists || onHand < qty || reserved < qty) {
        shortages.push({ skuId, required: qty, onHand, reserved });
        continue;
      }
      items.push({ skuId, qty, beforeOnHand: onHand, beforeReserved: reserved });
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
  }

  async assertReservation(_tx: Transaction, _orderNo: string): Promise<void> {
    // Reference implementation: inventory.reserved is the reservation balance.
    // If E adds a separate reservations collection, validate it here.
  }
}
