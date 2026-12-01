import { onCall } from 'firebase-functions/v2/https';
import type { DocumentData, QueryDocumentSnapshot } from 'firebase-admin/firestore';
import { db } from '../../shared/firestore';
import { appError } from '../../shared/app-error';
import { requireRole } from '../../shared/roles';
import type {
  CustomerShipmentEvent,
  CustomerShipmentItem,
  CustomerShipmentPackage,
  CustomerShipmentSummary,
  DispatchStatus,
  OrderStatus,
  PackageStatus,
  TrackingEventStatus,
} from '../../shared/domain';
import { deriveCustomerStage } from './customer-stage';

function timestampMs(value: unknown): number {
  if (!value) return 0;
  if (typeof value === 'object' && value !== null && 'toDate' in value) {
    return (value as { toDate: () => Date }).toDate().getTime();
  }
  if (value instanceof Date) return value.getTime();
  return 0;
}

function toIso(value: unknown): string | null {
  if (!value) return null;
  if (typeof value === 'string') return value;
  if (typeof value === 'object' && value !== null && 'toDate' in value) {
    return (value as { toDate: () => Date }).toDate().toISOString();
  }
  if (value instanceof Date) return value.toISOString();
  return null;
}

function latestDispatch(
  docs: QueryDocumentSnapshot<DocumentData>[],
  activeDispatchNo: string | null,
): QueryDocumentSnapshot<DocumentData> | null {
  if (activeDispatchNo) {
    const active = docs.find((doc) => doc.id === activeDispatchNo);
    if (active) return active;
  }
  const sorted = [...docs].sort(
    (a, b) => timestampMs(b.get('updatedAt')) - timestampMs(a.get('updatedAt')),
  );
  return sorted.find((doc) => doc.get('status') !== 'CANCELLED') ?? sorted[0] ?? null;
}

async function readEvents(
  dispatch: QueryDocumentSnapshot<DocumentData>,
): Promise<CustomerShipmentEvent[]> {
  const snap = await dispatch.ref.collection('trackingEvents').orderBy('occurredAt', 'asc').get();
  return snap.docs.map((event) => ({
    status: event.get('status') as TrackingEventStatus,
    location: (event.get('location') as string | null) ?? null,
    description: (event.get('description') as string | null) ?? null,
    occurredAt: toIso(event.get('occurredAt')),
    lat: typeof event.get('lat') === 'number' ? (event.get('lat') as number) : null,
    lng: typeof event.get('lng') === 'number' ? (event.get('lng') as number) : null,
  }));
}

/**
 * Customer portal feed. Returns only orders owned by the signed-in customer
 * (matched by customerUid or customerEmail), enriched with a simplified
 * JD-style milestone, the latest tracking events and the pickup code.
 */
export const listMyShipments = onCall({ region: 'asia-east1' }, async (request) => {
  const uid = requireRole(request, 'CUSTOMER');
  const email = String(request.auth?.token.email ?? '')
    .trim()
    .toLowerCase();
  if (!email) throw appError('UNAUTHORIZED');

  const [byEmail, byUid] = await Promise.all([
    db.collection('orders').where('customerEmail', '==', email).get(),
    db.collection('orders').where('customerUid', '==', uid).get(),
  ]);
  const orderDocs = new Map<string, QueryDocumentSnapshot<DocumentData>>();
  for (const doc of [...byEmail.docs, ...byUid.docs]) orderDocs.set(doc.id, doc);

  const shipments: CustomerShipmentSummary[] = [];

  for (const orderDoc of orderDocs.values()) {
    const order = orderDoc.data();
    const [dispatchSnap, activeSnap, itemsSnap, packageSnap] = await Promise.all([
      db.collection('dispatchOrders').where('orderNo', '==', orderDoc.id).get(),
      db.doc(`activeDispatchByOrder/${orderDoc.id}`).get(),
      orderDoc.ref.collection('items').get(),
      db.collection('packages').where('orderNo', '==', orderDoc.id).get(),
    ]);

    const activeDispatchNo =
      activeSnap.exists && activeSnap.get('active') === true
        ? String(activeSnap.get('dispatchNo') ?? '')
        : null;
    const dispatch = latestDispatch(dispatchSnap.docs, activeDispatchNo);
    const events = dispatch ? await readEvents(dispatch) : [];
    const latestEvent = events.length > 0 ? events[events.length - 1]! : null;

    const orderStatus = String(order.status) as OrderStatus;
    const dispatchStatus = dispatch ? (dispatch.get('status') as DispatchStatus) : null;
    const stage = deriveCustomerStage(orderStatus, dispatchStatus, latestEvent?.status ?? null);

    const signedEvent = [...events]
      .reverse()
      .find((event) => event.status === 'DELIVERED');
    const awaitingEvent = [...events]
      .reverse()
      .find((event) => event.status === 'AWAITING_PICKUP');
    const showPickupInfo = stage === 'OUT_FOR_DELIVERY' || stage === 'AWAITING_PICKUP';
    const pickupCode = showPickupInfo ? ((dispatch?.get('pickupCode') as string | null) ?? null) : null;
    const pickupLocation = showPickupInfo
      ? awaitingEvent?.location ??
        (dispatch?.get('pickupLocation') as string | null) ??
        (order.destination as string | null) ??
        null
      : null;

    const items: CustomerShipmentItem[] = itemsSnap.docs.map((item) => ({
      name: String(item.get('name') ?? item.get('skuCode') ?? item.id),
      qty: Number(item.get('requiredQty') ?? item.get('packedQty') ?? 0),
    }));

    const packages: CustomerShipmentPackage[] = packageSnap.docs
      .filter((pkg) => pkg.get('status') !== 'VOID')
      .map((pkg) => ({
        packageNo: pkg.id,
        status: String(pkg.get('status')) as PackageStatus,
      }))
      .sort((a, b) => a.packageNo.localeCompare(b.packageNo));

    shipments.push({
      orderNo: orderDoc.id,
      customerName: String(order.customerName ?? ''),
      orderStatus,
      stage,
      dispatchNo: dispatch?.id ?? null,
      trackingNo: (dispatch?.get('trackingNo') as string | null) ?? null,
      carrierName: (dispatch?.get('carrierName') as string | null) ?? null,
      plateNo: (dispatch?.get('plateNo') as string | null) ?? null,
      pickupCode,
      pickupLocation,
      destination: (order.destination as string | null) ?? null,
      signedAt: signedEvent?.occurredAt ?? null,
      lastUpdateAt:
        latestEvent?.occurredAt ??
        toIso(dispatch?.get('updatedAt')) ??
        toIso(order.updatedAt),
      events,
      items,
      packages,
    });
  }

  shipments.sort((a, b) => (b.lastUpdateAt ?? '').localeCompare(a.lastUpdateAt ?? ''));
  return { data: { shipments } };
});
