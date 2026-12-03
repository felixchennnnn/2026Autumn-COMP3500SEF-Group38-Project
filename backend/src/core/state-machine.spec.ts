import { describe, expect, it } from 'vitest';
import { DomainError } from './domain-error';
import { assertOrderTransition } from './order-state';
import { assertPickListTransition } from './pick-list-state';
import { assertPackageTransition } from './package-state';
import { assertDispatchTransition } from './dispatch-state';

function expectCode(fn: () => void, code: string) {
  try {
    fn();
  } catch (error) {
    expect(error).toBeInstanceOf(DomainError);
    expect((error as DomainError).code).toBe(code);
    return;
  }
  throw new Error(`Expected DomainError ${code}`);
}

describe('order state machine', () => {
  it('allows the happy path', () => {
    expect(() => assertOrderTransition('ALLOCATED', 'PICKING')).not.toThrow();
    expect(() => assertOrderTransition('PICKING', 'PICKED')).not.toThrow();
    expect(() => assertOrderTransition('PICKED', 'PACKED')).not.toThrow();
    expect(() => assertOrderTransition('PACKED', 'READY_TO_DISPATCH')).not.toThrow();
    expect(() => assertOrderTransition('READY_TO_DISPATCH', 'DISPATCHED')).not.toThrow();
  });

  it('rejects an illegal transition', () => {
    expectCode(() => assertOrderTransition('CREATED', 'DISPATCHED'), 'INVALID_STATE');
  });

  it('allows compensation transitions for cancel/void/return', () => {
    expect(() => assertOrderTransition('PICKING', 'ALLOCATED')).not.toThrow();
    expect(() => assertOrderTransition('PACKED', 'PICKED')).not.toThrow();
    expect(() => assertOrderTransition('READY_TO_DISPATCH', 'PACKED')).not.toThrow();
    expect(() => assertOrderTransition('DISPATCHED', 'RETURNED')).not.toThrow();
    expect(() => assertOrderTransition('DELIVERED', 'RETURNED')).not.toThrow();
  });
});

describe('pick list state machine', () => {
  it('allows ASSIGNED -> IN_PROGRESS -> COMPLETED', () => {
    expect(() => assertPickListTransition('ASSIGNED', 'IN_PROGRESS')).not.toThrow();
    expect(() => assertPickListTransition('IN_PROGRESS', 'COMPLETED')).not.toThrow();
  });

  it('rejects completing an ASSIGNED list', () => {
    expectCode(
      () => assertPickListTransition('ASSIGNED', 'COMPLETED'),
      'INVALID_STATE',
    );
  });
});

describe('package state machine', () => {
  it('allows OPEN -> PACKED -> LABELED', () => {
    expect(() => assertPackageTransition('OPEN', 'PACKED')).not.toThrow();
    expect(() => assertPackageTransition('PACKED', 'LABELED')).not.toThrow();
  });

  it('rejects labeling an OPEN package', () => {
    expectCode(() => assertPackageTransition('OPEN', 'LABELED'), 'INVALID_STATE');
  });

  it('allows voiding OPEN/PACKED/LABELED packages', () => {
    expect(() => assertPackageTransition('OPEN', 'VOID')).not.toThrow();
    expect(() => assertPackageTransition('PACKED', 'VOID')).not.toThrow();
    expect(() => assertPackageTransition('LABELED', 'VOID')).not.toThrow();
  });
});

describe('dispatch state machine', () => {
  it('allows ASSIGNED -> HANDED_OVER -> IN_TRANSIT -> DELIVERED', () => {
    expect(() => assertDispatchTransition('ASSIGNED', 'HANDED_OVER')).not.toThrow();
    expect(() => assertDispatchTransition('HANDED_OVER', 'IN_TRANSIT')).not.toThrow();
    expect(() => assertDispatchTransition('IN_TRANSIT', 'DELIVERED')).not.toThrow();
  });

  it('rejects handover from CREATED', () => {
    expectCode(() => assertDispatchTransition('CREATED', 'HANDED_OVER'), 'INVALID_STATE');
  });

  it('allows cancel and return transitions', () => {
    expect(() => assertDispatchTransition('CREATED', 'CANCELLED')).not.toThrow();
    expect(() => assertDispatchTransition('ASSIGNED', 'CANCELLED')).not.toThrow();
    expect(() => assertDispatchTransition('HANDED_OVER', 'RETURNED')).not.toThrow();
    expect(() => assertDispatchTransition('IN_TRANSIT', 'RETURNED')).not.toThrow();
    expect(() => assertDispatchTransition('DELIVERED', 'RETURNED')).not.toThrow();
    expect(() => assertDispatchTransition('EXCEPTION', 'RETURNED')).not.toThrow();
  });
});
