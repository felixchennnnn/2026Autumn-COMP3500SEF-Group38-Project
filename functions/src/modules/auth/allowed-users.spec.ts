import { describe, expect, it } from 'vitest';
import { upsertAllowedUserInput } from '../../shared/domain';

const base = {
  email: 'worker@example.com',
  name: 'Worker One',
  roles: ['WAREHOUSE_STAFF'] as const,
  active: true,
};

describe('upsertAllowedUserInput', () => {
  it('accepts an internal role without a company', () => {
    const parsed = upsertAllowedUserInput.safeParse({ ...base });
    expect(parsed.success).toBe(true);
  });

  it('requires companyId for company roles', () => {
    const parsed = upsertAllowedUserInput.safeParse({
      ...base,
      roles: ['COMPANY_STAFF'],
    });
    expect(parsed.success).toBe(false);
    if (!parsed.success) {
      expect(parsed.error.issues.some((issue) => issue.path.includes('companyId'))).toBe(true);
    }
  });

  it('accepts a company role with companyId', () => {
    const parsed = upsertAllowedUserInput.safeParse({
      ...base,
      roles: ['COMPANY_ADMIN'],
      companyId: 'MU_CLOTHING',
    });
    expect(parsed.success).toBe(true);
  });

  it('rejects companyId when no company role is assigned', () => {
    const parsed = upsertAllowedUserInput.safeParse({
      ...base,
      companyId: 'MU_CLOTHING',
    });
    expect(parsed.success).toBe(false);
  });

  it('rejects duplicate roles', () => {
    const parsed = upsertAllowedUserInput.safeParse({
      ...base,
      roles: ['PACKER', 'PACKER'],
    });
    expect(parsed.success).toBe(false);
  });

  it('rejects an empty role list and invalid email', () => {
    expect(upsertAllowedUserInput.safeParse({ ...base, roles: [] }).success).toBe(false);
    expect(
      upsertAllowedUserInput.safeParse({ ...base, email: 'not-an-email' }).success,
    ).toBe(false);
  });
});
