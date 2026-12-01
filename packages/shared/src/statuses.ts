export const ORDER_STATUSES = [
  'CREATED',
  'ALLOCATED',
  'PICKING',
  'PICKED',
  'PACKED',
  'READY_TO_DISPATCH',
  'DISPATCHED',
  'DELIVERED',
  'RETURNED',
  'CANCELLED',
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const PICK_LIST_STATUSES = [
  'ASSIGNED',
  'IN_PROGRESS',
  'COMPLETED',
  'CANCELLED',
] as const;
export type PickListStatus = (typeof PICK_LIST_STATUSES)[number];

export const PACKAGE_STATUSES = ['OPEN', 'PACKED', 'LABELED', 'VOID'] as const;
export type PackageStatus = (typeof PACKAGE_STATUSES)[number];

export const DISPATCH_STATUSES = [
  'CREATED',
  'ASSIGNED',
  'HANDED_OVER',
  'IN_TRANSIT',
  'AWAITING_PICKUP',
  'DELIVERED',
  'EXCEPTION',
  'CANCELLED',
  'RETURNED',
] as const;
export type DispatchStatus = (typeof DISPATCH_STATUSES)[number];

export const TRACKING_EVENT_STATUSES = [
  'PICKED_UP',
  'IN_TRANSIT',
  'OUT_FOR_DELIVERY',
  'AWAITING_PICKUP',
  'DELIVERED',
  'EXCEPTION',
  'RETURNED',
] as const;
export type TrackingEventStatus = (typeof TRACKING_EVENT_STATUSES)[number];

/** Customer-facing shipment milestones, displayed as a JD-style progress bar. */
export const CUSTOMER_SHIPMENT_STAGES = [
  'PREPARING',
  'IN_TRANSIT',
  'OUT_FOR_DELIVERY',
  'AWAITING_PICKUP',
  'DELIVERED',
] as const;
export type CustomerShipmentStage =
  | (typeof CUSTOMER_SHIPMENT_STAGES)[number]
  | 'EXCEPTION'
  | 'RETURNED'
  | 'CANCELLED';

export const SHORTAGE_REASONS = [
  'OUT_OF_STOCK',
  'DAMAGED',
  'MISSING',
  'LOCATION_EMPTY',
  'OTHER',
] as const;
export type ShortageReason = (typeof SHORTAGE_REASONS)[number];

export const CYCLE_COUNT_STATUSES = ['PENDING', 'APPROVED', 'REJECTED'] as const;
export type CycleCountStatus = (typeof CYCLE_COUNT_STATUSES)[number];

export const INVENTORY_MOVEMENT_TYPES = [
  'INBOUND',
  'PUT_AWAY',
  'RESERVATION',
  'RESERVATION_RELEASE',
  'DISPATCH',
  'RETURN',
  'ADJUSTMENT',
] as const;
export type InventoryMovementType = (typeof INVENTORY_MOVEMENT_TYPES)[number];

export const STOCK_ADJUSTMENT_REASONS = [
  'DAMAGED',
  'LOST',
  'FOUND',
  'SYSTEM_CORRECTION',
  'SUPPLIER_ERROR',
  'OTHER',
] as const;
export type StockAdjustmentReason = (typeof STOCK_ADJUSTMENT_REASONS)[number];

export const ORDER_TRANSITIONS: Readonly<Record<OrderStatus, readonly OrderStatus[]>> = {
  CREATED: ['ALLOCATED', 'CANCELLED'],
  ALLOCATED: ['PICKING', 'CANCELLED'],
  // PICKING -> ALLOCATED is the compensation path when a pick list is cancelled.
  PICKING: ['PICKED', 'ALLOCATED'],
  PICKED: ['PACKED'],
  // PACKED -> PICKED is the compensation path when a package is voided.
  PACKED: ['READY_TO_DISPATCH', 'PICKED'],
  // READY_TO_DISPATCH -> PACKED is the compensation path when a dispatch is cancelled.
  READY_TO_DISPATCH: ['DISPATCHED', 'PACKED'],
  DISPATCHED: ['DELIVERED', 'RETURNED'],
  DELIVERED: ['RETURNED'],
  RETURNED: [],
  CANCELLED: [],
};

export const PICK_LIST_TRANSITIONS: Readonly<
  Record<PickListStatus, readonly PickListStatus[]>
> = {
  ASSIGNED: ['IN_PROGRESS', 'CANCELLED'],
  IN_PROGRESS: ['COMPLETED', 'CANCELLED'],
  COMPLETED: [],
  CANCELLED: [],
};

export const PACKAGE_TRANSITIONS: Readonly<
  Record<PackageStatus, readonly PackageStatus[]>
> = {
  OPEN: ['PACKED', 'VOID'],
  PACKED: ['LABELED', 'VOID'],
  // Allowed only when no active dispatch lock exists.
  LABELED: ['VOID'],
  VOID: [],
};

export const DISPATCH_TRANSITIONS: Readonly<
  Record<DispatchStatus, readonly DispatchStatus[]>
> = {
  CREATED: ['ASSIGNED', 'CANCELLED'],
  ASSIGNED: ['ASSIGNED', 'HANDED_OVER', 'CANCELLED'],
  HANDED_OVER: ['IN_TRANSIT', 'RETURNED'],
  IN_TRANSIT: ['AWAITING_PICKUP', 'DELIVERED', 'EXCEPTION', 'RETURNED'],
  AWAITING_PICKUP: ['DELIVERED', 'EXCEPTION', 'RETURNED'],
  EXCEPTION: ['IN_TRANSIT', 'DELIVERED', 'RETURNED'],
  DELIVERED: ['RETURNED'],
  CANCELLED: [],
  RETURNED: [],
};

export function canTransitionOrder(from: OrderStatus, to: OrderStatus): boolean {
  return ORDER_TRANSITIONS[from].includes(to);
}

export function canTransitionPickList(from: PickListStatus, to: PickListStatus): boolean {
  return PICK_LIST_TRANSITIONS[from].includes(to);
}

export function canTransitionPackage(from: PackageStatus, to: PackageStatus): boolean {
  return PACKAGE_TRANSITIONS[from].includes(to);
}

export function canTransitionDispatch(from: DispatchStatus, to: DispatchStatus): boolean {
  return DISPATCH_TRANSITIONS[from].includes(to);
}

/** Tracking event → dispatch status effect (docs/04 §5.5). */
export function dispatchStatusForTrackingEvent(
  current: DispatchStatus,
  event: TrackingEventStatus,
): DispatchStatus {
  if (event === 'PICKED_UP') return 'IN_TRANSIT';
  if (event === 'OUT_FOR_DELIVERY') return 'IN_TRANSIT';
  if (event === 'IN_TRANSIT') return 'IN_TRANSIT';
  if (event === 'AWAITING_PICKUP') return 'AWAITING_PICKUP';
  if (event === 'DELIVERED') return 'DELIVERED';
  if (event === 'EXCEPTION') return 'EXCEPTION';
  if (event === 'RETURNED') return current === 'EXCEPTION' ? 'RETURNED' : current;
  return current;
}
