import { onCall } from 'firebase-functions/v2/https';
import type { DocumentReference, DocumentSnapshot } from 'firebase-admin/firestore';
import {
  addPackageItemsInput,
  createPackageInput,
  generateLabelInput,
  sealPackageInput,
  voidPackageInput,
  type OrderStatus,
  type PackageStatus,
} from '../../shared/domain';
import { db, dateKey, FieldValue, Timestamp } from '../../shared/firestore';
import { appError } from '../../shared/app-error';
import { mapDomainErrors } from '../../shared/map-domain-errors';
import { requireRole } from '../../shared/roles';
import { assertVersion } from '../../shared/version';
import { auditData } from '../../shared/audit';
import { DomainError } from '../../core/domain-error';
import { assertPackageTransition } from '../../core/package-state';
import { assertOrderTransition } from '../../core/order-state';
import { assertPackQty } from '../../core/validators';
import { storageBucket } from '../../shared/storage';
import { renderLabelPdf } from './label-pdf';

export const createPackage = onCall({ region: 'asia-east1' }, async (request) => {
  const uid = requireRole(request, 'PACKER');
  const parsed = createPackageInput.safeParse(request.data);
  if (!parsed.success) throw appError('VALIDATION_ERROR', { issues: parsed.error.issues });
  const input = parsed.data;

  return mapDomainErrors(async () =>
    db.runTransaction(async (tx) => {
      const orderRef = db.doc(`orders/${input.orderNo}`);
      const orderSnap = await tx.get(orderRef);
      if (!orderSnap.exists) throw new DomainError('NOT_FOUND', { orderNo: input.orderNo });
      const order = orderSnap.data() as {
        status: OrderStatus;
        companyId?: string | null;
        companyName?: string | null;
      };
      if (order.status !== 'PICKED') {
        throw new DomainError('INVALID_STATE', { currentStatus: order.status });
      }

      const day = dateKey();
      const counterRef = db.doc(`counters/package-${day}`);
      const counterSnap = await tx.get(counterRef);
      const seq = Number(counterSnap.exists ? counterSnap.get('value') ?? 0 : 0) + 1;
      const packageNo = `PKG-${day}-${String(seq).padStart(4, '0')}`;
      const packageRef = db.doc(`packages/${packageNo}`);

      tx.set(counterRef, { value: seq, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
      tx.create(packageRef, {
        packageNo,
        orderNo: input.orderNo,
        companyId: order.companyId ?? null,
        companyName: order.companyName ?? null,
        status: 'OPEN' as PackageStatus,
        note: input.note ?? null,
        version: 1,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });
      tx.create(
        db.collection('auditLogs').doc(),
        auditData({
          actorUid: uid,
          actorRole: 'PACKER',
          action: 'PACKAGE_CREATED',
          entityType: 'package',
          entityId: packageNo,
          after: { orderNo: input.orderNo, status: 'OPEN' },
          requestId: request.rawRequest?.headers?.['x-request-id'] as string | undefined,
        }),
      );

      return { data: { packageNo, status: 'OPEN' as const, version: 1 } };
    }),
  );
});

export const addPackageItems = onCall({ region: 'asia-east1' }, async (request) => {
  const uid = requireRole(request, 'PACKER');
  const parsed = addPackageItemsInput.safeParse(request.data);
  if (!parsed.success) throw appError('VALIDATION_ERROR', { issues: parsed.error.issues });
  const input = parsed.data;

  return mapDomainErrors(async () =>
    db.runTransaction(async (tx) => {
      const packageRef = db.doc(`packages/${input.packageNo}`);
      const packageSnap = await tx.get(packageRef);
      if (!packageSnap.exists) throw new DomainError('NOT_FOUND', { packageNo: input.packageNo });

      const pkg = packageSnap.data() as {
        orderNo: string;
        status: PackageStatus;
        version: number;
      };
      assertVersion(pkg.version, input.version);
      if (pkg.status !== 'OPEN') {
        throw new DomainError('INVALID_STATE', { currentStatus: pkg.status });
      }

      const packageItemsSnap = await tx.get(packageRef.collection('items'));
      const existingByItem = new Map(
        packageItemsSnap.docs.map((doc) => [doc.id, Number(doc.get('qty') ?? 0)]),
      );

      const orderRef = db.doc(`orders/${pkg.orderNo}`);
      const orderSnap = await tx.get(orderRef);
      if (!orderSnap.exists) throw new DomainError('NOT_FOUND', { orderNo: pkg.orderNo });

      const orderItemRefs = input.items.map((item) =>
        orderRef.collection('items').doc(item.orderItemId),
      );
      const orderItemSnaps: DocumentSnapshot[] = [];
      for (const ref of orderItemRefs) {
        orderItemSnaps.push(await tx.get(ref));
      }

      const orderItems = orderItemSnaps.map((snap, index) => {
        if (!snap.exists) {
          throw new DomainError('NOT_FOUND', {
            orderItemId: input.items[index]!.orderItemId,
          });
        }
        return {
          ref: orderItemRefs[index]!,
          orderItemId: input.items[index]!.orderItemId,
          pickedQty: Number(snap.get('pickedQty') ?? 0),
          packagedQty: Number(snap.get('packagedQty') ?? 0),
          qty: input.items[index]!.qty,
        };
      });

      for (const item of orderItems) {
        assertPackQty(item.orderItemId, item.pickedQty, item.packagedQty, item.qty);
      }

      for (const item of orderItems) {
        const current = existingByItem.get(item.orderItemId) ?? 0;
        tx.set(
          packageRef.collection('items').doc(item.orderItemId),
          { orderItemId: item.orderItemId, qty: current + item.qty },
          { merge: true },
        );
        tx.update(item.ref, {
          packagedQty: FieldValue.increment(item.qty),
        });
      }

      const nextVersion = input.version + 1;
      tx.update(packageRef, {
        version: nextVersion,
        updatedAt: FieldValue.serverTimestamp(),
      });
      tx.create(
        db.collection('auditLogs').doc(),
        auditData({
          actorUid: uid,
          actorRole: 'PACKER',
          action: 'PACKAGE_ITEMS_ADDED',
          entityType: 'package',
          entityId: input.packageNo,
          after: { items: input.items },
          requestId: request.rawRequest?.headers?.['x-request-id'] as string | undefined,
        }),
      );

      return {
        data: {
          packageNo: input.packageNo,
          status: 'OPEN' as const,
          version: nextVersion,
        },
      };
    }),
  );
});

export const sealPackage = onCall({ region: 'asia-east1' }, async (request) => {
  const uid = requireRole(request, 'PACKER');
  const parsed = sealPackageInput.safeParse(request.data);
  if (!parsed.success) throw appError('VALIDATION_ERROR', { issues: parsed.error.issues });
  const input = parsed.data;

  return mapDomainErrors(async () =>
    db.runTransaction(async (tx) => {
      const packageRef = db.doc(`packages/${input.packageNo}`);
      const packageSnap = await tx.get(packageRef);
      if (!packageSnap.exists) throw new DomainError('NOT_FOUND', { packageNo: input.packageNo });

      const pkg = packageSnap.data() as {
        orderNo: string;
        status: PackageStatus;
        version: number;
      };
      assertVersion(pkg.version, input.version);
      assertPackageTransition(pkg.status, 'PACKED');

      const packageItemsSnap = await tx.get(packageRef.collection('items'));
      if (packageItemsSnap.empty) {
        throw new DomainError('VALIDATION_ERROR', { message: '空包裝不可封箱' });
      }

      const orderRef = db.doc(`orders/${pkg.orderNo}`);
      const orderSnap = await tx.get(orderRef);
      if (!orderSnap.exists) throw new DomainError('NOT_FOUND', { orderNo: pkg.orderNo });
      const order = orderSnap.data() as { status: OrderStatus };

      const orderItemsSnap = await tx.get(orderRef.collection('items'));
      const orderItems = orderItemsSnap.docs.map((doc) => ({
        ref: doc.ref,
        orderItemId: doc.id,
        pickedQty: Number(doc.get('pickedQty') ?? 0),
        packedQty: Number(doc.get('packedQty') ?? 0),
      }));

      const sealedByItem = new Map(
        packageItemsSnap.docs.map((doc) => [doc.id, Number(doc.get('qty') ?? 0)]),
      );

      for (const [orderItemId, qty] of sealedByItem) {
        const orderItem = orderItems.find((item) => item.orderItemId === orderItemId);
        if (!orderItem) throw new DomainError('NOT_FOUND', { orderItemId });
        if (orderItem.packedQty + qty > orderItem.pickedQty) {
          throw new DomainError('PACK_QTY_EXCEEDED', {
            itemId: orderItemId,
            pickedQty: orderItem.pickedQty,
            packedQty: orderItem.packedQty,
            addQty: qty,
          });
        }
      }

      for (const [orderItemId, qty] of sealedByItem) {
        tx.update(orderRef.collection('items').doc(orderItemId), {
          packedQty: FieldValue.increment(qty),
        });
      }

      const nextVersion = input.version + 1;
      tx.update(packageRef, {
        status: 'PACKED',
        sealedAt: FieldValue.serverTimestamp(),
        version: nextVersion,
        updatedAt: FieldValue.serverTimestamp(),
      });

      const allPacked = orderItems.every((item) => {
        const added = sealedByItem.get(item.orderItemId) ?? 0;
        return item.packedQty + added === item.pickedQty;
      });
      if (allPacked) {
        tx.update(orderRef, {
          status: 'PACKED',
          version: FieldValue.increment(1),
          updatedAt: FieldValue.serverTimestamp(),
        });
      }

      tx.create(
        db.collection('auditLogs').doc(),
        auditData({
          actorUid: uid,
          actorRole: 'PACKER',
          action: 'PACKAGE_SEALED',
          entityType: 'package',
          entityId: input.packageNo,
          before: { status: pkg.status, version: input.version },
          after: { status: 'PACKED', version: nextVersion, orderPacked: allPacked },
          requestId: request.rawRequest?.headers?.['x-request-id'] as string | undefined,
        }),
      );

      return {
        data: {
          packageNo: input.packageNo,
          status: 'PACKED' as const,
          orderStatus: allPacked ? ('PACKED' as const) : (order.status as OrderStatus),
          version: nextVersion,
        },
      };
    }),
  );
});

export const generateLabel = onCall({ region: 'asia-east1' }, async (request) => {
  const uid = requireRole(request, 'PACKER');
  const parsed = generateLabelInput.safeParse(request.data);
  if (!parsed.success) throw appError('VALIDATION_ERROR', { issues: parsed.error.issues });
  const input = parsed.data;

  return mapDomainErrors(async () => {
    const packageRef = db.doc(`packages/${input.packageNo}`);
    const packageSnap = await packageRef.get();
    if (!packageSnap.exists) {
      throw new DomainError('NOT_FOUND', { packageNo: input.packageNo });
    }
    const pkg = packageSnap.data() as {
      orderNo: string;
      status: PackageStatus;
      version: number;
    };
    if (pkg.status !== 'PACKED' && pkg.status !== 'LABELED') {
      throw new DomainError('INVALID_STATE', { currentStatus: pkg.status });
    }

    const packageItemsSnap = await packageRef.collection('items').get();
    if (packageItemsSnap.empty) {
      throw new DomainError('VALIDATION_ERROR', { message: '空包裝不可產生標籤' });
    }
    const totalQty = packageItemsSnap.docs.reduce(
      (sum, doc) => sum + Number(doc.get('qty') ?? 0),
      0,
    );

    const orderSnap = await db.doc(`orders/${pkg.orderNo}`).get();
    if (!orderSnap.exists) throw new DomainError('NOT_FOUND', { orderNo: pkg.orderNo });

    const labelRef = db.doc(`labels/${input.packageNo}`);
    const existingLabel = await labelRef.get();
    const nextReprintCount = existingLabel.exists
      ? Number(existingLabel.get('reprintCount') ?? 0) + 1
      : 0;

    // Render and upload outside the transaction: Storage I/O must not run
    // inside a Firestore transaction.
    const activeDispatchSnap = await db
      .doc(`activeDispatchByOrder/${pkg.orderNo}`)
      .get();
    const dispatchNo =
      activeDispatchSnap.exists && activeDispatchSnap.get('active') === true
        ? String(activeDispatchSnap.get('dispatchNo'))
        : null;
    const destination = String(orderSnap.get('destination') ?? '') || null;
    const generatedAt = new Date();
    const pdf = await renderLabelPdf({
      packageNo: input.packageNo,
      orderNo: pkg.orderNo,
      customerName: String(orderSnap.get('customerName') ?? ''),
      dispatchNo,
      destination,
      itemCount: packageItemsSnap.size,
      totalQty,
      reprintCount: nextReprintCount,
      generatedAt,
    });
    const pdfPath = `labels/${input.packageNo}.pdf`;
    try {
      await storageBucket().file(pdfPath).save(pdf, {
        resumable: false,
        contentType: 'application/pdf',
        metadata: {
          cacheControl: 'private, max-age=0, no-cache',
          metadata: { packageNo: input.packageNo, orderNo: pkg.orderNo },
        },
      });
    } catch (error) {
      console.error('generateLabel: failed to upload PDF', error);
      throw new DomainError('INTERNAL_ERROR', { message: '標籤 PDF 上傳失敗' });
    }

    return db.runTransaction(async (tx) => {
      // Re-read inside the transaction so status/version cannot race the upload.
      const txPackageSnap = await tx.get(packageRef);
      if (!txPackageSnap.exists) {
        throw new DomainError('NOT_FOUND', { packageNo: input.packageNo });
      }
      const txPkg = txPackageSnap.data() as {
        orderNo: string;
        status: PackageStatus;
        version: number;
      };
      if (txPkg.status !== 'PACKED' && txPkg.status !== 'LABELED') {
        throw new DomainError('INVALID_STATE', { currentStatus: txPkg.status });
      }

      const labelSnap = await tx.get(labelRef);
      const reprintCount = labelSnap.exists
        ? Number(labelSnap.get('reprintCount') ?? 0) + 1
        : 0;

      const orderRef = db.doc(`orders/${txPkg.orderNo}`);
      const txOrderSnap = await tx.get(orderRef);
      if (!txOrderSnap.exists) {
        throw new DomainError('NOT_FOUND', { orderNo: txPkg.orderNo });
      }

      const activeDispatchSnap = await tx.get(
        db.doc(`activeDispatchByOrder/${txPkg.orderNo}`),
      );
      const dispatchNo = activeDispatchSnap.exists
        ? String(activeDispatchSnap.get('dispatchNo'))
        : null;

      tx.set(
        labelRef,
        {
          packageNo: input.packageNo,
          barcode: input.packageNo,
          format: 'PDF_A6_CODE128_QR',
          pdfPath,
          pdfSize: pdf.length,
          pdfGeneratedAt: Timestamp.fromDate(generatedAt),
          pdfPending: false,
          dispatchNo,
          printedAt: FieldValue.serverTimestamp(),
          reprintCount,
          createdAt: labelSnap.exists
            ? labelSnap.get('createdAt') ?? FieldValue.serverTimestamp()
            : FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true },
      );

      const nextVersion = txPkg.version + 1;
      tx.update(packageRef, {
        status: 'LABELED',
        version: nextVersion,
        updatedAt: FieldValue.serverTimestamp(),
      });
      tx.create(
        db.collection('auditLogs').doc(),
        auditData({
          actorUid: uid,
          actorRole: 'PACKER',
          action: 'LABEL_PRINTED',
          entityType: 'package',
          entityId: input.packageNo,
          after: { barcode: input.packageNo, reprintCount, pdfPath, pdfSize: pdf.length },
          requestId: request.rawRequest?.headers?.['x-request-id'] as string | undefined,
        }),
      );

      return {
        data: {
          packageNo: input.packageNo,
          barcode: input.packageNo,
          reprintCount,
          pdfPath,
          pdfUrl: null,
          pdfPending: false,
          pdfSize: pdf.length,
        },
      };
    });
  });
});

/** Exception flow: void an OPEN/PACKED/LABELED package that is not in an active dispatch. */
export const voidPackage = onCall({ region: 'asia-east1' }, async (request) => {
  const uid = requireRole(request, 'PACKER');
  const parsed = voidPackageInput.safeParse(request.data);
  if (!parsed.success) throw appError('VALIDATION_ERROR', { issues: parsed.error.issues });
  const input = parsed.data;

  return mapDomainErrors(async () => {
    const result = await db.runTransaction(async (tx) => {
      const packageRef = db.doc(`packages/${input.packageNo}`);
      const packageSnap = await tx.get(packageRef);
      if (!packageSnap.exists) {
        throw new DomainError('NOT_FOUND', { packageNo: input.packageNo });
      }
      const pkg = packageSnap.data() as {
        orderNo: string;
        status: PackageStatus;
        version: number;
      };
      assertVersion(pkg.version, input.version);
      assertPackageTransition(pkg.status, 'VOID');

      const lockSnap = await tx.get(db.doc(`packageDispatchLocks/${input.packageNo}`));
      if (lockSnap.exists && lockSnap.get('active') === true) {
        throw new DomainError('INVALID_STATE', {
          reason: 'PACKAGE_IN_ACTIVE_DISPATCH',
          packageNo: input.packageNo,
          dispatchNo: lockSnap.get('dispatchNo'),
        });
      }

      const packageItemsSnap = await tx.get(packageRef.collection('items'));
      const packageItems = packageItemsSnap.docs.map((doc) => ({
        orderItemId: doc.id,
        qty: Number(doc.get('qty') ?? 0),
      }));

      const orderRef = db.doc(`orders/${pkg.orderNo}`);
      const orderSnap = await tx.get(orderRef);
      if (!orderSnap.exists) throw new DomainError('NOT_FOUND', { orderNo: pkg.orderNo });
      const order = orderSnap.data() as { status: OrderStatus };

      const packedStatus = pkg.status === 'PACKED' || pkg.status === 'LABELED';
      const orderItemUpdates: {
        ref: DocumentReference;
        packagedQty: number;
        packedQty: number;
      }[] = [];

      for (const item of packageItems) {
        const itemRef = orderRef.collection('items').doc(item.orderItemId);
        const itemSnap = await tx.get(itemRef);
        if (!itemSnap.exists) {
          throw new DomainError('NOT_FOUND', { orderItemId: item.orderItemId });
        }
        const packagedQty = Number(itemSnap.get('packagedQty') ?? 0) - item.qty;
        const packedQty = Number(itemSnap.get('packedQty') ?? 0) - (packedStatus ? item.qty : 0);
        if (packagedQty < 0 || packedQty < 0) {
          throw new DomainError('INVALID_STATE', {
            reason: 'PACKAGE_QTY_UNDERFLOW',
            orderItemId: item.orderItemId,
            packagedQty,
            packedQty,
          });
        }
        orderItemUpdates.push({ ref: itemRef, packagedQty, packedQty });
      }

      let nextOrderStatus: OrderStatus = order.status;
      if (packageItems.length > 0) {
        if (order.status === 'PACKED') {
          assertOrderTransition(order.status, 'PICKED');
          nextOrderStatus = 'PICKED';
        } else if (order.status !== 'PICKED') {
          throw new DomainError('INVALID_STATE', { currentStatus: order.status });
        }
      }

      let pdfPath: string | null = null;
      const labelRef = db.doc(`labels/${input.packageNo}`);
      const labelSnap = await tx.get(labelRef);
      if (labelSnap.exists) {
        pdfPath = (labelSnap.get('pdfPath') as string | null) ?? null;
        tx.delete(labelRef);
      }

      for (const update of orderItemUpdates) {
        tx.update(update.ref, {
          packagedQty: update.packagedQty,
          packedQty: update.packedQty,
        });
      }

      const nextVersion = input.version + 1;
      tx.update(packageRef, {
        status: 'VOID',
        voidReason: input.reason.trim(),
        voidedAt: FieldValue.serverTimestamp(),
        voidedBy: uid,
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
          action: 'PACKAGE_VOIDED',
          entityType: 'package',
          entityId: input.packageNo,
          before: { status: pkg.status, version: input.version },
          after: {
            status: 'VOID',
            version: nextVersion,
            reason: input.reason.trim(),
            orderStatus: nextOrderStatus,
          },
          requestId: request.rawRequest?.headers?.['x-request-id'] as string | undefined,
        }),
      );

      return {
        data: {
          packageNo: input.packageNo,
          status: 'VOID' as const,
          orderStatus: nextOrderStatus,
          version: nextVersion,
        },
        pdfPath,
      };
    });

    if (result.pdfPath) {
      try {
        const file = storageBucket().file(result.pdfPath);
        const [exists] = await file.exists();
        if (exists) await file.delete();
      } catch (error) {
        console.error('voidPackage: failed to delete label PDF', error);
      }
    }

    return { data: result.data };
  });
});
