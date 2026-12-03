import { describe, expect, it } from 'vitest';
import { DomainError } from './domain-error';
import { assertTrackingEventSemantics } from './tracking-state';

const NOW = new Date('2026-11-11T10:00:00Z');

function code(fn: () => void): string {
  try {
    fn();
    return 'NO_ERROR';
  } catch (error) {
    return error instanceof DomainError ? error.code : 'UNKNOWN';
  }
}

describe('assertTrackingEventSemantics', () => {
  it('accepts pickup only after handover', () => {
    expect(() =>
      assertTrackingEventSemantics('HANDED_OVER', 'PICKED_UP', NOW, null, NOW),
    ).not.toThrow();
    expect(
      code(() => assertTrackingEventSemantics('ASSIGNED', 'PICKED_UP', NOW, null, NOW)),
    ).toBe('INVALID_STATE');
  });

  it('accepts in-transit after handover', () => {
    expect(() =>
      assertTrackingEventSemantics('HANDED_OVER', 'IN_TRANSIT', NOW, null, NOW),
    ).not.toThrow();
  });

  it('rejects out-for-delivery before in-transit', () => {
    expect(
      code(() =>
        assertTrackingEventSemantics('HANDED_OVER', 'OUT_FOR_DELIVERY', NOW, null, NOW),
      ),
    ).toBe('INVALID_STATE');
  });

  it('accepts delivery from in-transit and from exception', () => {
    expect(() =>
      assertTrackingEventSemantics('IN_TRANSIT', 'DELIVERED', NOW, null, NOW),
    ).not.toThrow();
    expect(() =>
      assertTrackingEventSemantics('EXCEPTION', 'DELIVERED', NOW, null, NOW),
    ).not.toThrow();
  });

  it('accepts awaiting pickup only from in-transit', () => {
    expect(() =>
      assertTrackingEventSemantics('IN_TRANSIT', 'AWAITING_PICKUP', NOW, null, NOW),
    ).not.toThrow();
    expect(
      code(() =>
        assertTrackingEventSemantics('HANDED_OVER', 'AWAITING_PICKUP', NOW, null, NOW),
      ),
    ).toBe('INVALID_STATE');
  });

  it('accepts signed pickup from awaiting pickup', () => {
    expect(() =>
      assertTrackingEventSemantics('AWAITING_PICKUP', 'DELIVERED', NOW, null, NOW),
    ).not.toThrow();
    expect(() =>
      assertTrackingEventSemantics('AWAITING_PICKUP', 'RETURNED', NOW, null, NOW),
    ).not.toThrow();
  });

  it('rejects any event after delivery', () => {
    expect(
      code(() => assertTrackingEventSemantics('DELIVERED', 'IN_TRANSIT', NOW, null, NOW)),
    ).toBe('INVALID_STATE');
  });

  it('rejects return unless the dispatch is in exception', () => {
    expect(
      code(() => assertTrackingEventSemantics('IN_TRANSIT', 'RETURNED', NOW, null, NOW)),
    ).toBe('INVALID_STATE');
    expect(() =>
      assertTrackingEventSemantics('EXCEPTION', 'RETURNED', NOW, null, NOW),
    ).not.toThrow();
  });

  it('rejects events earlier than the previous event', () => {
    const previous = new Date('2026-11-11T09:30:00Z');
    expect(
      code(() =>
        assertTrackingEventSemantics('IN_TRANSIT', 'IN_TRANSIT', new Date('2026-11-11T09:00:00Z'), previous, NOW),
      ),
    ).toBe('VALIDATION_ERROR');
  });

  it('rejects future timestamps beyond clock skew', () => {
    const future = new Date('2026-11-11T10:10:00Z');
    expect(
      code(() => assertTrackingEventSemantics('IN_TRANSIT', 'IN_TRANSIT', future, null, NOW)),
    ).toBe('VALIDATION_ERROR');
  });
});
