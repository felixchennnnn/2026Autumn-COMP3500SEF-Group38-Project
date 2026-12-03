import { onCall } from 'firebase-functions/v2/https';
import {
  cancelPickListInput,
  completePickListInput,
  savePickListDraftInput,
  startPickListInput,
  type OrderStatus,
  type PickListStatus,
} from '../../shared/domain';
import { db, FieldValue } from '../../shared/firestore';
import { appError } from '../../shared/app-error';
import { mapDomainErrors } from '../../shared/map-domain-errors';
import { requireRole } from '../../shared/roles';
import { assertVersion } from '../../shared/version';
import { auditData } from '../../shared/audit';
import { DomainError } from '../../core/domain-error';
import { assertPickLines } from '../../core/validators';
import { assertOrderTransition } from '../../core/order-state';
import { assertPickListTransition } from '../../core/pick-list-state';

function requestId(request: Parameters<typeof requireRole>[0]): string | undefined {
  const value = request.rawRequest?.headers?.['x-request-id'];
  return typeof value === 'string' ? value : undefined;
}

export const startPickList = onCall({ region: 'asia-east1' }, async (request) => {
  const uid = requireRole(request, 'PACKER');
  const parsed = startPickListInput.safeParse(request.data);
  if (!parsed.success) {
    throw appError('VALIDATION_ERROR', { issues: parsed.error.issues });
  }
  const input = parsed.data;

  return mapDomainErrors(async () =>
    db.runTransaction(async (tx) => {
      const pickListRef = db.doc(`pickLists/${input.pickListNo}`);
      const pickListSnap = await tx.get(pickListRef);
      if (!pickListSnap.exists) throw new DomainError('NOT_FOUND', { pickListNo: input.pickListNo });

      const pickList = pickListSnap.data() as {
        orderNo: string;
        assigneeId: string;
        status: PickListStatus;
        version: number;
      };
      if (pickList.assigneeId !== uid) throw new DomainError('FORBIDDEN');
      assertVersion(pickList.version, input.version);
      assertPickListTransition(pickList.status, 'IN_PROGRESS');

      const orderRef = db.doc(`orders/${pickList.orderNo}`);
      const orderSnap = await tx.get(orderRef);
      if (!orderSnap.exists) throw new DomainError('NOT_FOUND', { orderNo: pickList.orderNo });
      const order = orderSnap.data() as { status: OrderStatus };
      assertOrderTransition(order.status, 'PICKING');

      const nextVersion = input.version + 1;
      tx.update(pickListRef, {
        status: 'IN_PROGRESS',
        startedAt: FieldValue.serverTimestamp(),
        version: nextVersion,
        updatedAt: FieldValue.serverTimestamp(),
      });
      tx.update(orderRef, {
        status: 'PICKING',
        version: FieldValue.increment(1),
        updatedAt: FieldValue.serverTimestamp(),
      });
      tx.create(
        db.collection('auditLogs').doc(),
        auditData({
          actorUid: uid,
          actorRole: 'PACKER',
          action: 'PICK_STARTED',
          entityType: 'pickList',
          entityId: input.pickListNo,
          before: { status: pickList.status, version: input.version },
          after: { status: 'IN_PROGRESS', version: nextVersion },
          requestId: requestId(request),
        }),
      );

      return {
        data: {
          pickListNo: input.pickListNo,
          status: 'IN_PROGRESS' as const,
          version: nextVersion,
        },
      };
    }),
  );
});

export const completePickList = onCall({ region: 'asia-east1' }, async (request) => {
  const uid = requireRole(request, 'PACKER');
  const parsed = completePickListInput.safeParse(request.data);
  if (!parsed.success) {
    throw appError('VALIDATION_ERROR', { issues: parsed.error.issues });
  }
  const input = parsed.data;

  return mapDomainErrors(async () =>
    db.runTransaction(async (tx) => {
      const pickListRef = db.doc(`pickLists/${input.pickListNo}`);
      const pickListSnap = await tx.get(pickListRef);
      if (!pickListSnap.exists) throw new DomainError('NOT_FOUND', { pickListNo: input.pickListNo });

      const pickList = pickListSnap.data() as {
        orderNo: string;
        assigneeId: string;
        status: PickListStatus;
        version: number;
      };
      if (pickList.assigneeId !== uid) throw new DomainError('FORBIDDEN');
      assertVersion(pickList.version, input.version);
      assertPickListTransition(pickList.status, 'COMPLETED');

      const orderRef = db.doc(`orders/${pickList.orderNo}`);
      const orderSnap = await tx.get(orderRef);
      if (!orderSnap.exists) throw new DomainError('NOT_FOUND', { orderNo: pickList.orderNo });
      const order = orderSnap.data() as { status: OrderStatus; hasShortage: boolean };

      const pickItemsSnap = await tx.get(pickListRef.collection('items'));
      const orderItemsSnap = await tx.get(orderRef.collection('items'));

      const pickItems = pickItemsSnap.docs.map((doc) => ({
        id: doc.id,
        orderItemId: String(doc.get('orderItemId')),
        requiredQty: Number(doc.get('requiredQty')),
      }));
      const orderItems = new Map(
        orderItemsSnap.docs.map((doc) => [
          doc.id,
          {
            requiredQty: Number(doc.get('requiredQty')),
            pickedQty: Number(doc.get('pickedQty') ?? 0),
          },
        ]),
      );

      assertPickLines(
        input.items,
        pickItems.map((item) => ({ itemId: item.id, requiredQty: item.requiredQty })),
      );

      const pickItemById = new Map(pickItems.map((item) => [item.id, item]));
      const pickedByOrderItem = new Map<string, number>();

      for (const line of input.items) {
        const pickItem = pickItemById.get(line.itemId);
        if (!pickItem) throw new DomainError('VALIDATION_ERROR', { itemId: line.itemId });
        pickedByOrderItem.set(
          pickItem.orderItemId,
          (pickedByOrderItem.get(pickItem.orderItemId) ?? 0) + line.pickedQty,
        );
      }

      for (const [orderItemId, pickedQty] of pickedByOrderItem) {
        const orderItem = orderItems.get(orderItemId);
        if (!orderItem) throw new DomainError('NOT_FOUND', { orderItemId });
        if (pickedQty > orderItem.requiredQty) {
          throw new DomainError('PICK_QTY_EXCEEDED', {
            itemId: orderItemId,
            requiredQty: orderItem.requiredQty,
            pickedQty,
          });
        }
      }
      for (const [orderItemId, orderItem] of orderItems) {
        if (orderItem.requiredQty > 0 && !pickedByOrderItem.has(orderItemId)) {
          throw new DomainError('VALIDATION_ERROR', {
            message: '訂單品項未被揀貨單涵蓋',
            orderItemId,
          });
        }
      }

      const hasShortage = input.items.some((line) => line.shortQty > 0);
      const nextVersion = input.version + 1;

      for (const line of input.items) {
        tx.update(pickListRef.collection('items').doc(line.itemId), {
          pickedQty: line.pickedQty,
          shortQty: line.shortQty,
          shortageReason: line.shortageReason ?? null,
          shortageNote: line.shortageNote ?? null,
        });
      }

      for (const [orderItemId, pickedQty] of pickedByOrderItem) {
        tx.update(orderRef.collection('items').doc(orderItemId), { pickedQty });
      }

      tx.delete(pickListRef.collection('drafts').doc(uid));
      tx.update(pickListRef, {
        status: 'COMPLETED',
        completedAt: FieldValue.serverTimestamp(),
        version: nextVersion,
        updatedAt: FieldValue.serverTimestamp(),
      });
      tx.update(orderRef, {
        status: 'PICKED',
        hasShortage,
        version: FieldValue.increment(1),
        updatedAt: FieldValue.serverTimestamp(),
      });
      tx.create(
        db.collection('auditLogs').doc(),
        auditData({
          actorUid: uid,
          actorRole: 'PACKER',
          action: 'PICK_COMPLETED',
          entityType: 'pickList',
          entityId: input.pickListNo,
          before: { status: pickList.status, version: input.version },
          after: { status: 'COMPLETED', version: nextVersion, hasShortage },
          requestId: requestId(request),
        }),
      );

      return {
        data: {
          pickListNo: input.pickListNo,
          status: 'COMPLETED' as const,
          orderStatus: 'PICKED' as const,
          hasShortage,
        },
      };
    }),
  );
});

/** Exception flow: cancel an assigned/in-progress pick list before completion. */
export const cancelPickList = onCall({ region: 'asia-east1' }, async (request) => {
  const uid = requireRole(request, 'PACKER');
  const parsed = cancelPickListInput.safeParse(request.data);
  if (!parsed.success) {
    throw appError('VALIDATION_ERROR', { issues: parsed.error.issues });
  }
  const input = parsed.data;

  return mapDomainErrors(async () =>
    db.runTransaction(async (tx) => {
      const pickListRef = db.doc(`pickLists/${input.pickListNo}`);
      const pickListSnap = await tx.get(pickListRef);
      if (!pickListSnap.exists) {
        throw new DomainError('NOT_FOUND', { pickListNo: input.pickListNo });
      }
      const pickList = pickListSnap.data() as {
        orderNo: string;
        assigneeId: string;
        status: PickListStatus;
        version: number;
      };
      if (pickList.assigneeId !== uid) throw new DomainError('FORBIDDEN');
      assertVersion(pickList.version, input.version);
      assertPickListTransition(pickList.status, 'CANCELLED');

      const orderRef = db.doc(`orders/${pickList.orderNo}`);
      const orderSnap = await tx.get(orderRef);
      if (!orderSnap.exists) throw new DomainError('NOT_FOUND', { orderNo: pickList.orderNo });
      const order = orderSnap.data() as { status: OrderStatus };

      let nextOrderStatus: OrderStatus = order.status;
      if (order.status === 'PICKING') {
        assertOrderTransition(order.status, 'ALLOCATED');
        nextOrderStatus = 'ALLOCATED';
      } else if (order.status !== 'ALLOCATED') {
        throw new DomainError('INVALID_STATE', { currentStatus: order.status });
      }

      const nextVersion = input.version + 1;
      tx.delete(pickListRef.collection('drafts').doc(uid));
      tx.update(pickListRef, {
        status: 'CANCELLED',
        cancelReason: input.reason.trim(),
        cancelledAt: FieldValue.serverTimestamp(),
        cancelledBy: uid,
        version: nextVersion,
        updatedAt: FieldValue.serverTimestamp(),
      });
      if (nextOrderStatus !== order.status) {
        tx.update(orderRef, {
          status: nextOrderStatus,
          version: FieldValue.increment(1),
          updatedAt: FieldValue.serverTimestamp(),
        });
      }
      tx.create(
        db.collection('auditLogs').doc(),
        auditData({
          actorUid: uid,
          actorRole: 'PACKER',
          action: 'PICK_LIST_CANCELLED',
          entityType: 'pickList',
          entityId: input.pickListNo,
          before: { status: pickList.status, version: input.version },
          after: {
            status: 'CANCELLED',
            version: nextVersion,
            orderStatus: nextOrderStatus,
            reason: input.reason.trim(),
          },
          requestId: requestId(request),
        }),
      );

      return {
        data: {
          pickListNo: input.pickListNo,
          status: 'CANCELLED' as const,
          orderStatus: nextOrderStatus,
          version: nextVersion,
        },
      };
    }),
  );
});

/** Save an in-progress pick quantity draft without changing order/pick state. */
export const savePickListDraft = onCall({ region: 'asia-east1' }, async (request) => {
  const uid = requireRole(request, 'PACKER');
  const parsed = savePickListDraftInput.safeParse(request.data);
  if (!parsed.success) {
    throw appError('VALIDATION_ERROR', { issues: parsed.error.issues });
  }
  const input = parsed.data;

  return mapDomainErrors(async () =>
    db.runTransaction(async (tx) => {
      const pickListRef = db.doc(`pickLists/${input.pickListNo}`);
      const pickListSnap = await tx.get(pickListRef);
      if (!pickListSnap.exists) {
        throw new DomainError('NOT_FOUND', { pickListNo: input.pickListNo });
      }
      const pickList = pickListSnap.data() as {
        assigneeId: string;
        status: PickListStatus;
      };
      if (pickList.assigneeId !== uid) throw new DomainError('FORBIDDEN');
      if (pickList.status !== 'ASSIGNED' && pickList.status !== 'IN_PROGRESS') {
        throw new DomainError('INVALID_STATE', { currentStatus: pickList.status });
      }

      const itemsSnap = await tx.get(pickListRef.collection('items'));
      const requiredByItem = new Map(
        itemsSnap.docs.map((doc) => [doc.id, Number(doc.get('requiredQty') ?? 0)]),
      );

      const seen = new Set<string>();
      const items = input.items.map((line) => {
        if (seen.has(line.itemId)) {
          throw new DomainError('VALIDATION_ERROR', {
            message: '重複的揀貨行',
            itemId: line.itemId,
          });
        }
        seen.add(line.itemId);
        const requiredQty = requiredByItem.get(line.itemId);
        if (requiredQty == null) {
          throw new DomainError('VALIDATION_ERROR', {
            message: '揀貨行不屬於此揀貨單',
            itemId: line.itemId,
          });
        }
        if (line.pickedQty > requiredQty) {
          throw new DomainError('PICK_QTY_EXCEEDED', {
            itemId: line.itemId,
            requiredQty,
            pickedQty: line.pickedQty,
          });
        }
        return {
          itemId: line.itemId,
          pickedQty: line.pickedQty,
          shortageReason: line.shortageReason ?? null,
          shortageNote: line.shortageNote ?? null,
        };
      });

      tx.set(
        pickListRef.collection('drafts').doc(uid),
        {
          pickListNo: input.pickListNo,
          uid,
          items,
          updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true },
      );

      return {
        data: {
          pickListNo: input.pickListNo,
          saved: items.length,
        },
      };
    }),
  );
});
