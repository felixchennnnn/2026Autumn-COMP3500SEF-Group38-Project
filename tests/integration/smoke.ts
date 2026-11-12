/**
 * End-to-end smoke test against the Firebase Emulator Suite.
 *
 * Prereq:
 *   npm run emulators
 *   npm run seed
 *   npx tsx tests/integration/smoke.ts
 *
 * It exercises:
 *   Packer start/complete pick list (with short pick)
 *   Packer create/add/seal/label
 *   Coordinator create dispatch (idempotent) + assign + handover
 *   Tracking search
 *   Duplicate handover returns HANDOVER_ALREADY_COMPLETED
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { initializeApp } from 'firebase/app';
import {
  connectAuthEmulator,
  getAuth,
  signInWithEmailAndPassword,
  signOut,
} from 'firebase/auth';
import {
  connectFirestoreEmulator,
  doc,
  getDoc,
  getFirestore,
} from 'firebase/firestore';
import {
  connectFunctionsEmulator,
  getFunctions,
  httpsCallable,
} from 'firebase/functions';
import {
  connectStorageEmulator,
  getDownloadURL,
  getStorage,
  ref,
} from 'firebase/storage';

const app = initializeApp({
  apiKey: 'demo-api-key',
  authDomain: 'demo-wms.firebaseapp.com',
  projectId: 'demo-wms',
  storageBucket: 'demo-wms.appspot.com',
  messagingSenderId: '000000000000',
  appId: '1:000000000000:web:demo',
});

const auth = getAuth(app);
const db = getFirestore(app);
const functions = getFunctions(app, 'asia-east1');
const storage = getStorage(app);
connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
connectFirestoreEmulator(db, '127.0.0.1', 8080);
connectFunctionsEmulator(functions, '127.0.0.1', 5001);
connectStorageEmulator(storage, '127.0.0.1', 9199);

async function call<T>(name: string, input: unknown): Promise<T> {
  const fn = httpsCallable<unknown, { data?: T } & T>(functions, name);
  const result = await fn(input);
  return (result.data.data ?? result.data) as T;
}

async function login(email: string) {
  await signInWithEmailAndPassword(auth, email, 'Dev@12345');
}

async function main() {
  const orderNo = 'ORD-20261030-0001';
  const pickListNo = 'PL-20261030-0001';

  await login('packer@wms.local');
  const packerUid = auth.currentUser!.uid;

  await call('startPickList', { pickListNo, version: 1 });

  await call('savePickListDraft', {
    pickListNo,
    items: [{ itemId: 'SKU-001_LOC-A1', pickedQty: 1 }],
  });
  const draftSnap = await getDoc(doc(db, `pickLists/${pickListNo}/drafts/${packerUid}`));
  assert.equal(draftSnap.exists(), true);

  await call('completePickList', {
    pickListNo,
    version: 2,
    items: [
      { itemId: 'SKU-001_LOC-A1', pickedQty: 3, shortQty: 0 },
      { itemId: 'SKU-001_LOC-A2', pickedQty: 2, shortQty: 0 },
      { itemId: 'SKU-002_LOC-B1', pickedQty: 2, shortQty: 1, shortageReason: 'DAMAGED' },
    ],
  });

  const orderAfterPick = await getDoc(doc(db, `orders/${orderNo}`));
  assert.equal(orderAfterPick.get('status'), 'PICKED');
  assert.equal(orderAfterPick.get('hasShortage'), true);
  const draftAfterComplete = await getDoc(
    doc(db, `pickLists/${pickListNo}/drafts/${packerUid}`),
  );
  assert.equal(draftAfterComplete.exists(), false);

  const created = await call<{ packageNo: string; version: number }>('createPackage', {
    orderNo,
    note: 'smoke test package',
  });

  await call('addPackageItems', {
    packageNo: created.packageNo,
    version: 1,
    items: [
      { orderItemId: 'SKU-001', qty: 5 },
      { orderItemId: 'SKU-002', qty: 2 },
    ],
  });

  await call('sealPackage', { packageNo: created.packageNo, version: 2 });
  const label = await call<{
    barcode: string;
    reprintCount: number;
    pdfPath: string;
    pdfPending: boolean;
    pdfSize: number;
  }>('generateLabel', {
    packageNo: created.packageNo,
  });
  assert.equal(label.barcode, created.packageNo);
  assert.equal(label.pdfPending, false);
  assert.ok(label.pdfPath.startsWith('labels/'));
  assert.ok(label.pdfSize > 3_000);

  // The PDF must actually be downloadable from Storage and be a real PDF.
  const pdfUrl = await getDownloadURL(ref(storage, label.pdfPath));
  const pdfResponse = await fetch(pdfUrl);
  assert.equal(pdfResponse.ok, true);
  const pdfBytes = Buffer.from(await pdfResponse.arrayBuffer());
  assert.equal(pdfBytes.subarray(0, 5).toString('ascii'), '%PDF-');

  await signOut(auth);
  await login('coordinator@wms.local');

  const idempotencyKey = randomUUID();
  const dispatchInput = {
    orderNo,
    packageNos: [created.packageNo],
    carrierId: 'CAR-01',
    fleetId: 'FLT-01',
    pickupAt: new Date(Date.now() + 3600_000).toISOString(),
    idempotencyKey,
  };
  const dispatch = await call<{ dispatchNo: string; status: string; version: number }>(
    'createDispatch',
    dispatchInput,
  );
  assert.equal(dispatch.status, 'ASSIGNED');

  const duplicateDispatch = await call<{ dispatchNo: string }>(
    'createDispatch',
    dispatchInput,
  );
  assert.equal(duplicateDispatch.dispatchNo, dispatch.dispatchNo);

  const handoverKey = randomUUID();
  const handover = await call<{ status: string; orderStatus: string }>('confirmHandover', {
    dispatchNo: dispatch.dispatchNo,
    receiverName: 'Smoke Receiver',
    hasDiscrepancy: false,
    version: 1,
    idempotencyKey: handoverKey,
  });
  assert.equal(handover.status, 'HANDED_OVER');
  assert.equal(handover.orderStatus, 'DISPATCHED');

  const orderAfterHandover = await getDoc(doc(db, `orders/${orderNo}`));
  assert.equal(orderAfterHandover.get('status'), 'DISPATCHED');

  // Short pick: the full SKU-002 reservation (3) must be released even though
  // only 2 units were packaged/handed over. Inventory is read later as Manager.
  const reservationAfterHandover = await getDoc(doc(db, `reservations/${orderNo}`));
  assert.equal(reservationAfterHandover.get('status'), 'CONSUMED');

  const search = await call<Array<{ dispatchNo: string }>>('searchDispatches', {
    orderNo,
  });
  assert.equal(search.length, 1);
  assert.equal(search[0]?.dispatchNo, dispatch.dispatchNo);

  let duplicateHandoverCode = '';
  try {
    await call('confirmHandover', {
      dispatchNo: dispatch.dispatchNo,
      receiverName: 'Smoke Receiver',
      version: 2,
      idempotencyKey: randomUUID(),
    });
  } catch (error) {
    duplicateHandoverCode = String((error as { details?: { code?: string } }).details?.code ?? '');
  }
  assert.equal(duplicateHandoverCode, 'HANDOVER_ALREADY_COMPLETED');

  // ---- Master data + reservation lifecycle + exception flows ----
  await signOut(auth);
  await login('manager@wms.local');

  // Global reserved for SKU-002 was 12; the short pick consumed 2 but released
  // the full reservation of 3, leaving the three other active reservations (9).
  const sku002AfterHandover = await getDoc(doc(db, 'inventory/SKU-002'));
  assert.equal(sku002AfterHandover.get('reserved'), 9);

  await call('upsertSku', {
    skuId: 'SKU-SMOKE',
    name: 'Smoke SKU',
    uom: 'EA',
    active: true,
  });
  await call('upsertLocation', {
    locationCode: 'LOC-SMOKE',
    zone: 'SMOKE',
    active: true,
  });
  await call('upsertLocation', {
    locationCode: 'LOC-SMOKE-02',
    zone: 'SMOKE',
    active: true,
  });

  const reserveOrderNo = 'ORD-20261030-0006';
  const reserved = await call<{ status: string }>('reserveOrder', {
    orderNo: reserveOrderNo,
  });
  assert.equal(reserved.status, 'ACTIVE');
  const sku003Reserved = await getDoc(doc(db, 'inventory/SKU-003'));
  assert.equal(sku003Reserved.get('reserved'), 2);
  assert.equal(sku003Reserved.get('available'), 28);
  await call('releaseReservation', { orderNo: reserveOrderNo, reason: 'smoke release' });
  const sku003Released = await getDoc(doc(db, 'inventory/SKU-003'));
  assert.equal(sku003Released.get('reserved'), 0);
  assert.equal(sku003Released.get('available'), 30);

  const cancelled = await call<{ status: string; orderStatus: string }>('cancelDispatch', {
    dispatchNo: 'DSP-20261030-0001',
    version: 2,
    reason: 'smoke cancel',
  });
  assert.equal(cancelled.status, 'CANCELLED');
  assert.equal(cancelled.orderStatus, 'PACKED');
  const order0004 = await getDoc(doc(db, 'orders/ORD-20261030-0004'));
  assert.equal(order0004.get('status'), 'PACKED');

  // Partial return: 1 of 5 SKU-001 units. Dispatch/order must remain open.
  const partialReturn = await call<{
    status: string;
    orderStatus: string;
    fullyReturned: boolean;
    remaining: { skuId: string; qty: number }[];
  }>('createReturn', {
    returnNo: `RET-SMOKE-PARTIAL-${Date.now()}`,
    dispatchNo: dispatch.dispatchNo,
    locationCode: 'RETURNS',
    reason: 'smoke partial return',
    items: [{ skuId: 'SKU-001', qty: 1 }],
  });
  assert.equal(partialReturn.fullyReturned, false);
  assert.equal(partialReturn.status, 'HANDED_OVER');
  assert.equal(partialReturn.orderStatus, 'DISPATCHED');
  const sku001AfterPartial = await getDoc(doc(db, 'inventory/SKU-001'));
  assert.equal(sku001AfterPartial.get('onHand'), 96);
  const orderAfterPartial = await getDoc(doc(db, `orders/${orderNo}`));
  assert.equal(orderAfterPartial.get('status'), 'DISPATCHED');

  // Return the remaining 4 SKU-001 + 2 SKU-002 units.
  const returned = await call<{ status: string; orderStatus: string; fullyReturned: boolean }>(
    'createReturn',
    {
      returnNo: `RET-SMOKE-FULL-${Date.now()}`,
      dispatchNo: dispatch.dispatchNo,
      locationCode: 'RETURNS',
      reason: 'smoke full return',
      items: [
        { skuId: 'SKU-001', qty: 4 },
        { skuId: 'SKU-002', qty: 2 },
      ],
    },
  );
  assert.equal(returned.fullyReturned, true);
  assert.equal(returned.status, 'RETURNED');
  assert.equal(returned.orderStatus, 'RETURNED');
  const sku001AfterReturn = await getDoc(doc(db, 'inventory/SKU-001'));
  const sku002AfterReturn = await getDoc(doc(db, 'inventory/SKU-002'));
  assert.equal(sku001AfterReturn.get('onHand'), 100);
  assert.equal(sku002AfterReturn.get('onHand'), 50);
  const orderAfterReturn = await getDoc(doc(db, `orders/${orderNo}`));
  assert.equal(orderAfterReturn.get('status'), 'RETURNED');

  await signOut(auth);
  await login('packer@wms.local');
  const cancelPick = await call<{ status: string }>('cancelPickList', {
    pickListNo: 'PL-20261030-0002',
    version: 1,
    reason: 'smoke cancel pick',
  });
  assert.equal(cancelPick.status, 'CANCELLED');
  const order0006AfterCancel = await getDoc(doc(db, 'orders/ORD-20261030-0006'));
  assert.equal(order0006AfterCancel.get('status'), 'ALLOCATED');

  const voided = await call<{ status: string; orderStatus: string }>('voidPackage', {
    packageNo: 'PKG-20261030-0001',
    version: 1,
    reason: 'smoke void',
  });
  assert.equal(voided.status, 'VOID');
  assert.equal(voided.orderStatus, 'PICKED');
  const package0001 = await getDoc(doc(db, 'packages/PKG-20261030-0001'));
  assert.equal(package0001.get('status'), 'VOID');
  const order0003 = await getDoc(doc(db, 'orders/ORD-20261030-0003'));
  assert.equal(order0003.get('status'), 'PICKED');

  // ---- E: inventory operations ----
  await signOut(auth);
  await login('staff@wms.local');

  // Staff must be able to use delivery tracking (search + rules reads).
  const staffSearch = await call<Array<{ dispatchNo: string }>>('searchDispatches', {
    dispatchNo: 'DSP-20261030-0002',
  });
  assert.equal(staffSearch.length, 1);

  const receiptNo = `INB-SMOKE-${Date.now()}`;
  const inbound = await call<{ receiptNo: string; onHand: number; idempotent: boolean }>(
    'receiveInbound',
    {
      receiptNo,
      skuId: 'SKU-003',
      qty: 4,
      supplierName: 'Smoke Supplier',
      locationCode: 'RECEIVING',
    },
  );
  assert.equal(inbound.onHand, 34);
  assert.equal(inbound.idempotent, false);

  const duplicateInbound = await call<{ idempotent: boolean }>('receiveInbound', {
    receiptNo,
    skuId: 'SKU-003',
    qty: 4,
    supplierName: 'Smoke Supplier',
    locationCode: 'RECEIVING',
  });
  assert.equal(duplicateInbound.idempotent, true);

  await call('putAway', {
    receiptNo,
    skuId: 'SKU-003',
    qty: 4,
    toLocationCode: 'LOC-C1',
  });

  const newSkuReceiptNo = `INB-SMOKE-NEW-${Date.now()}`;
  const newSkuInbound = await call<{ onHand: number }>('receiveInbound', {
    receiptNo: newSkuReceiptNo,
    skuId: 'SKU-SMOKE',
    qty: 3,
    supplierName: 'Smoke Supplier',
    locationCode: 'LOC-SMOKE',
  });
  assert.equal(newSkuInbound.onHand, 3);
  await call('putAway', {
    receiptNo: newSkuReceiptNo,
    skuId: 'SKU-SMOKE',
    qty: 2,
    toLocationCode: 'LOC-SMOKE-02',
  });

  const countId = `CC-SMOKE-${Date.now()}`;
  await call('submitCycleCount', {
    countId,
    skuId: 'SKU-003',
    locationCode: 'LOC-C1',
    countedQty: 33,
  });

  await signOut(auth);
  await login('manager@wms.local');

  const approved = await call<{ status: string; onHand: number }>('approveCycleCount', {
    countId,
    version: 1,
    approve: true,
  });
  assert.equal(approved.status, 'APPROVED');
  assert.equal(approved.onHand, 33);

  const adjusted = await call<{ onHand: number }>('adjustStock', {
    adjustmentId: `ADJ-SMOKE-${Date.now()}`,
    skuId: 'SKU-003',
    qtyDelta: 2,
    reason: 'FOUND',
    locationCode: 'LOC-C1',
  });
  assert.equal(adjusted.onHand, 35);

  const inventoryAfter = await getDoc(doc(db, 'inventory/SKU-003'));
  assert.equal(inventoryAfter.get('onHand'), 35);
  assert.equal(inventoryAfter.get('available'), 35);

  // Reconciliation must be clean after all of the above flows.
  const reconciliation = await call<{ discrepancies: unknown[] }>('reconcileInventory', {
    apply: false,
  });
  assert.equal(reconciliation.discrepancies.length, 0);

  // A manager adjustment that would push onHand below reserved must be blocked.
  let negativeAvailableCode = '';
  try {
    await call('adjustStock', {
      adjustmentId: `ADJ-NEG-${Date.now()}`,
      skuId: 'SKU-001',
      qtyDelta: -90,
      reason: 'SYSTEM_CORRECTION',
    });
  } catch (error) {
    negativeAvailableCode = String(
      (error as { details?: { code?: string } }).details?.code ?? '',
    );
  }
  assert.equal(negativeAvailableCode, 'INSUFFICIENT_AVAILABLE_STOCK');

  console.log('Smoke test passed:', {
    orderNo,
    packageNo: created.packageNo,
    dispatchNo: dispatch.dispatchNo,
    receiptNo,
    countId,
  });
}

main()
  .then(() => {
    // Firebase client SDKs keep gRPC/WebSocket handles open; exit explicitly
    // so `firebase emulators:exec` and CI do not hang.
    process.exit(0);
  })
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
