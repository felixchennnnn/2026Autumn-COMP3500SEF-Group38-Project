import type { Role } from '@wms/shared';
import type { Language } from './LanguageProvider';

const zh: Record<string, string> = {
  CREATED: '已建立',
  ALLOCATED: '已分配',
  PICKING: '揀貨中',
  PICKED: '已揀貨',
  PACKED: '已打包',
  READY_TO_DISPATCH: '待派送',
  DISPATCHED: '已派送',
  DELIVERED: '已送達',
  CANCELLED: '已取消',
  ASSIGNED: '已指派',
  IN_PROGRESS: '進行中',
  COMPLETED: '已完成',
  OPEN: '開放中',
  LABELED: '已標籤',
  VOID: '作廢',
  HANDED_OVER: '已交接',
  IN_TRANSIT: '運送中',
  AWAITING_PICKUP: '待取件',
  EXCEPTION: '異常',
  RETURNED: '退回',
  PICKED_UP: '已取件',
  OUT_FOR_DELIVERY: '派送中',
};

const en: Record<string, string> = {
  CREATED: 'Created',
  ALLOCATED: 'Allocated',
  PICKING: 'Picking',
  PICKED: 'Picked',
  PACKED: 'Packed',
  READY_TO_DISPATCH: 'Ready to Dispatch',
  DISPATCHED: 'Dispatched',
  DELIVERED: 'Delivered',
  CANCELLED: 'Cancelled',
  ASSIGNED: 'Assigned',
  IN_PROGRESS: 'In Progress',
  COMPLETED: 'Completed',
  OPEN: 'Open',
  LABELED: 'Labeled',
  VOID: 'Void',
  HANDED_OVER: 'Handed Over',
  IN_TRANSIT: 'In Transit',
  AWAITING_PICKUP: 'Awaiting Pickup',
  EXCEPTION: 'Exception',
  RETURNED: 'Returned',
  PICKED_UP: 'Picked Up',
  OUT_FOR_DELIVERY: 'Out for Delivery',
};

/** Customer-portal wording: 已簽收 instead of the internal 已送達. */
const customerZh: Record<string, string> = {
  PREPARING: '備貨中',
  IN_TRANSIT: '運輸中',
  OUT_FOR_DELIVERY: '派送中',
  AWAITING_PICKUP: '待取件',
  DELIVERED: '已簽收',
  PICKED_UP: '已攬收',
  EXCEPTION: '配送異常',
  RETURNED: '已退回',
  CANCELLED: '已取消',
};

const customerEn: Record<string, string> = {
  PREPARING: 'Preparing',
  IN_TRANSIT: 'In Transit',
  OUT_FOR_DELIVERY: 'Out for Delivery',
  AWAITING_PICKUP: 'Awaiting Pickup',
  DELIVERED: 'Signed For',
  PICKED_UP: 'Collected',
  EXCEPTION: 'Delivery Exception',
  RETURNED: 'Returned',
  CANCELLED: 'Cancelled',
};

const roleZh: Record<Role, string> = {
  WAREHOUSE_MANAGER: '倉庫經理',
  WAREHOUSE_STAFF: '倉庫人員',
  PACKER: '揀貨員',
  LOGISTICS_COORDINATOR: '物流協調員',
  CUSTOMER: '客戶',
  COMPANY_ADMIN: '公司管理員',
  COMPANY_STAFF: '公司人員',
};

const roleEn: Record<Role, string> = {
  WAREHOUSE_MANAGER: 'Warehouse Manager',
  WAREHOUSE_STAFF: 'Warehouse Staff',
  PACKER: 'Packer',
  LOGISTICS_COORDINATOR: 'Logistics Coordinator',
  CUSTOMER: 'Customer',
  COMPANY_ADMIN: 'Company Admin',
  COMPANY_STAFF: 'Company Staff',
};

const shortageZh: Record<string, string> = {
  OUT_OF_STOCK: '缺貨',
  DAMAGED: '損壞',
  MISSING: '遺失',
  LOCATION_EMPTY: '庫位無貨',
  OTHER: '其他',
};

const shortageEn: Record<string, string> = {
  OUT_OF_STOCK: 'Out of Stock',
  DAMAGED: 'Damaged',
  MISSING: 'Missing',
  LOCATION_EMPTY: 'Location Empty',
  OTHER: 'Other',
};

export function statusLabel(language: Language, status: string): string {
  return (language === 'zh' ? zh : en)[status] ?? status;
}

export function shortageReasonLabel(language: Language, reason: string): string {
  return (language === 'zh' ? shortageZh : shortageEn)[reason] ?? reason;
}

/** Customer-facing milestones and event wording. */
export function customerStatusLabel(language: Language, status: string): string {
  return (language === 'zh' ? customerZh : customerEn)[status] ?? statusLabel(language, status);
}

export function roleLabel(language: Language, role: Role): string {
  return language === 'zh' ? roleZh[role] : roleEn[role];
}
