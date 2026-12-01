import { describe, expect, it } from 'vitest';
import { wouldRemoveLastActivePacker, type PackerRemovalInput } from './roles';

const base: PackerRemovalInput = {
  previousRoles: ['PACKER'],
  previousActive: true,
  nextRoles: ['COMPANY_STAFF'],
  nextActive: true,
  otherActivePackers: 0,
};

describe('wouldRemoveLastActivePacker', () => {
  it('blocks demoting the only active Packer', () => {
    expect(wouldRemoveLastActivePacker(base)).toBe(true);
  });

  it('blocks disabling the only active Packer', () => {
    expect(
      wouldRemoveLastActivePacker({ ...base, nextRoles: ['PACKER'], nextActive: false }),
    ).toBe(true);
  });

  it('allows the edit when another active Packer exists', () => {
    expect(wouldRemoveLastActivePacker({ ...base, otherActivePackers: 1 })).toBe(false);
  });

  it('allows keeping the Packer role alongside another role', () => {
    expect(
      wouldRemoveLastActivePacker({
        ...base,
        nextRoles: ['PACKER', 'COMPANY_STAFF'],
      }),
    ).toBe(false);
  });

  it('does not fire for an account that was already inactive', () => {
    expect(wouldRemoveLastActivePacker({ ...base, previousActive: false })).toBe(false);
  });

  it('does not fire for accounts without the Packer role', () => {
    expect(
      wouldRemoveLastActivePacker({ ...base, previousRoles: ['WAREHOUSE_STAFF'] }),
    ).toBe(false);
  });

  it('does not fire when the account gains other roles only', () => {
    expect(
      wouldRemoveLastActivePacker({
        ...base,
        previousRoles: ['PACKER'],
        nextRoles: ['PACKER', 'WAREHOUSE_STAFF'],
        otherActivePackers: 0,
      }),
    ).toBe(false);
  });

  it('allows a different active Packer to be demoted when another remains', () => {
    expect(wouldRemoveLastActivePacker({ ...base, otherActivePackers: 2 })).toBe(false);
  });
});
