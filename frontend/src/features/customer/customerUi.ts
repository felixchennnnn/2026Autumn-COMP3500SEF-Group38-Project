import type { CustomerShipmentEvent, TrackingEventStatus } from '@wms/shared';
import type { TrackingMapPoint } from '../../components/TrackingMap';
import type { Language } from '../../i18n/LanguageProvider';
import { customerStatusLabel } from '../../i18n/statusLabels';
import { eventHexColor } from '../../lib/eventColors';
import { formatDateTime } from '../../lib/format';

export const STAGE_INDEX: Record<string, number> = {
  PREPARING: 0,
  IN_TRANSIT: 1,
  OUT_FOR_DELIVERY: 2,
  AWAITING_PICKUP: 3,
  DELIVERED: 4,
};

export const STAGE_COLOR: Record<string, string> = {
  PREPARING: 'default',
  IN_TRANSIT: 'blue',
  OUT_FOR_DELIVERY: 'cyan',
  AWAITING_PICKUP: 'orange',
  DELIVERED: 'green',
  EXCEPTION: 'red',
  RETURNED: 'volcano',
  CANCELLED: 'default',
};

export const ABNORMAL_STAGES = new Set(['EXCEPTION', 'RETURNED', 'CANCELLED']);

export function eventColor(status: TrackingEventStatus): string {
  if (status === 'DELIVERED') return 'green';
  if (status === 'EXCEPTION' || status === 'RETURNED') return 'red';
  if (status === 'AWAITING_PICKUP') return 'orange';
  return 'blue';
}

export function customerStepItems(language: Language) {
  return ['PREPARING', 'IN_TRANSIT', 'OUT_FOR_DELIVERY', 'AWAITING_PICKUP', 'DELIVERED'].map(
    (stage) => ({ title: customerStatusLabel(language, stage) }),
  );
}

export function shipmentMapPoints(
  events: CustomerShipmentEvent[],
  language: Language,
): TrackingMapPoint[] {
  return events
    .filter(
      (event): event is CustomerShipmentEvent & { lat: number; lng: number } =>
        typeof event.lat === 'number' && typeof event.lng === 'number',
    )
    .map((event) => ({
      lat: event.lat,
      lng: event.lng,
      title: `${customerStatusLabel(language, event.status)}${
        event.location ? ` · ${event.location}` : ''
      }`,
      description: event.description ?? undefined,
      timeText: event.occurredAt ? formatDateTime(event.occurredAt, language) : undefined,
      color: eventHexColor(event.status),
    }));
}

export async function copyToClipboard(text: string): Promise<void> {
  if (!navigator.clipboard?.writeText) throw new Error('clipboard unavailable');
  await navigator.clipboard.writeText(text);
}
