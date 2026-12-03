import { randomInt } from 'node:crypto';
import { onCall } from 'firebase-functions/v2/https';
import {
  addTrackingEventInput,
  assignCarrierFleetInput,
  cancelDispatchInput,
  confirmHandoverInput,
  createDispatchInput,
  searchDispatchesInput,
  dispatchStatusForTrackingEvent,
  type DispatchStatus,
  type OrderStatus,
  type PackageStatus,
  type TrackingEventStatus,
} from '../../shared/domain';
import type { DocumentReference } from 'firebase-admin/firestore';
import { db, dateKey, FieldValue, Timestamp } from '../../shared/firestore';
import { appError } from '../../shared/app-error';
import { mapDomainErrors } from '../../shared/map-domain-errors';
import { requireRole, requireRoleWithIdentity } from '../../shared/roles';
import { assertVersion } from '../../shared/version';
import { auditData } from '../../shared/audit';
import { hashRequest } from '../../shared/idempotency';
import { DomainError } from '../../core/domain-error';
import { assertDispatchTransition } from '../../core/dispatch-state';
import { assertOrderTransition } from '../../core/order-state';
import { assertTrackingEventSemantics } from '../../core/tracking-state';
import {
  assertFleetCarrier,
  assertHandoverDiscrepancy,
  assertSamePackageSet,
} from '../../core/validators';
import { inventoryPort } from '../../inventory';

function requestId(request: Parameters<typeof requireRole>[0]): string | undefined {
  const value = request.rawRequest?.headers?.['x-request-id'];
  return typeof value === 'string' ? value : undefined;
}

/** 6-digit pickup code shown to the customer when the parcel reaches the pickup point. */
function generatePickupCode(): string {
  return String(randomInt(0, 1_000_000)).padStart(6, '0');
}

export const createDispatch = onCall({ region: 'asia-east1' }, async (request) => {
  const uid = requireRole(request, 'LOGISTICS_COORDINATOR');
  const parsed = createDispatchInput.safeParse(request.data);
  if (!parsed.success) throw appError('VALIDATION_ERROR', { issues: parsed.error.issues });
  const input = parsed.data;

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

      const orderRef = db.doc(`orders/${input.orderNo}`);
      const orderSnap = await tx.get(orderRef);
      if (!orderSnap.exists) throw new DomainError('NOT_FOUND', { orderNo: input.orderNo });
      const order = orderSnap.data() as {
        status: OrderStatus;
        destination?: string | null;
        companyId?: string | null;
        companyName?: string | null;
      };
      if (order.status !== 'PACKED') {
        throw new DomainError('INVALID_STATE', { currentStatus: order.status });
      }

      const packageSnaps = [];
      for (const packageNo of input.packageNos) {
        const snap = await tx.get(db.doc(`packages/${packageNo}`));
        if (!snap.exists) throw new DomainError('NOT_FOUND', { packageNo });
        const pkg = snap.data() as { orderNo: string; status: PackageStatus };
        if (pkg.orderNo !== input.orderNo) {
          throw new DomainError('MULTI_ORDER_NOT_SUPPORTED', { packageNo });
        }
        if (pkg.status !== 'LABELED') {
          throw new DomainError('PACKAGE_NOT_LABELED', { packageNo });
        }
        packageSnaps.push({ packageNo, ...pkg });
      }

      const labeledSnap = await tx.get(
        db
          .collection('packages')
          .where('orderNo', '==', input.orderNo)
          .where('status', '==', 'LABELED'),
      );
      assertSamePackageSet(
        input.packageNos,
        labeledSnap.docs.map((doc) => doc.id),
      );

      const activeRef = db.doc(`activeDispatchByOrder/${input.orderNo}`);
      const activeSnap = await tx.get(activeRef);
      if (activeSnap.exists && activeSnap.get('active') === true) {
        throw new DomainError('INVALID_STATE', { reason: 'ORDER_ALREADY_DISPATCHED' });
      }

      for (const packageNo of input.packageNos) {
        const lockSnap = await tx.get(db.doc(`packageDispatchLocks/${packageNo}`));
        if (lockSnap.exists && lockSnap.get('active') === true) {
          throw new DomainError('PACKAGE_ALREADY_DISPATCHED', { packageNo });
        }
      }

      let carrierName: string | null = null;
      let plateNo: string | null = null;
      if (input.carrierId && input.fleetId) {
        const carrierSnap = await tx.get(db.doc(`carriers/${input.carrierId}`));
        if (!carrierSnap.exists || carrierSnap.get('active') !== true) {
          throw new DomainError('NOT_FOUND', { carrierId: input.carrierId });
        }
        const fleetSnap = await tx.get(db.doc(`fleets/${input.fleetId}`));
        if (!fleetSnap.exists || fleetSnap.get('active') !== true) {
          throw new DomainError('NOT_FOUND', { fleetId: input.fleetId });
        }
        assertFleetCarrier(String(fleetSnap.get('carrierId')), input.carrierId);
        carrierName = String(carrierSnap.get('name') ?? '');
        plateNo = String(fleetSnap.get('plateNo') ?? '');
      }

      const day = dateKey();
      const counterRef = db.doc(`counters/dispatch-${day}`);
      const counterSnap = await tx.get(counterRef);
      const seq = Number(counterSnap.exists ? counterSnap.get('value') ?? 0 : 0) + 1;
      const dispatchNo = `DSP-${day}-${String(seq).padStart(4, '0')}`;

      let trackingKeyRef: ReturnType<typeof db.doc> | null = null;
      if (input.trackingNo) {
        trackingKeyRef = db.doc(`uniqueKeys/trackingNo_${input.trackingNo}`);
        const trackingKeySnap = await tx.get(trackingKeyRef);
        if (trackingKeySnap.exists) {
          throw new DomainError('VALIDATION_ERROR', { message: 'trackingNo 已存在' });
        }
      }

      // ---- writes ----
      tx.set(counterRef, { value: seq, updatedAt: FieldValue.serverTimestamp() }, { merge: true });

      const status: DispatchStatus = input.carrierId ? 'ASSIGNED' : 'CREATED';
      const dispatchRef = db.doc(`dispatchOrders/${dispatchNo}`);
      tx.create(dispatchRef, {
        dispatchNo,
        orderNo: input.orderNo,
        companyId: order.companyId ?? null,
        companyName: order.companyName ?? null,
        status,
        carrierId: input.carrierId ?? null,
        carrierName,
        fleetId: input.fleetId ?? null,
        plateNo,
        pickupAt: input.pickupAt ? Timestamp.fromDate(new Date(input.pickupAt)) : null,
        trackingNo: input.trackingNo ?? null,
        handedOverAt: null,
        pickupCode: generatePickupCode(),
        pickupLocation: order.destination ?? null,
        signedAt: null,
        version: 1,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });

      for (const packageNo of input.packageNos) {
        tx.create(dispatchRef.collection('packages').doc(packageNo), {
          packageNo,
          active: true,
          addedAt: FieldValue.serverTimestamp(),
        });
        tx.set(
          db.doc(`packageDispatchLocks/${packageNo}`),
          { packageNo, dispatchNo, active: true, updatedAt: FieldValue.serverTimestamp() },
          { merge: true },
        );
      }

      tx.set(
        activeRef,
        { orderNo: input.orderNo, dispatchNo, active: true, updatedAt: FieldValue.serverTimestamp() },
        { merge: true },
      );
      tx.update(orderRef, {
        status: 'READY_TO_DISPATCH',
        version: FieldValue.increment(1),
        updatedAt: FieldValue.serverTimestamp(),
      });

      if (input.trackingNo && trackingKeyRef) {
        tx.create(trackingKeyRef, {
          type: 'trackingNo',
          value: input.trackingNo,
          entityId: dispatchNo,
          createdAt: FieldValue.serverTimestamp(),
        });
      }

      tx.create(
        db.collection('auditLogs').doc(),
        auditData({
          actorUid: uid,
          actorRole: 'LOGISTICS_COORDINATOR',
          action: 'DISPATCH_CREATED',
          entityType: 'dispatchOrder',
          entityId: dispatchNo,
          after: { orderNo: input.orderNo, packageNos: input.packageNos, status },
          requestId: requestId(request),
        }),
      );

      const response = {
        dispatchNo,
        status,
        packageNos: input.packageNos,
        version: 1,
      };
      tx.set(idemRef, {
        key: input.idempotencyKey,
        uid,
        endpoint: 'createDispatch',
        requestHash,
        response,
        createdAt: FieldValue.serverTimestamp(),
        expiresAt: Timestamp.fromMillis(Date.now() + 24 * 3600 * 1000),
      });

      return { data: response };
    }),
  );
});

export const assignCarrierFleet = onCall({ region: 'asia-east1' }, async (request) => {
  const uid = requireRole(request, 'LOGISTICS_COORDINATOR');
  const parsed = assignCarrierFleetInput.safeParse(request.data);
  if (!parsed.success) throw appError('VALIDATION_ERROR', { issues: parsed.error.issues });
  const input = parsed.data;

  return mapDomainErrors(async () =>
    db.runTransaction(async (tx) => {
      const dispatchRef = db.doc(`dispatchOrders/${input.dispatchNo}`);
      const dispatchSnap = await tx.get(dispatchRef);
      if (!dispatchSnap.exists) {
        throw new DomainError('NOT_FOUND', { dispatchNo: input.dispatchNo });
      }
      const dispatch = dispatchSnap.data() as { status: DispatchStatus; version: number };
      assertVersion(dispatch.version, input.version);
      assertDispatchTransition(dispatch.status, 'ASSIGNED');

      const carrierSnap = await tx.get(db.doc(`carriers/${input.carrierId}`));
      if (!carrierSnap.exists || carrierSnap.get('active') !== true) {
        throw new DomainError('NOT_FOUND', { carrierId: input.carrierId });
      }
      const fleetSnap = await tx.get(db.doc(`fleets/${input.fleetId}`));
      if (!fleetSnap.exists || fleetSnap.get('active') !== true) {
        throw new DomainError('NOT_FOUND', { fleetId: input.fleetId });
      }
      assertFleetCarrier(String(fleetSnap.get('carrierId')), input.carrierId);

      const nextVersion = input.version + 1;
      tx.update(dispatchRef, {
        carrierId: input.carrierId,
        carrierName: String(carrierSnap.get('name') ?? ''),
        fleetId: input.fleetId,
        plateNo: String(fleetSnap.get('plateNo') ?? ''),
        pickupAt: input.pickupAt
          ? Timestamp.fromDate(new Date(input.pickupAt))
          : dispatchSnap.get('pickupAt') ?? null,
        status: 'ASSIGNED',
        version: nextVersion,
        updatedAt: FieldValue.serverTimestamp(),
      });
      tx.create(
        db.collection('auditLogs').doc(),
        auditData({
          actorUid: uid,
          actorRole: 'LOGISTICS_COORDINATOR',
          action: 'DISPATCH_ASSIGNED',
          entityType: 'dispatchOrder',
          entityId: input.dispatchNo,
          before: { carrierId: dispatchSnap.get('carrierId'), fleetId: dispatchSnap.get('fleetId') },
          after: { carrierId: input.carrierId, fleetId: input.fleetId, pickupAt: input.pickupAt ?? null },
          requestId: requestId(request),
        }),
      );

      return {
        data: { dispatchNo: input.dispatchNo, status: 'ASSIGNED' as const, version: nextVersion },
      };
    }),
  );
});

export const confirmHandover = onCall({ region: 'asia-east1' }, async (request) => {
  const uid = requireRole(request, 'LOGISTICS_COORDINATOR');
  const parsed = confirmHandoverInput.safeParse(request.data);
  if (!parsed.success) throw appError('VALIDATION_ERROR', { issues: parsed.error.issues });
  const input = parsed.data;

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

      const dispatchRef = db.doc(`dispatchOrders/${input.dispatchNo}`);
      const dispatchSnap = await tx.get(dispatchRef);
      if (!dispatchSnap.exists) {
        throw new DomainError('NOT_FOUND', { dispatchNo: input.dispatchNo });
      }
      const dispatch = dispatchSnap.data() as {
        orderNo: string;
        status: DispatchStatus;
        version: number;
      };

      // Check the deterministic handover doc before status/version so a
      // duplicate handover returns HANDOVER_ALREADY_COMPLETED, not INVALID_STATE.
      const handoverRef = db.doc(`cargoHandovers/${input.dispatchNo}`);
      const handoverSnap = await tx.get(handoverRef);
      if (handoverSnap.exists) {
        throw new DomainError('HANDOVER_ALREADY_COMPLETED');
      }

      assertVersion(dispatch.version, input.version);
      assertDispatchTransition(dispatch.status, 'HANDED_OVER');
      assertHandoverDiscrepancy(input.hasDiscrepancy, input.discrepancyNote);

      const packageSnaps = await tx.get(
        dispatchRef.collection('packages').where('active', '==', true),
      );
      if (packageSnaps.empty) {
        throw new DomainError('INVALID_STATE', { reason: 'NO_PACKAGES' });
      }
      const items = new Map<string, number>();
      for (const packageDoc of packageSnaps.docs) {
        const packageNo = packageDoc.id;
        const pkgSnap = await tx.get(db.doc(`packages/${packageNo}`));
        if (!pkgSnap.exists) throw new DomainError('NOT_FOUND', { packageNo });
        if (pkgSnap.get('status') !== 'LABELED') {
          throw new DomainError('PACKAGE_NOT_LABELED', { packageNo });
        }
        const itemSnaps = await tx.get(db.doc(`packages/${packageNo}`).collection('items'));
        for (const item of itemSnaps.docs) {
          items.set(item.id, (items.get(item.id) ?? 0) + Number(item.get('qty') ?? 0));
        }
      }

      const orderRef = db.doc(`orders/${dispatch.orderNo}`);
      const orderSnap = await tx.get(orderRef);
      if (!orderSnap.exists) {
        throw new DomainError('NOT_FOUND', { orderNo: dispatch.orderNo });
      }
      if (orderSnap.get('status') !== 'READY_TO_DISPATCH') {
        throw new DomainError('INVALID_STATE', { currentStatus: orderSnap.get('status') });
      }

      await inventoryPort.assertReservation(tx, dispatch.orderNo);
      const plan = await inventoryPort.planConsume(tx, {
        dispatchNo: input.dispatchNo,
        orderNo: dispatch.orderNo,
        items: Array.from(items, ([skuId, qty]) => ({ skuId, qty })),
      });

      // ---- writes ----
      inventoryPort.applyConsume(tx, plan);
      tx.create(handoverRef, {
        dispatchNo: input.dispatchNo,
        orderNo: dispatch.orderNo,
        confirmedBy: uid,
        receiverName: input.receiverName,
        handoverAt: FieldValue.serverTimestamp(),
        note: input.note ?? null,
        hasDiscrepancy: input.hasDiscrepancy ?? false,
        discrepancyNote: input.discrepancyNote ?? null,
        signaturePath: null,
        createdAt: FieldValue.serverTimestamp(),
      });
      tx.update(dispatchRef, {
        status: 'HANDED_OVER',
        handedOverAt: FieldValue.serverTimestamp(),
        pickupCode: (dispatchSnap.get('pickupCode') as string | null) ?? generatePickupCode(),
        pickupLocation:
          (dispatchSnap.get('pickupLocation') as string | null) ??
          (orderSnap.get('destination') as string | null) ??
          null,
        version: FieldValue.increment(1),
        updatedAt: FieldValue.serverTimestamp(),
      });
      tx.update(orderRef, {
        status: 'DISPATCHED',
        version: FieldValue.increment(1),
        updatedAt: FieldValue.serverTimestamp(),
      });
      tx.create(
        db.collection('auditLogs').doc(),
        auditData({
          actorUid: uid,
          actorRole: 'LOGISTICS_COORDINATOR',
          action: 'HANDOVER_CONFIRMED',
          entityType: 'dispatchOrder',
          entityId: input.dispatchNo,
          before: { status: dispatch.status, version: input.version },
          after: {
            status: 'HANDED_OVER',
            version: input.version + 1,
            hasDiscrepancy: input.hasDiscrepancy ?? false,
          },
          requestId: requestId(request),
        }),
      );

      const response = {
        dispatchNo: input.dispatchNo,
        status: 'HANDED_OVER',
        orderStatus: 'DISPATCHED',
        handoverAt: new Date().toISOString(),
      };
      tx.set(idemRef, {
        key: input.idempotencyKey,
        uid,
        endpoint: 'confirmHandover',
        requestHash,
        response,
        createdAt: FieldValue.serverTimestamp(),
        expiresAt: Timestamp.fromMillis(Date.now() + 24 * 3600 * 1000),
      });

      return { data: response };
    }),
  );
});

function toIso(value: unknown): string | null {
  if (value && typeof value === 'object' && 'toDate' in value) {
    const date = (value as { toDate: () => Date }).toDate();
    return date.toISOString();
  }
  return null;
}

export const searchDispatches = onCall({ region: 'asia-east1' }, async (request) => {
  requireRole(
    request,
    'LOGISTICS_COORDINATOR',
    'WAREHOUSE_MANAGER',
    'PACKER',
    'WAREHOUSE_STAFF',
  );
  const parsed = searchDispatchesInput.safeParse(request.data);
  if (!parsed.success) throw appError('VALIDATION_ERROR', { issues: parsed.error.issues });
  const input = parsed.data;
  const limit = input.limit ?? 20;

  let docs: FirebaseFirestore.QueryDocumentSnapshot[] = [];

  if (input.dispatchNo) {
    const snap = await db.doc(`dispatchOrders/${input.dispatchNo}`).get();
    if (snap.exists) docs = [snap as FirebaseFirestore.QueryDocumentSnapshot];
  } else if (input.orderNo) {
    const snap = await db
      .collection('dispatchOrders')
      .where('orderNo', '==', input.orderNo)
      .limit(limit)
      .get();
    docs = snap.docs;
  } else if (input.trackingNo) {
    const snap = await db
      .collection('dispatchOrders')
      .where('trackingNo', '==', input.trackingNo)
      .limit(limit)
      .get();
    docs = snap.docs;
  }

  const data = docs
    .filter((doc) => {
      if (input.orderNo && doc.get('orderNo') !== input.orderNo) return false;
      if (input.trackingNo && doc.get('trackingNo') !== input.trackingNo) return false;
      return true;
    })
    .slice(0, limit)
    .map((doc) => ({
      dispatchNo: String(doc.get('dispatchNo') ?? doc.id),
      orderNo: String(doc.get('orderNo') ?? ''),
      status: doc.get('status') as DispatchStatus,
      carrierName: (doc.get('carrierName') as string | null) ?? null,
      plateNo: (doc.get('plateNo') as string | null) ?? null,
      trackingNo: (doc.get('trackingNo') as string | null) ?? null,
      handedOverAt: toIso(doc.get('handedOverAt')),
      updatedAt: toIso(doc.get('updatedAt')),
    }));

  return { data };
});

export const addTrackingEvent = onCall({ region: 'asia-east1' }, async (request) => {
  const uid = requireRole(request, 'WAREHOUSE_MANAGER');
  const parsed = addTrackingEventInput.safeParse(request.data);
  if (!parsed.success) throw appError('VALIDATION_ERROR', { issues: parsed.error.issues });
  const input = parsed.data;

  return mapDomainErrors(async () =>
    db.runTransaction(async (tx) => {
      const dispatchRef = db.doc(`dispatchOrders/${input.dispatchNo}`);
      const dispatchSnap = await tx.get(dispatchRef);
      if (!dispatchSnap.exists) {
        throw new DomainError('NOT_FOUND', { dispatchNo: input.dispatchNo });
      }
      const current = dispatchSnap.get('status') as DispatchStatus;
      const next = dispatchStatusForTrackingEvent(current, input.status);

      const eventRef = input.externalEventId
        ? dispatchRef
            .collection('trackingEvents')
            .doc(`MANUAL_${input.externalEventId.replace(/[^a-zA-Z0-9_-]/g, '_')}`)
        : dispatchRef.collection('trackingEvents').doc();
      if (input.externalEventId) {
        const eventSnap = await tx.get(eventRef);
        if (eventSnap.exists) {
          throw new DomainError('VALIDATION_ERROR', { message: 'externalEventId 已存在' });
        }
      }

      const lastEventSnap = await tx.get(
        dispatchRef.collection('trackingEvents').orderBy('occurredAt', 'desc').limit(1),
      );
      const previousOccurredAt = lastEventSnap.empty
        ? null
        : (lastEventSnap.docs[0]!.get('occurredAt') as Timestamp).toDate();
      const occurredAt = new Date(input.occurredAt);
      assertTrackingEventSemantics(
        current,
        input.status,
        occurredAt,
        previousOccurredAt,
      );

      const orderRef = db.doc(`orders/${dispatchSnap.get('orderNo')}`);
      const orderSnap = await tx.get(orderRef);
      if (!orderSnap.exists) throw new DomainError('NOT_FOUND');

      if (next !== current) assertDispatchTransition(current, next);

      tx.create(eventRef, {
        status: input.status,
        location: input.location ?? null,
        lat: input.lat ?? null,
        lng: input.lng ?? null,
        description: input.description ?? null,
        occurredAt: Timestamp.fromDate(occurredAt),
        source: 'MANUAL',
        externalEventId: input.externalEventId ?? null,
        createdAt: FieldValue.serverTimestamp(),
      });
      const needsPickupCode =
        input.status === 'AWAITING_PICKUP' && !dispatchSnap.get('pickupCode');
      if (next !== current || needsPickupCode || input.status === 'DELIVERED') {
        tx.update(dispatchRef, {
          ...(next !== current
            ? { status: next, version: FieldValue.increment(1) }
            : {}),
          ...(needsPickupCode ? { pickupCode: generatePickupCode() } : {}),
          ...(input.status === 'DELIVERED'
            ? { signedAt: FieldValue.serverTimestamp() }
            : {}),
          updatedAt: FieldValue.serverTimestamp(),
        });
      }
      if (input.status === 'DELIVERED') {
        tx.update(orderRef, {
          status: 'DELIVERED',
          version: FieldValue.increment(1),
          updatedAt: FieldValue.serverTimestamp(),
        });
      }
      tx.create(
        db.collection('auditLogs').doc(),
        auditData({
          actorUid: uid,
          actorRole: 'WAREHOUSE_MANAGER',
          action: 'TRACKING_EVENT_ADDED',
          entityType: 'dispatchOrder',
          entityId: input.dispatchNo,
          after: { event: input.status, from: current, to: next },
          requestId: requestId(request),
        }),
      );

      return { data: { dispatchNo: input.dispatchNo, status: next } };
    }),
  );
});

/** Exception flow: cancel a dispatch before handover and release its package locks. */
export const cancelDispatch = onCall({ region: 'asia-east1' }, async (request) => {
  const { uid, role } = requireRoleWithIdentity(
    request,
    'LOGISTICS_COORDINATOR',
    'WAREHOUSE_MANAGER',
  );
  const parsed = cancelDispatchInput.safeParse(request.data);
  if (!parsed.success) throw appError('VALIDATION_ERROR', { issues: parsed.error.issues });
  const input = parsed.data;

  return mapDomainErrors(async () =>
    db.runTransaction(async (tx) => {
      const dispatchRef = db.doc(`dispatchOrders/${input.dispatchNo}`);
      const dispatchSnap = await tx.get(dispatchRef);
      if (!dispatchSnap.exists) {
        throw new DomainError('NOT_FOUND', { dispatchNo: input.dispatchNo });
      }
      const dispatch = dispatchSnap.data() as {
        orderNo: string;
        status: DispatchStatus;
        version: number;
      };
      assertVersion(dispatch.version, input.version);
      assertDispatchTransition(dispatch.status, 'CANCELLED');

      const packageLinksSnap = await tx.get(
        dispatchRef.collection('packages').where('active', '==', true),
      );
      const packageLocks: DocumentReference[] = [];
      for (const link of packageLinksSnap.docs) {
        const lockRef = db.doc(`packageDispatchLocks/${link.id}`);
        const lockSnap = await tx.get(lockRef);
        if (lockSnap.exists && lockSnap.get('dispatchNo') !== input.dispatchNo) {
          throw new DomainError('INVALID_STATE', {
            reason: 'PACKAGE_LOCK_MISMATCH',
            packageNo: link.id,
            dispatchNo: lockSnap.get('dispatchNo'),
          });
        }
        packageLocks.push(lockRef);
      }

      const orderRef = db.doc(`orders/${dispatch.orderNo}`);
      const orderSnap = await tx.get(orderRef);
      if (!orderSnap.exists) throw new DomainError('NOT_FOUND', { orderNo: dispatch.orderNo });
      const orderStatus = orderSnap.get('status') as OrderStatus;
      assertOrderTransition(orderStatus, 'PACKED');

      const activeRef = db.doc(`activeDispatchByOrder/${dispatch.orderNo}`);
      const activeSnap = await tx.get(activeRef);
      if (activeSnap.exists && activeSnap.get('dispatchNo') !== input.dispatchNo) {
        throw new DomainError('INVALID_STATE', {
          reason: 'ACTIVE_DISPATCH_MISMATCH',
          orderNo: dispatch.orderNo,
          dispatchNo: activeSnap.get('dispatchNo'),
        });
      }

      for (const link of packageLinksSnap.docs) {
        tx.update(link.ref, {
          active: false,
          cancelledAt: FieldValue.serverTimestamp(),
        });
      }
      for (const lockRef of packageLocks) {
        tx.set(
          lockRef,
          {
            active: false,
            cancelledAt: FieldValue.serverTimestamp(),
            updatedAt: FieldValue.serverTimestamp(),
          },
          { merge: true },
        );
      }
      tx.set(
        activeRef,
        {
          active: false,
          cancelledAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true },
      );

      const nextVersion = input.version + 1;
      tx.update(dispatchRef, {
        status: 'CANCELLED',
        cancelReason: input.reason.trim(),
        cancelledAt: FieldValue.serverTimestamp(),
        cancelledBy: uid,
        version: nextVersion,
        updatedAt: FieldValue.serverTimestamp(),
      });
      tx.update(orderRef, {
        status: 'PACKED',
        version: FieldValue.increment(1),
        updatedAt: FieldValue.serverTimestamp(),
      });
      tx.create(
        db.collection('auditLogs').doc(),
        auditData({
          actorUid: uid,
          actorRole: role,
          action: 'DISPATCH_CANCELLED',
          entityType: 'dispatchOrder',
          entityId: input.dispatchNo,
          before: { status: dispatch.status, version: input.version },
          after: {
            status: 'CANCELLED',
            version: nextVersion,
            reason: input.reason.trim(),
            orderStatus: 'PACKED',
            packageNos: packageLinksSnap.docs.map((doc) => doc.id),
          },
          requestId: requestId(request),
        }),
      );

      return {
        data: {
          dispatchNo: input.dispatchNo,
          status: 'CANCELLED' as const,
          orderStatus: 'PACKED' as const,
          version: nextVersion,
        },
      };
    }),
  );
});
