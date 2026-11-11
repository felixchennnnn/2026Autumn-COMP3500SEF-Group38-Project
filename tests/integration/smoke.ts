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

  await call('startPickList', { pickListNo, version: 1 });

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

  // ---- E: inventory operations ----
  await signOut(auth);
  await login('staff@wms.local');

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
