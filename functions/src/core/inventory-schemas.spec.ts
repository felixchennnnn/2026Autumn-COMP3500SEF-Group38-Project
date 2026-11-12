import { describe, expect, it } from 'vitest';
import {
  addTrackingEventInput,
  adjustStockInput,
  approveCycleCountInput,
  cancelDispatchInput,
  cancelPickListInput,
  createReturnInput,
  putAwayInput,
  receiveInboundInput,
  reconcileInventoryInput,
  releaseReservationInput,
  reserveOrderInput,
  savePickListDraftInput,
  upsertLocationInput,
  upsertSkuInput,
  voidPackageInput,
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

describe('master data schemas', () => {
  it('accepts a SKU master record and requires a name', () => {
    expect(
      upsertSkuInput.safeParse({ skuId: 'SKU-001', name: 'Item One' }).success,
    ).toBe(true);
    expect(upsertSkuInput.safeParse({ skuId: 'SKU-001' }).success).toBe(false);
    expect(
      upsertSkuInput.safeParse({
        skuId: 'SKU-001',
        name: 'Item One',
        active: false,
        version: 2,
      }).success,
    ).toBe(true);
  });

  it('accepts a location master record and requires a zone', () => {
    expect(
      upsertLocationInput.safeParse({ locationCode: 'LOC-A1', zone: 'A' }).success,
    ).toBe(true);
    expect(
      upsertLocationInput.safeParse({ locationCode: 'LOC-A1' }).success,
    ).toBe(false);
  });
});

describe('reservation and exception schemas', () => {
  it('requires an order for reserve/release', () => {
    expect(reserveOrderInput.safeParse({ orderNo: 'ORD-1' }).success).toBe(true);
    expect(reserveOrderInput.safeParse({}).success).toBe(false);
    expect(releaseReservationInput.safeParse({ orderNo: 'ORD-1' }).success).toBe(true);
    expect(reconcileInventoryInput.safeParse({}).success).toBe(true);
  });

  it('requires a reason for cancel/void/return', () => {
    expect(
      cancelPickListInput.safeParse({ pickListNo: 'PL-1', version: 1 }).success,
    ).toBe(false);
    expect(
      cancelPickListInput.safeParse({
        pickListNo: 'PL-1',
        version: 1,
        reason: 'wrong pick',
      }).success,
    ).toBe(true);
    expect(cancelDispatchInput.safeParse({ dispatchNo: 'DSP-1', version: 1 }).success).toBe(
      false,
    );
    expect(voidPackageInput.safeParse({ packageNo: 'PKG-1', version: 1 }).success).toBe(false);
    expect(
      createReturnInput.safeParse({
        returnNo: 'RET-1',
        dispatchNo: 'DSP-1',
        locationCode: 'RETURNS',
        reason: 'customer return',
        items: [{ skuId: 'SKU-001', qty: 1 }],
      }).success,
    ).toBe(true);
    expect(
      createReturnInput.safeParse({
        returnNo: 'RET-1',
        dispatchNo: 'DSP-1',
        locationCode: 'RETURNS',
        reason: 'customer return',
        items: [],
      }).success,
    ).toBe(false);
    expect(
      createReturnInput.safeParse({
        returnNo: 'RET-1',
        dispatchNo: 'DSP-1',
        locationCode: 'RETURNS',
        reason: 'customer return',
        items: [
          { skuId: 'SKU-001', qty: 1 },
          { skuId: 'SKU-001', qty: 2 },
        ],
      }).success,
    ).toBe(false);
  });

  it('validates pick list draft items', () => {
    expect(
      savePickListDraftInput.safeParse({
        pickListNo: 'PL-1',
        items: [{ itemId: 'SKU-001_LOC-A1', pickedQty: 2 }],
      }).success,
    ).toBe(true);
    expect(
      savePickListDraftInput.safeParse({
        pickListNo: 'PL-1',
        items: [{ itemId: 'SKU-001_LOC-A1', pickedQty: -1 }],
      }).success,
    ).toBe(false);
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
