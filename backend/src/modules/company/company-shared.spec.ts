import { describe, expect, it } from 'vitest';
import { allocateLocations } from './company-shared';

describe('allocateLocations', () => {
  const bins = [
    { locationCode: 'LOC-B1', qty: 3 },
    { locationCode: 'LOC-A1', qty: 5 },
    { locationCode: 'LOC-A2', qty: 2 },
  ];

  it('allocates in deterministic location order', () => {
    expect(allocateLocations(bins, 8)).toEqual([
      { locationCode: 'LOC-A1', qty: 5 },
      { locationCode: 'LOC-A2', qty: 2 },
      { locationCode: 'LOC-B1', qty: 1 },
    ]);
  });

  it('returns null when bins cannot cover the required quantity', () => {
    expect(allocateLocations(bins, 11)).toBeNull();
    expect(allocateLocations([], 1)).toBeNull();
  });

  it('rejects non-positive quantities', () => {
    expect(allocateLocations(bins, 0)).toBeNull();
    expect(allocateLocations(bins, -1)).toBeNull();
  });
});
