import type { Transaction } from 'firebase-admin/firestore';
import { DomainError } from '../core/domain-error';
import type {
  ConsumeInput,
  ConsumeItemPlan,
  ConsumePlan,
  InventoryPort,
} from './inventory.port';

/** In-memory fake for unit tests and local UI work before E's module is ready. */
export class FakeInventoryPort implements InventoryPort {
  constructor(
    private readonly stock: Record<string, { onHand: number; reserved: number }>,
  ) {}

  async planConsume(_tx: Transaction, input: ConsumeInput): Promise<ConsumePlan> {
    const totals = new Map<string, number>();
    for (const item of input.items) {
      totals.set(item.skuId, (totals.get(item.skuId) ?? 0) + item.qty);
    }

    const items: ConsumeItemPlan[] = [];
    const shortages: { skuId: string; required: number; onHand: number; reserved: number }[] = [];

    for (const [skuId, qty] of totals) {
      const current = this.stock[skuId];
      if (!current || current.onHand < qty || current.reserved < qty) {
        shortages.push({
          skuId,
          required: qty,
          onHand: current?.onHand ?? 0,
          reserved: current?.reserved ?? 0,
        });
        continue;
      }
      items.push({
        skuId,
        qty,
        reservedQty: qty,
        beforeOnHand: current.onHand,
        beforeReserved: current.reserved,
        locations: [],
      });
    }

    if (shortages.length > 0) {
      throw new DomainError('INSUFFICIENT_AVAILABLE_STOCK', { shortages });
    }

    return {
      _brand: 'ConsumePlan',
      dispatchNo: input.dispatchNo,
      orderNo: input.orderNo,
      companyId: 'TEST_COMPANY',
      items,
      releases: [],
    };
  }

  applyConsume(_tx: Transaction, plan: ConsumePlan): void {
    for (const item of plan.items) {
      const current = this.stock[item.skuId];
      if (!current) continue;
      current.onHand -= item.qty;
      current.reserved -= item.reservedQty;
    }
    for (const release of plan.releases) {
      const current = this.stock[release.skuId];
      if (!current) continue;
      current.reserved -= release.qty;
    }
  }

  async assertReservation(_tx: Transaction, _orderNo: string): Promise<void> {}
}
