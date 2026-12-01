import type {
  CustomerShipmentStage,
  DispatchStatus,
  OrderStatus,
  TrackingEventStatus,
} from '../../shared/domain';

/**
 * Collapse internal order/dispatch states into the simple milestones a
 * customer understands (JD-style logistics progress).
 */
export function deriveCustomerStage(
  orderStatus: OrderStatus,
  dispatchStatus: DispatchStatus | null,
  latestEventStatus: TrackingEventStatus | null,
): CustomerShipmentStage {
  if (latestEventStatus === 'RETURNED') return 'RETURNED';

  if (
    latestEventStatus === 'DELIVERED' ||
    dispatchStatus === 'DELIVERED' ||
    orderStatus === 'DELIVERED'
  ) {
    return 'DELIVERED';
  }

  if (latestEventStatus === 'AWAITING_PICKUP' || dispatchStatus === 'AWAITING_PICKUP') {
    return 'AWAITING_PICKUP';
  }

  if (latestEventStatus === 'OUT_FOR_DELIVERY') return 'OUT_FOR_DELIVERY';

  if (latestEventStatus === 'EXCEPTION' || dispatchStatus === 'EXCEPTION') {
    return 'EXCEPTION';
  }

  if (dispatchStatus === 'RETURNED' || orderStatus === 'RETURNED') return 'RETURNED';
  if (orderStatus === 'CANCELLED') return 'CANCELLED';

  if (latestEventStatus === 'PICKED_UP' || latestEventStatus === 'IN_TRANSIT') {
    return 'IN_TRANSIT';
  }
  if (dispatchStatus === 'HANDED_OVER' || dispatchStatus === 'IN_TRANSIT') {
    return 'IN_TRANSIT';
  }

  return 'PREPARING';
}
