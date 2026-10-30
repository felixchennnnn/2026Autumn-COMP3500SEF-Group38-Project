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
  EXCEPTION: 'Exception',
  RETURNED: 'Returned',
  PICKED_UP: 'Picked Up',
  OUT_FOR_DELIVERY: 'Out for Delivery',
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
