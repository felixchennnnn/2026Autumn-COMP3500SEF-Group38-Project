import { describe, expect, it } from 'vitest';
import {
  addTrackingEventInput,
  adjustStockInput,
  approveCycleCountInput,
  putAwayInput,
  receiveInboundInput,
} from '../shared/domain';

describe('inventory request schemas', () => {
  it('accepts a valid inbound receipt', () => {
    const parsed = receiveInboundInput.safeParse({
      receiptNo: 'INB-20261111-0001',
      skuId: 'SKU-001',
      qty: 10,
      supplierName: 'Supplier A',
      locationCode: 'RECEIVING',
    });
    expect(parsed.success).toBe(true);
  });

  it('rejects non-positive inbound quantity', () => {
    expect(
      receiveInboundInput.safeParse({ receiptNo: 'INB-1', skuId: 'SKU-001', qty: 0 }).success,
    ).toBe(false);
    expect(
      receiveInboundInput.safeParse({ receiptNo: 'INB-1', skuId: 'SKU-001', qty: -2 }).success,
    ).toBe(false);
  });

  it('requires a destination location for put-away', () => {
    expect(
      putAwayInput.safeParse({ receiptNo: 'INB-1', skuId: 'SKU-001', qty: 5 }).success,
    ).toBe(false);
    expect(
      putAwayInput.safeParse({
        receiptNo: 'INB-1',
        skuId: 'SKU-001',
        qty: 5,
        toLocationCode: 'LOC-A1',
      }).success,
    ).toBe(true);
  });

  it('requires a note when rejecting a cycle count', () => {
    expect(
      approveCycleCountInput.safeParse({
        countId: 'CC-1',
        version: 1,
        approve: false,
      }).success,
    ).toBe(false);
    expect(
      approveCycleCountInput.safeParse({
        countId: 'CC-1',
        version: 1,
        approve: false,
        note: 'recount required',
      }).success,
    ).toBe(true);
  });

  it('rejects a zero stock adjustment but accepts positive and negative deltas', () => {
    expect(
      adjustStockInput.safeParse({
        adjustmentId: 'ADJ-1',
        skuId: 'SKU-001',
        qtyDelta: 0,
        reason: 'DAMAGED',
      }).success,
    ).toBe(false);
    expect(
      adjustStockInput.safeParse({
        adjustmentId: 'ADJ-2',
        skuId: 'SKU-001',
        qtyDelta: -3,
        reason: 'DAMAGED',
      }).success,
    ).toBe(true);
  });
});

describe('tracking event schema', () => {
  const base = {
    dispatchNo: 'DSP-1',
    status: 'IN_TRANSIT' as const,
    occurredAt: '2026-11-11T10:00:00+08:00',
  };

  it('requires lat and lng together', () => {
    expect(addTrackingEventInput.safeParse({ ...base, lat: 25.03 }).success).toBe(false);
    expect(addTrackingEventInput.safeParse({ ...base, lng: 121.56 }).success).toBe(false);
    expect(addTrackingEventInput.safeParse({ ...base, lat: 25.03, lng: 121.56 }).success).toBe(
      true,
    );
  });
});
