import type { Transaction } from 'firebase-admin/firestore';

export interface ConsumeInput {
  dispatchNo: string;
  orderNo: string;
  /** F aggregates by skuId before calling. E must not assume uniqueness. */
  items: { skuId: string; qty: number }[];
}

export interface ConsumeLocationPlan {
  locationCode: string;
  qty: number;
  beforeQty: number;
}

export interface ConsumeItemPlan {
  skuId: string;
  qty: number;
  beforeOnHand: number;
  beforeReserved: number;
  /** Physical bin balances to decrement (deterministic locationCode order). */
  locations: ConsumeLocationPlan[];
}

export interface ConsumePlan {
  readonly _brand: 'ConsumePlan';
  readonly dispatchNo: string;
  readonly orderNo: string;
  readonly items: readonly ConsumeItemPlan[];
}

/**
 * F calls planConsume after all F reads and before any F write.
 * planConsume must only tx.get; applyConsume must only tx.update / tx.set.
 * E implements this in the same functions codebase; it must not open a
 * nested transaction or call another Cloud Function.
 */
export interface InventoryPort {
  planConsume(tx: Transaction, input: ConsumeInput): Promise<ConsumePlan>;
  applyConsume(tx: Transaction, plan: ConsumePlan): void;
  assertReservation(tx: Transaction, orderNo: string): Promise<void>;
}
