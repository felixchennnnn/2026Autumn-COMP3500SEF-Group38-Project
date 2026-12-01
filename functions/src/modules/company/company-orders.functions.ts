import { onCall, type CallableRequest } from 'firebase-functions/v2/https';
import type { DocumentData, QueryDocumentSnapshot } from 'firebase-admin/firestore';
import {
  cancelCompanyOrderInput,
  createCompanyOrderInput,
  type CompanyCatalogItem,
  type CompanyOrderSummary,
  type CustomerShipmentEvent,
  type CustomerShipmentPackage,
  type DispatchStatus,
  type OrderStatus,
  type PackageStatus,
  type PickListStatus,
  type TrackingEventStatus,
} from '../../shared/domain';
import { db, dateKey, FieldValue, Timestamp } from '../../shared/firestore';
import { appError } from '../../shared/app-error';
import { mapDomainErrors } from '../../shared/map-domain-errors';
import { auditData } from '../../shared/audit';
import { hashRequest } from '../../shared/idempotency';
import { DomainError } from '../../core/domain-error';
import { assertOrderTransition } from '../../core/order-state';
import { requireCompanyContext } from './company-context';
import { allocateLocations, latestDispatch, timestampMs, toIso } from './company-shared';
import { deriveCustomerStage } from '../customer/customer-stage';
import { inventoryDocId } from '../../inventory/ids';

function requestId(request: CallableRequest): string | undefined {
  const value = request.rawRequest?.headers?.['x-request-id'];
  return typeof value === 'string' ? value : undefined;
}

async function readEvents(
  dispatch: QueryDocumentSnapshot<DocumentData>,
): Promise<CustomerShipmentEvent[]> {
  const snap = await dispatch.ref
    .collection('trackingEvents')
    .orderBy('occurredAt', 'asc')
    .get();
  return snap.docs.map((event) => ({
    status: event.get('status') as TrackingEventStatus,
    location: (event.get('location') as string | null) ?? null,
    description: (event.get('description') as string | null) ?? null,
    occurredAt: toIso(event.get('occurredAt')),
  }));
}

function parseReservationItems(raw: unknown): { skuId: string; qty: number }[] {
  if (!Array.isArray(raw) || raw.length === 0) {
    throw new DomainError('VALIDATION_ERROR', { message: '保留紀錄沒有品項' });
  }
  return (raw as { skuId?: unknown; qty?: unknown }[]).map((item) => {
    const skuId = String(item.skuId ?? '');
    const qty = Number(item.qty ?? 0);
    if (!skuId || !Number.isInteger(qty) || qty <= 0) {
      throw new DomainError('VALIDATION_ERROR', { message: '保留紀錄品項格式錯誤' });
    }
    return { skuId, qty };
  });
}

/**
 * Company order creation: validates stock, reserves inventory, creates a
 * pick list for an active packer, and records audit/idempotency documents.
 * Only the caller's own company is touched.
 */
export const createCompanyOrder = onCall({ region: 'asia-east1' }, async (request) => {
  const context = await requireCompanyContext(
    request,
    'COMPANY_ADMIN',
    'COMPANY_STAFF',
  );
  const parsed = createCompanyOrderInput.safeParse(request.data);
  if (!parsed.success) throw appError('VALIDATION_ERROR', { issues: parsed.error.issues });
  const input = parsed.data;
  const requestedCustomerEmail = input.customerEmail?.trim().toLowerCase() ?? '';

  return mapDomainErrors(async () =>
    db.runTransaction(async (tx) => {
      const idemRef = db.doc(`idempotencyKeys/${input.idempotencyKey}`);
      const idemSnap = await tx.get(idemRef);
      const requestHash = hashRequest(input);
      if (idemSnap.exists) {
        if (idemSnap.get('requestHash') !== requestHash) {
          throw new DomainError('IDEMPOTENCY_KEY_REUSED');
        }
        return { data: idemSnap.get('response') };
      }

      const companySnap = await tx.get(db.doc(`companies/${context.companyId}`));
      if (companySnap.exists && companySnap.get('active') !== true) {
        throw new DomainError('INVALID_STATE', { reason: 'COMPANY_INACTIVE' });
      }

      const packerSnap = await tx.get(
        db.collection('users').where('role', '==', 'PACKER').limit(10),
      );
      const packerDoc = packerSnap.docs.find((doc) => doc.get('active') === true);
      if (!packerDoc) {
        throw new DomainError('INVALID_STATE', { reason: 'NO_PACKER_AVAILABLE' });
      }

      const companyLocationSnap = await tx.get(
        db.collection('inventoryLocations').where('companyId', '==', context.companyId),
      );
      const locationsBySku = new Map<
        string,
        { locationCode: string; qty: number }[]
      >();
      for (const doc of companyLocationSnap.docs) {
        const skuId = String(doc.get('skuId') ?? '');
        const locationCode = String(doc.get('locationCode') ?? '');
        const qty = Number(doc.get('qty') ?? 0);
        if (!skuId || !locationCode || qty <= 0) continue;
        const list = locationsBySku.get(skuId) ?? [];
        list.push({ locationCode, qty });
        locationsBySku.set(skuId, list);
      }

      const orderItems: {
        skuId: string;
        name: string;
        qty: number;
        onHand: number;
        reserved: number;
        locations: { locationCode: string; qty: number }[];
      }[] = [];

      for (const item of input.items) {
        const skuSnap = await tx.get(db.doc(`skus/${item.skuId}`));
        if (!skuSnap.exists || skuSnap.get('active') !== true) {
          throw new DomainError('NOT_FOUND', {
            skuId: item.skuId,
            reason: 'SKU_NOT_FOUND',
          });
        }

        const inventorySnap = await tx.get(
          db.doc(`inventory/${inventoryDocId(context.companyId, item.skuId)}`),
        );
        if (!inventorySnap.exists) {
          throw new DomainError('INSUFFICIENT_AVAILABLE_STOCK', {
            shortages: [{ skuId: item.skuId, required: item.qty, available: 0 }],
          });
        }
        const onHand = Number(inventorySnap.get('onHand') ?? 0);
        const reserved = Number(inventorySnap.get('reserved') ?? 0);
        const available = Math.max(0, onHand - reserved);
        if (available < item.qty) {
          throw new DomainError('INSUFFICIENT_AVAILABLE_STOCK', {
            shortages: [
              { skuId: item.skuId, required: item.qty, available },
            ],
          });
        }

        const locationBalances = locationsBySku.get(item.skuId) ?? [];
        const allocations = allocateLocations(locationBalances, item.qty);
        if (!allocations) {
          const locationQty = locationBalances.reduce(
            (sum, location) => sum + location.qty,
            0,
          );
          throw new DomainError('INSUFFICIENT_AVAILABLE_STOCK', {
            shortages: [
              { skuId: item.skuId, required: item.qty, available, locationQty },
            ],
          });
        }

        orderItems.push({
          skuId: item.skuId,
          name: String(skuSnap.get('name') ?? item.skuId),
          qty: item.qty,
          onHand,
          reserved,
          locations: allocations,
        });
      }

      const day = dateKey();
      const orderCounterRef = db.doc(`counters/order-${day}`);
      const pickCounterRef = db.doc(`counters/pick-list-${day}`);
      const [orderCounterSnap, pickCounterSnap] = await Promise.all([
        tx.get(orderCounterRef),
        tx.get(pickCounterRef),
      ]);
      const orderSeq =
        Number(orderCounterSnap.exists ? orderCounterSnap.get('value') ?? 0 : 0) + 1;
      const pickSeq =
        Number(pickCounterSnap.exists ? pickCounterSnap.get('value') ?? 0 : 0) + 1;
      const orderNo = `ORD-${day}-${String(orderSeq).padStart(4, '0')}`;
      const pickListNo = `PL-${day}-${String(pickSeq).padStart(4, '0')}`;

      // Link the order to a real customer account when the company supplies an
      // email. If no account exists yet, the email alone is enough for the
      // customer portal once that person signs in with the same email.
      let customerEmail = context.email;
      let customerUid: string | null = context.uid;
      let customerName = context.companyName;
      if (requestedCustomerEmail) {
        customerEmail = requestedCustomerEmail;
        customerUid = null;
        const customerSnap = await tx.get(
          db.collection('users').where('email', '==', requestedCustomerEmail).limit(1),
        );
        const customerDoc = customerSnap.docs.find(
          (doc) => doc.get('role') === 'CUSTOMER' && doc.get('active') !== false,
        );
        if (customerDoc) {
          customerUid = customerDoc.id;
          customerName = String(
            customerDoc.get('name') ?? customerDoc.get('email') ?? requestedCustomerEmail,
          );
        }
      }

      // ---- writes ----
      tx.set(
        orderCounterRef,
        { value: orderSeq, updatedAt: FieldValue.serverTimestamp() },
        { merge: true },
      );
      tx.set(
        pickCounterRef,
        { value: pickSeq, updatedAt: FieldValue.serverTimestamp() },
        { merge: true },
      );

      const orderRef = db.doc(`orders/${orderNo}`);
      tx.create(orderRef, {
        orderNo,
        status: 'ALLOCATED' as const,
        companyId: context.companyId,
        companyName: context.companyName,
        customerName,
        customerEmail,
        customerUid,
        createdBy: context.uid,
        note: input.note?.trim() || null,
        destination: input.destination?.trim() || '香港',
        warehouseId: 'WH-01',
        hasShortage: false,
        version: 1,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });

      for (const item of orderItems) {
        tx.create(orderRef.collection('items').doc(item.skuId), {
          orderItemId: item.skuId,
          skuId: item.skuId,
          skuCode: item.skuId,
          name: item.name,
          requiredQty: item.qty,
          pickedQty: 0,
          packagedQty: 0,
          packedQty: 0,
        });
      }

      const pickListRef = db.doc(`pickLists/${pickListNo}`);
      const packerName = String(
        packerDoc.get('name') ?? packerDoc.get('email') ?? packerDoc.id,
      );
      tx.create(pickListRef, {
        pickListNo,
        orderNo,
        assigneeId: packerDoc.id,
        assigneeName: packerName,
        status: 'ASSIGNED' as const,
        companyId: context.companyId,
        companyName: context.companyName,
        version: 1,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });
      for (const item of orderItems) {
        for (const allocation of item.locations) {
          tx.create(
            pickListRef.collection('items').doc(`${item.skuId}_${allocation.locationCode}`),
            {
              orderItemId: item.skuId,
              skuCode: item.skuId,
              name: item.name,
              locationCode: allocation.locationCode,
              requiredQty: allocation.qty,
              pickedQty: 0,
              shortQty: 0,
              shortageReason: null,
              shortageNote: null,
            },
          );
        }
      }

      for (const item of orderItems) {
        const afterReserved = item.reserved + item.qty;
        tx.update(
          db.doc(`inventory/${inventoryDocId(context.companyId, item.skuId)}`),
          {
            reserved: afterReserved,
            available: item.onHand - afterReserved,
            updatedAt: FieldValue.serverTimestamp(),
          },
        );
        tx.create(db.collection('stockMovements').doc(), {
          companyId: context.companyId,
          skuId: item.skuId,
          type: 'RESERVATION',
          qty: item.qty,
          refType: 'reservation',
          refId: orderNo,
          orderNo,
          before: { onHand: item.onHand, reserved: item.reserved },
          after: { onHand: item.onHand, reserved: afterReserved },
          createdAt: FieldValue.serverTimestamp(),
        });
      }

      tx.create(db.doc(`reservations/${orderNo}`), {
        orderNo,
        companyId: context.companyId,
        status: 'ACTIVE' as const,
        items: orderItems.map((item) => ({ skuId: item.skuId, qty: item.qty })),
        reason: 'COMPANY_ORDER',
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });

      tx.create(
        db.collection('auditLogs').doc(),
        auditData({
          actorUid: context.uid,
          actorRole: context.role,
          action: 'COMPANY_ORDER_CREATED',
          entityType: 'order',
          entityId: orderNo,
          after: {
            companyId: context.companyId,
            items: input.items,
            pickListNo,
            packerId: packerDoc.id,
            customerEmail,
            customerUid,
          },
          requestId: requestId(request),
        }),
      );

      const response = {
        orderNo,
        pickListNo,
        status: 'ALLOCATED' as const,
        packerName,
        items: orderItems.map((item) => ({ skuId: item.skuId, qty: item.qty })),
      };
      tx.set(idemRef, {
        key: input.idempotencyKey,
        uid: context.uid,
        endpoint: 'createCompanyOrder',
        requestHash,
        response,
        createdAt: FieldValue.serverTimestamp(),
        expiresAt: Timestamp.fromMillis(Date.now() + 24 * 3600 * 1000),
      });

      return { data: response };
    }),
  );
});

/** Tenant-scoped order list for the company portal. */
export const listCompanyOrders = onCall({ region: 'asia-east1' }, async (request) => {
  const context = await requireCompanyContext(
    request,
    'COMPANY_ADMIN',
    'COMPANY_STAFF',
  );

  const orderSnap = await db
    .collection('orders')
    .where('companyId', '==', context.companyId)
    .limit(200)
    .get();

  const orders: CompanyOrderSummary[] = [];
  for (const orderDoc of orderSnap.docs) {
    const order = orderDoc.data();
    const [itemsSnap, packageSnap, dispatchSnap, pickListSnap, activeSnap] =
      await Promise.all([
        orderDoc.ref.collection('items').get(),
        db.collection('packages').where('orderNo', '==', orderDoc.id).get(),
        db.collection('dispatchOrders').where('orderNo', '==', orderDoc.id).get(),
        db.collection('pickLists').where('orderNo', '==', orderDoc.id).get(),
        db.doc(`activeDispatchByOrder/${orderDoc.id}`).get(),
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
    const stage = deriveCustomerStage(
      orderStatus,
      dispatchStatus,
      latestEvent?.status ?? null,
    );

    const awaitingEvent = [...events]
      .reverse()
      .find((event) => event.status === 'AWAITING_PICKUP');
    const showPickupInfo = stage === 'OUT_FOR_DELIVERY' || stage === 'AWAITING_PICKUP';
    const pickupCode = showPickupInfo
      ? ((dispatch?.get('pickupCode') as string | null) ?? null)
      : null;
    const pickupLocation = showPickupInfo
      ? awaitingEvent?.location ??
        (dispatch?.get('pickupLocation') as string | null) ??
        (order.destination as string | null) ??
        null
      : null;

    const pickLists = [...pickListSnap.docs].sort(
      (a, b) => timestampMs(b.get('createdAt')) - timestampMs(a.get('createdAt')),
    );
    const latestPick = pickLists[0] ?? null;
    const canCancel =
      ['CREATED', 'ALLOCATED'].includes(orderStatus) &&
      !pickLists.some((pick) =>
        ['IN_PROGRESS', 'COMPLETED'].includes(String(pick.get('status'))),
      );

    const items = itemsSnap.docs.map((item) => ({
      name: String(item.get('name') ?? item.get('skuCode') ?? item.id),
      qty: Number(item.get('requiredQty') ?? 0),
    }));

    const packages: CustomerShipmentPackage[] = packageSnap.docs
      .filter((pkg) => pkg.get('status') !== 'VOID')
      .map((pkg) => ({
        packageNo: pkg.id,
        status: String(pkg.get('status')) as PackageStatus,
      }))
      .sort((a, b) => a.packageNo.localeCompare(b.packageNo));

    const lastUpdateAt =
      latestEvent?.occurredAt ??
      toIso(dispatch?.get('updatedAt')) ??
      toIso(order.updatedAt);

    orders.push({
      orderNo: orderDoc.id,
      companyId: String(order.companyId ?? context.companyId),
      companyName: String(order.companyName ?? context.companyName),
      customerEmail: (order.customerEmail as string | null) ?? null,
      orderStatus,
      stage,
      destination: String(order.destination ?? '香港'),
      note: (order.note as string | null) ?? undefined,
      createdAt: toIso(order.createdAt),
      updatedAt: lastUpdateAt,
      dispatchNo: dispatch?.id ?? null,
      trackingNo: (dispatch?.get('trackingNo') as string | null) ?? null,
      carrierName: (dispatch?.get('carrierName') as string | null) ?? null,
      pickupCode,
      pickupLocation,
      canCancel,
      pickListNo: latestPick?.id ?? null,
      pickListStatus: latestPick
        ? (String(latestPick.get('status')) as PickListStatus)
        : null,
      items,
      events,
      packages,
    });
  }

  orders.sort((a, b) => (b.updatedAt ?? '').localeCompare(a.updatedAt ?? ''));
  return { data: { orders } };
});

/** Active SKU catalog with current availability for the create-order form. */
export const listCompanyCatalog = onCall({ region: 'asia-east1' }, async (request) => {
  const context = await requireCompanyContext(
    request,
    'COMPANY_ADMIN',
    'COMPANY_STAFF',
  );

  const [skusSnap, inventorySnap] = await Promise.all([
    db.collection('skus').where('active', '==', true).get(),
    db.collection('inventory').where('companyId', '==', context.companyId).get(),
  ]);
  const availableBySku = new Map(
    inventorySnap.docs.map((doc) => [
      String(doc.get('skuId') ?? doc.id.split('__')[1] ?? doc.id),
      Number(doc.get('available') ?? 0),
    ]),
  );

  const items: CompanyCatalogItem[] = skusSnap.docs
    .map((doc) => ({
      skuId: doc.id,
      name: String(doc.get('name') ?? doc.id),
      barcode: (doc.get('barcode') as string | null) ?? undefined,
      uom: String(doc.get('uom') ?? 'EA'),
      available: availableBySku.get(doc.id) ?? 0,
    }))
    .sort((a, b) => a.skuId.localeCompare(b.skuId));

  return { data: { items } };
});

/** Cancel a company order before picking starts and release its reservation. */
export const cancelCompanyOrder = onCall({ region: 'asia-east1' }, async (request) => {
  const context = await requireCompanyContext(
    request,
    'COMPANY_ADMIN',
    'COMPANY_STAFF',
  );
  const parsed = cancelCompanyOrderInput.safeParse(request.data);
  if (!parsed.success) throw appError('VALIDATION_ERROR', { issues: parsed.error.issues });
  const input = parsed.data;

  return mapDomainErrors(async () =>
    db.runTransaction(async (tx) => {
      const orderRef = db.doc(`orders/${input.orderNo}`);
      const orderSnap = await tx.get(orderRef);
      if (!orderSnap.exists) {
        throw new DomainError('NOT_FOUND', { orderNo: input.orderNo });
      }
      if (orderSnap.get('companyId') !== context.companyId) {
        throw new DomainError('FORBIDDEN');
      }
      const orderStatus = orderSnap.get('status') as OrderStatus;
      assertOrderTransition(orderStatus, 'CANCELLED');

      const [pickListsSnap, reservationSnap] = await Promise.all([
        tx.get(db.collection('pickLists').where('orderNo', '==', input.orderNo)),
        tx.get(db.doc(`reservations/${input.orderNo}`)),
      ]);

      if (
        pickListsSnap.docs.some((pick) =>
          ['IN_PROGRESS', 'COMPLETED'].includes(String(pick.get('status'))),
        )
      ) {
        throw new DomainError('INVALID_STATE', {
          reason: 'ORDER_IN_PROGRESS',
          orderNo: input.orderNo,
        });
      }

      const releasePlans: {
        skuId: string;
        qty: number;
        onHand: number;
        reserved: number;
      }[] = [];
      const reservationActive =
        reservationSnap.exists && reservationSnap.get('status') === 'ACTIVE';
      if (reservationActive) {
        for (const item of parseReservationItems(reservationSnap.get('items'))) {
          const inventorySnap = await tx.get(
            db.doc(`inventory/${inventoryDocId(context.companyId, item.skuId)}`),
          );
          if (!inventorySnap.exists) {
            throw new DomainError('NOT_FOUND', {
              companyId: context.companyId,
              skuId: item.skuId,
              reason: 'INVENTORY_NOT_FOUND',
            });
          }
          releasePlans.push({
            skuId: item.skuId,
            qty: item.qty,
            onHand: Number(inventorySnap.get('onHand') ?? 0),
            reserved: Number(inventorySnap.get('reserved') ?? 0),
          });
        }
      }

      // ---- writes ----
      for (const pick of pickListsSnap.docs) {
        if (String(pick.get('status')) === 'ASSIGNED') {
          tx.update(pick.ref, {
            status: 'CANCELLED',
            cancelReason: input.reason?.trim() || null,
            cancelledBy: context.uid,
            cancelledAt: FieldValue.serverTimestamp(),
            version: FieldValue.increment(1),
            updatedAt: FieldValue.serverTimestamp(),
          });
        }
      }

      for (const plan of releasePlans) {
        const afterReserved = Math.max(0, plan.reserved - plan.qty);
        tx.update(
          db.doc(`inventory/${inventoryDocId(context.companyId, plan.skuId)}`),
          {
            reserved: afterReserved,
            available: plan.onHand - afterReserved,
            updatedAt: FieldValue.serverTimestamp(),
          },
        );
        tx.create(db.collection('stockMovements').doc(), {
          companyId: context.companyId,
          skuId: plan.skuId,
          type: 'RESERVATION_RELEASE',
          qty: plan.qty,
          refType: 'reservation',
          refId: input.orderNo,
          orderNo: input.orderNo,
          before: { onHand: plan.onHand, reserved: plan.reserved },
          after: { onHand: plan.onHand, reserved: afterReserved },
          createdAt: FieldValue.serverTimestamp(),
        });
      }
      if (reservationActive) {
        tx.update(reservationSnap.ref, {
          status: 'RELEASED',
          reason: input.reason?.trim() || 'COMPANY_CANCELLED',
          releasedBy: context.uid,
          releasedAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
        });
      }

      tx.update(orderRef, {
        status: 'CANCELLED',
        cancelReason: input.reason?.trim() || null,
        cancelledBy: context.uid,
        cancelledAt: FieldValue.serverTimestamp(),
        version: FieldValue.increment(1),
        updatedAt: FieldValue.serverTimestamp(),
      });
      tx.create(
        db.collection('auditLogs').doc(),
        auditData({
          actorUid: context.uid,
          actorRole: context.role,
          action: 'COMPANY_ORDER_CANCELLED',
          entityType: 'order',
          entityId: input.orderNo,
          before: { status: orderStatus },
          after: { status: 'CANCELLED', reason: input.reason?.trim() || null },
          requestId: requestId(request),
        }),
      );

      return {
        data: {
          orderNo: input.orderNo,
          status: 'CANCELLED' as const,
        },
      };
    }),
  );
});
