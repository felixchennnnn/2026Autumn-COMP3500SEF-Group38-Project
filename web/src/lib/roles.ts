import type { Role } from '@wms/shared';

export function roleHome(role: Role | null): string {
  switch (role) {
    case 'PACKER':
      return '/packer/pick-lists';
    case 'LOGISTICS_COORDINATOR':
      return '/coordinator/orders';
    case 'WAREHOUSE_MANAGER':
      return '/manager/overview';
    case 'WAREHOUSE_STAFF':
      return '/inventory';
    default:
      return '/login';
  }
}
