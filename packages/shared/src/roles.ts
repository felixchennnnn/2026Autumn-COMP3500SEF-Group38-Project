export const ROLES = [
  'WAREHOUSE_MANAGER',
  'WAREHOUSE_STAFF',
  'PACKER',
  'LOGISTICS_COORDINATOR',
  'CUSTOMER',
  'COMPANY_ADMIN',
  'COMPANY_STAFF',
] as const;

export type Role = (typeof ROLES)[number];

export function isRole(value: unknown): value is Role {
  return typeof value === 'string' && (ROLES as readonly string[]).includes(value);
}
