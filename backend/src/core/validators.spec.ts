import { describe, expect, it } from 'vitest';
import { DomainError } from './domain-error';
import {
  assertFleetCarrier,
  assertHandoverDiscrepancy,
  assertPackQty,
  assertPickLines,
  assertSameOrder,
  assertSamePackageSet,
} from './validators';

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

describe('assertPickLines', () => {
  const requirements = [
    { itemId: 'SKU-1_LOC-A', requiredQty: 5 },
    { itemId: 'SKU-2_LOC-B', requiredQty: 3 },
  ];

  it('accepts a complete pick with no shortage', () => {
    expect(() =>
      assertPickLines(
        [
          { itemId: 'SKU-1_LOC-A', pickedQty: 5, shortQty: 0 },
          { itemId: 'SKU-2_LOC-B', pickedQty: 3, shortQty: 0 },
        ],
        requirements,
      ),
    ).not.toThrow();
  });

  it('accepts a short pick with a reason', () => {
    expect(() =>
      assertPickLines(
        [
          { itemId: 'SKU-1_LOC-A', pickedQty: 4, shortQty: 1, shortageReason: 'DAMAGED' },
          { itemId: 'SKU-2_LOC-B', pickedQty: 3, shortQty: 0 },
        ],
        requirements,
      ),
    ).not.toThrow();
  });

  it('rejects a short pick without a reason', () => {
    expectCode(
      () =>
        assertPickLines(
          [
            { itemId: 'SKU-1_LOC-A', pickedQty: 4, shortQty: 1 },
            { itemId: 'SKU-2_LOC-B', pickedQty: 3, shortQty: 0 },
          ],
          requirements,
        ),
      'VALIDATION_ERROR',
    );
  });

  it('rejects over-pick', () => {
    expectCode(
      () =>
        assertPickLines(
          [
            { itemId: 'SKU-1_LOC-A', pickedQty: 6, shortQty: 0 },
            { itemId: 'SKU-2_LOC-B', pickedQty: 3, shortQty: 0 },
          ],
          requirements,
        ),
      'PICK_QTY_EXCEEDED',
    );
  });

  it('rejects missing lines', () => {
    expectCode(
      () =>
        assertPickLines(
          [{ itemId: 'SKU-1_LOC-A', pickedQty: 5, shortQty: 0 }],
          requirements,
        ),
      'VALIDATION_ERROR',
    );
  });
});

describe('assertPackQty', () => {
  it('allows qty within picked quantity', () => {
    expect(() => assertPackQty('SKU-1', 5, 2, 3)).not.toThrow();
  });

  it('rejects over-pack', () => {
    expectCode(() => assertPackQty('SKU-1', 5, 3, 3), 'PACK_QTY_EXCEEDED');
  });
});

describe('assertFleetCarrier', () => {
  it('accepts matching carrier', () => {
    expect(() => assertFleetCarrier('CAR-1', 'CAR-1')).not.toThrow();
  });

  it('rejects mismatch', () => {
    expectCode(() => assertFleetCarrier('CAR-2', 'CAR-1'), 'FLEET_CARRIER_MISMATCH');
  });
});

describe('assertHandoverDiscrepancy', () => {
  it('allows no discrepancy', () => {
    expect(() => assertHandoverDiscrepancy(false, undefined)).not.toThrow();
  });

  it('requires a note when discrepancy is true', () => {
    expectCode(
      () => assertHandoverDiscrepancy(true, '  '),
      'VALIDATION_ERROR',
    );
  });
});

describe('assertSameOrder / assertSamePackageSet', () => {
  it('rejects multi-order packages', () => {
    expectCode(() => assertSameOrder(['ORD-1', 'ORD-2']), 'MULTI_ORDER_NOT_SUPPORTED');
  });

  it('accepts all labeled packages', () => {
    expect(() => assertSamePackageSet(['PKG-1', 'PKG-2'], ['PKG-1', 'PKG-2'])).not.toThrow();
  });

  it('rejects unlabeled package', () => {
    expectCode(
      () => assertSamePackageSet(['PKG-1', 'PKG-2'], ['PKG-1']),
      'PACKAGE_NOT_LABELED',
    );
  });

  it('rejects partial dispatch', () => {
    expectCode(
      () => assertSamePackageSet(['PKG-1'], ['PKG-1', 'PKG-2']),
      'PARTIAL_DISPATCH_NOT_SUPPORTED',
    );
  });
});
