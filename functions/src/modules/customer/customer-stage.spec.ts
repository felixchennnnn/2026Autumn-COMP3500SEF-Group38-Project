import { describe, expect, it } from 'vitest';
import { deriveCustomerStage } from './customer-stage';

describe('deriveCustomerStage', () => {
  it('keeps orders without a dispatch in preparing', () => {
    expect(deriveCustomerStage('PACKED', null, null)).toBe('PREPARING');
    expect(deriveCustomerStage('ALLOCATED', null, null)).toBe('PREPARING');
  });

  it('does not expose a dispatch before handover as in transit', () => {
    expect(deriveCustomerStage('READY_TO_DISPATCH', 'ASSIGNED', null)).toBe('PREPARING');
  });

  it('maps handover and in-transit events to in transit', () => {
    expect(deriveCustomerStage('DISPATCHED', 'HANDED_OVER', 'PICKED_UP')).toBe('IN_TRANSIT');
    expect(deriveCustomerStage('DISPATCHED', 'IN_TRANSIT', 'IN_TRANSIT')).toBe('IN_TRANSIT');
  });

  it('uses the latest event for out for delivery and awaiting pickup', () => {
    expect(deriveCustomerStage('DISPATCHED', 'IN_TRANSIT', 'OUT_FOR_DELIVERY')).toBe(
      'OUT_FOR_DELIVERY',
    );
    expect(deriveCustomerStage('DISPATCHED', 'AWAITING_PICKUP', 'AWAITING_PICKUP')).toBe(
      'AWAITING_PICKUP',
    );
  });

  it('shows signed for after delivery', () => {
    expect(deriveCustomerStage('DELIVERED', 'DELIVERED', 'DELIVERED')).toBe('DELIVERED');
    expect(deriveCustomerStage('DISPATCHED', 'DELIVERED', 'DELIVERED')).toBe('DELIVERED');
  });

  it('handles exception, return and cancellation', () => {
    expect(deriveCustomerStage('DISPATCHED', 'EXCEPTION', 'EXCEPTION')).toBe('EXCEPTION');
    expect(deriveCustomerStage('RETURNED', 'RETURNED', 'RETURNED')).toBe('RETURNED');
    expect(deriveCustomerStage('CANCELLED', null, null)).toBe('CANCELLED');
  });
});
