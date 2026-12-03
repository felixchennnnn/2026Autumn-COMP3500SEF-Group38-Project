/**
 * Emulator-first seed for the WMS demo.
 *
 * Run:
 *   npm run emulators
 *   npm run seed
 *
 * The script refuses to run against a non-emulator Firestore unless
 * ALLOW_REAL_SEED=true, because it deletes the F collections.
 */
const useRealProject = process.env.ALLOW_REAL_SEED === 'true';
const hasExplicitEmulator = Boolean(process.env.FIRESTORE_EMULATOR_HOST);
process.env.GCLOUD_PROJECT ??= useRealProject ? 'wms-phase1-prod' : 'demo-wms';
if (!useRealProject) {
  process.env.FIRESTORE_EMULATOR_HOST ??= 'localhost:8080';
  process.env.FIREBASE_AUTH_EMULATOR_HOST ??= 'localhost:9099';
  process.env.STORAGE_EMULATOR_HOST ??= 'localhost:9199';
}

import { getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore, Timestamp } from 'firebase-admin/firestore';
import { getStorage } from 'firebase-admin/storage';
import { renderLabelPdf } from '../../backend/src/modules/fulfillment/label-pdf';

if (!useRealProject && !hasExplicitEmulator) {
  throw new Error('Refusing to seed a real Firestore. Use the emulator or set ALLOW_REAL_SEED=true.');
}

if (!getApps().length) initializeApp({ projectId: process.env.GCLOUD_PROJECT });

const db = getFirestore();
const auth = getAuth();

let seedBucket: ReturnType<ReturnType<typeof getStorage>['bucket']> | null = null;

function storageBucket() {
  if (!seedBucket) {
    const bucketName =
      process.env.FIREBASE_STORAGE_BUCKET ??
      `${process.env.GCLOUD_PROJECT}${useRealProject ? '.firebasestorage.app' : '.appspot.com'}`;
    seedBucket = getStorage().bucket(bucketName);
  }
  return seedBucket;
}

const DAY = '20261030';
const CUSTOMER_EMAIL = 'customer@wms.local';
const CREATED = Timestamp.fromDate(new Date('2026-10-30T01:00:00Z'));
const PACKED_AT = Timestamp.fromDate(new Date('2026-10-30T03:00:00Z'));
const HANDED_AT = Timestamp.fromDate(new Date('2026-10-30T05:00:00Z'));
const IN_TRANSIT_AT = Timestamp.fromDate(new Date('2026-10-30T06:00:00Z'));
const PICKUP_AT = Timestamp.fromDate(new Date('2026-10-30T04:00:00Z'));
const OUT_FOR_DELIVERY_AT = Timestamp.fromDate(new Date('2026-10-30T07:00:00Z'));
const AWAITING_PICKUP_AT = Timestamp.fromDate(new Date('2026-10-30T07:45:00Z'));
const DELIVERED_AT = Timestamp.fromDate(new Date('2026-10-30T08:30:00Z'));

const COLLECTIONS = [
  'users',
  'allowedUsers',
  'companies',
  'orders',
  'orderCosts',
  'pickLists',
  'packages',
  'labels',
  'carriers',
  'fleets',
  'dispatchOrders',
  'cargoHandovers',
  'returns',
  'skus',
  'locations',
  'activeDispatchByOrder',
  'packageDispatchLocks',
  'idempotencyKeys',
  'uniqueKeys',
  'counters',
  'auditLogs',
  'inventory',
  'inventoryLocations',
  'stockMovements',
  'reservations',
  'inboundReceipts',
  'cycleCounts',
  'stockAdjustments',
];

type SeedUser = {
  email: string;
  name: string;
  role: string;
  roles: string[];
  companyId?: string;
  companyName?: string;
};

const COMPANY_ID = 'MU_CLOTHING';
const COMPANY_NAME = '都大衣服公司（MU Clothing）';
const COMPANY_EMAIL = 'muclothing@wms.local';

const USERS: SeedUser[] = [
  { email: 'packer@wms.local', name: 'Demo Packer', role: 'PACKER', roles: ['PACKER'] },
  {
    email: 'coordinator@wms.local',
    name: 'Demo Coordinator',
    role: 'LOGISTICS_COORDINATOR',
    roles: ['LOGISTICS_COORDINATOR'],
  },
  {
    email: 'manager@wms.local',
    name: 'Demo Manager',
    role: 'WAREHOUSE_MANAGER',
    roles: ['WAREHOUSE_MANAGER'],
  },
  {
    email: 'staff@wms.local',
    name: 'Demo Staff',
    role: 'WAREHOUSE_STAFF',
    roles: ['WAREHOUSE_STAFF'],
  },
  {
    email: CUSTOMER_EMAIL,
    name: 'Demo Customer',
    role: 'CUSTOMER',
    roles: ['CUSTOMER'],
  },
  {
    email: COMPANY_EMAIL,
    name: COMPANY_NAME,
    role: 'COMPANY_ADMIN',
    roles: ['COMPANY_ADMIN'],
    companyId: COMPANY_ID,
    companyName: COMPANY_NAME,
  },
  {
    // One account, several roles: switch from the header after login.
    email: 'multi@wms.local',
    name: 'Demo Multi-Role',
    role: 'WAREHOUSE_MANAGER',
    roles: ['WAREHOUSE_MANAGER', 'LOGISTICS_COORDINATOR', 'WAREHOUSE_STAFF'],
  },
];

async function clearCollections() {
  for (const name of COLLECTIONS) {
    await db.recursiveDelete(db.collection(name));
  }
}

async function seedUsersAndRoles() {
  const byRole: Record<string, string> = {};
  for (const seed of USERS) {
    let uid: string;
    try {
      const existing = await auth.getUserByEmail(seed.email);
      uid = existing.uid;
      await auth.updateUser(uid, { displayName: seed.name, password: 'Dev@12345' });
    } catch {
      const created = await auth.createUser({
        email: seed.email,
        password: 'Dev@12345',
        displayName: seed.name,
      });
      uid = created.uid;
    }
    await auth.setCustomUserClaims(uid, {
      role: seed.role,
      roles: seed.roles,
      ...(seed.companyId
        ? { companyId: seed.companyId, companyName: seed.companyName }
        : {}),
    });
    await db.doc(`users/${uid}`).set({
      email: seed.email,
      name: seed.name,
      role: seed.role,
      roles: seed.roles,
      ...(seed.companyId
        ? { companyId: seed.companyId, companyName: seed.companyName }
        : {}),
      active: true,
      createdAt: CREATED,
      updatedAt: CREATED,
    });
    await db.doc(`allowedUsers/${seed.email}`).set({
      email: seed.email,
      name: seed.name,
      role: seed.role,
      roles: seed.roles,
      ...(seed.companyId
        ? { companyId: seed.companyId, companyName: seed.companyName }
        : {}),
      active: true,
      createdAt: CREATED,
    });
    byRole[seed.role] ??= uid;
  }
  return byRole;
}

async function seedMasterData(packerUid: string, staffUid: string) {
  await db.doc(`companies/${COMPANY_ID}`).set({
    companyId: COMPANY_ID,
    name: COMPANY_NAME,
    contactEmail: COMPANY_EMAIL,
    active: true,
    createdAt: CREATED,
    updatedAt: CREATED,
  });

  for (const sku of [
    { skuId: 'SKU-001', name: 'Item One', barcode: 'BC-SKU-001', weightKg: 1.2 },
    { skuId: 'SKU-002', name: 'Item Two', barcode: 'BC-SKU-002', weightKg: 2.4 },
    { skuId: 'SKU-003', name: 'Item Three', barcode: 'BC-SKU-003', weightKg: 0.8 },
  ]) {
    await db.doc(`skus/${sku.skuId}`).set({
      ...sku,
      uom: 'EA',
      reorderPoint: 10,
      active: true,
      version: 1,
      createdAt: CREATED,
      updatedAt: CREATED,
    });
    await db.doc(`uniqueKeys/skuBarcode_${sku.barcode}`).set({
      type: 'skuBarcode',
      value: sku.barcode,
      entityId: sku.skuId,
      createdAt: CREATED,
    });
  }
  for (const location of [
    { locationCode: 'RECEIVING', zone: 'DOCK', aisle: 'R1', capacity: 1000 },
    { locationCode: 'RETURNS', zone: 'RETURNS', aisle: 'R2', capacity: 500 },
    { locationCode: 'LOC-A1', zone: 'A', aisle: 'A1', capacity: 200 },
    { locationCode: 'LOC-A2', zone: 'A', aisle: 'A2', capacity: 200 },
    { locationCode: 'LOC-B1', zone: 'B', aisle: 'B1', capacity: 150 },
    { locationCode: 'LOC-B2', zone: 'B', aisle: 'B2', capacity: 150 },
    { locationCode: 'LOC-C1', zone: 'C', aisle: 'C1', capacity: 100 },
  ]) {
    await db.doc(`locations/${location.locationCode}`).set({
      ...location,
      active: true,
      version: 1,
      createdAt: CREATED,
      updatedAt: CREATED,
    });
  }

  await db.doc('carriers/CAR-01').set({
    code: 'CAR-01',
    name: 'Carrier A',
    active: true,
    createdAt: CREATED,
    updatedAt: CREATED,
  });
  await db.doc('carriers/CAR-02').set({
    code: 'CAR-02',
    name: 'Carrier B',
    active: true,
    createdAt: CREATED,
    updatedAt: CREATED,
  });
  await db.doc('fleets/FLT-01').set({
    carrierId: 'CAR-01',
    plateNo: 'ABC-1234',
    driverName: 'Driver A',
    driverPhone: '0900-000-001',
    active: true,
  });
  await db.doc('fleets/FLT-02').set({
    carrierId: 'CAR-01',
    plateNo: 'ABC-5678',
    driverName: 'Driver B',
    driverPhone: '0900-000-002',
    active: true,
  });
  await db.doc('fleets/FLT-03').set({
    carrierId: 'CAR-02',
    plateNo: 'XYZ-9999',
    driverName: 'Driver C',
    driverPhone: '0900-000-003',
    active: false,
  });

  for (const inventory of [
    { skuId: 'SKU-001', onHand: 100, reserved: 20, available: 80 },
    { skuId: 'SKU-002', onHand: 50, reserved: 12, available: 38 },
    { skuId: 'SKU-003', onHand: 30, reserved: 0, available: 30 },
  ]) {
    await db.doc(`inventory/${COMPANY_ID}__${inventory.skuId}`).set({
      companyId: COMPANY_ID,
      ...inventory,
      updatedAt: CREATED,
    });
  }

  for (const location of [
    { skuId: 'SKU-001', locationCode: 'LOC-A1', qty: 60 },
    { skuId: 'SKU-001', locationCode: 'LOC-A2', qty: 40 },
    { skuId: 'SKU-002', locationCode: 'LOC-B1', qty: 30 },
    { skuId: 'SKU-002', locationCode: 'LOC-B2', qty: 20 },
    { skuId: 'SKU-003', locationCode: 'LOC-C1', qty: 30 },
  ]) {
    await db.doc(
      `inventoryLocations/${COMPANY_ID}__${location.skuId}__${location.locationCode}`,
    ).set({
      companyId: COMPANY_ID,
      skuId: location.skuId,
      locationCode: location.locationCode,
      qty: location.qty,
      updatedAt: CREATED,
    });
  }

  const reservationItems = [
    { skuId: 'SKU-001', qty: 5 },
    { skuId: 'SKU-002', qty: 3 },
  ];
  for (const orderNo of [
    `ORD-${DAY}-0001`,
    `ORD-${DAY}-0002`,
    `ORD-${DAY}-0003`,
    `ORD-${DAY}-0004`,
  ]) {
    await db.doc(`reservations/${orderNo}`).set({
      orderNo,
      companyId: COMPANY_ID,
      status: 'ACTIVE',
      items: reservationItems,
      updatedAt: CREATED,
    });
  }
  await db.doc(`reservations/ORD-${DAY}-0005`).set({
    orderNo: `ORD-${DAY}-0005`,
    companyId: COMPANY_ID,
    status: 'CONSUMED',
    items: reservationItems,
    updatedAt: CREATED,
    consumedAt: HANDED_AT,
  });

  // Demo data for E's inbound / cycle-count screens.
  await db.doc(`inboundReceipts/INB-${DAY}-0001`).set({
    receiptNo: `INB-${DAY}-0001`,
    companyId: COMPANY_ID,
    companyName: COMPANY_NAME,
    skuId: 'SKU-003',
    qty: 10,
    putAwayQty: 10,
    supplierName: 'Demo Supplier',
    locationCode: 'RECEIVING',
    status: 'PUT_AWAY',
    note: 'Seed receipt',
    receivedBy: staffUid,
    receivedAt: CREATED,
  });
  await db.doc(`cycleCounts/CC-${DAY}-0001`).set({
    countId: `CC-${DAY}-0001`,
    companyId: COMPANY_ID,
    companyName: COMPANY_NAME,
    skuId: 'SKU-003',
    locationCode: 'LOC-C1',
    systemQty: 30,
    countedQty: 29,
    difference: -1,
    status: 'PENDING',
    version: 1,
    countedBy: staffUid,
    countedAt: CREATED,
    note: 'Seed count — approve in demo',
  });

  // Pick list for the ALLOCATED order.
  await db.doc(`pickLists/PL-${DAY}-0001`).set({
    pickListNo: `PL-${DAY}-0001`,
    orderNo: `ORD-${DAY}-0001`,
    assigneeId: packerUid,
    assigneeName: 'Demo Packer',
    companyId: COMPANY_ID,
    companyName: COMPANY_NAME,
    status: 'ASSIGNED',
    version: 1,
    createdAt: CREATED,
    updatedAt: CREATED,
  });
  for (const item of [
    { id: 'SKU-001_LOC-A1', orderItemId: 'SKU-001', skuCode: 'SKU-001', name: 'Item One', locationCode: 'LOC-A1', requiredQty: 3 },
    { id: 'SKU-001_LOC-A2', orderItemId: 'SKU-001', skuCode: 'SKU-001', name: 'Item One', locationCode: 'LOC-A2', requiredQty: 2 },
    { id: 'SKU-002_LOC-B1', orderItemId: 'SKU-002', skuCode: 'SKU-002', name: 'Item Two', locationCode: 'LOC-B1', requiredQty: 3 },
  ]) {
    await db.doc(`pickLists/PL-${DAY}-0001/items/${item.id}`).set({
      orderItemId: item.orderItemId,
      skuCode: item.skuCode,
      name: item.name,
      locationCode: item.locationCode,
      requiredQty: item.requiredQty,
      pickedQty: 0,
      shortQty: 0,
      shortageReason: null,
      shortageNote: null,
    });
  }
}

type ItemSeed = {
  skuId: string;
  skuCode: string;
  name: string;
  requiredQty: number;
  pickedQty: number;
  packagedQty: number;
  packedQty: number;
};

async function seedOrder(
  orderNo: string,
  status: string,
  customerName: string,
  items: ItemSeed[],
  hasShortage = false,
  customerEmail?: string,
) {
  await db.doc(`orders/${orderNo}`).set({
    orderNo,
    status,
    customerName,
    ...(customerEmail ? { customerEmail } : {}),
    companyId: COMPANY_ID,
    companyName: COMPANY_NAME,
    destination: 'Taipei Hub',
    warehouseId: 'WH-01',
    hasShortage,
    version: 1,
    createdAt: CREATED,
    updatedAt: CREATED,
  });
  for (const item of items) {
    await db.doc(`orders/${orderNo}/items/${item.skuId}`).set({
      orderItemId: item.skuId,
      skuId: item.skuId,
      skuCode: item.skuCode,
      name: item.name,
      requiredQty: item.requiredQty,
      pickedQty: item.pickedQty,
      packagedQty: item.packagedQty,
      packedQty: item.packedQty,
    });
  }
}

async function seedPackage(
  packageNo: string,
  orderNo: string,
  status: string,
  items: { skuId: string; qty: number }[],
  label = false,
  customerName = '',
  dispatchNo: string | null = null,
) {
  await db.doc(`packages/${packageNo}`).set({
    packageNo,
    orderNo,
    companyId: COMPANY_ID,
    companyName: COMPANY_NAME,
    status,
    note: null,
    weightKg: 2.4,
    lengthCm: 30,
    widthCm: 20,
    heightCm: 15,
    sealedAt: status === 'OPEN' ? null : PACKED_AT,
    version: 1,
    createdAt: PACKED_AT,
    updatedAt: PACKED_AT,
  });
  for (const item of items) {
    await db.doc(`packages/${packageNo}/items/${item.skuId}`).set({
      orderItemId: item.skuId,
      qty: item.qty,
    });
  }
  if (label) {
    const pdfPath = `labels/${packageNo}.pdf`;
    let pdfSize = 0;
    let hasPdf = false;
    try {
      const pdf = await renderLabelPdf({
        packageNo,
        orderNo,
        customerName,
        dispatchNo,
        destination: 'Taipei Hub',
        itemCount: items.length,
        totalQty: items.reduce((sum, item) => sum + item.qty, 0),
        reprintCount: 0,
        generatedAt: PACKED_AT.toDate(),
      });
      await storageBucket().file(pdfPath).save(pdf, {
        resumable: false,
        contentType: 'application/pdf',
        metadata: { metadata: { packageNo, orderNo, seeded: 'true' } },
      });
      pdfSize = pdf.length;
      hasPdf = true;
    } catch (error) {
      console.warn(`Seed label PDF upload failed for ${packageNo}`, error);
    }

    await db.doc(`labels/${packageNo}`).set({
      packageNo,
      barcode: packageNo,
      format: 'PDF_A6_CODE128_QR',
      pdfPath: hasPdf ? pdfPath : null,
      pdfSize,
      pdfPending: !hasPdf,
      dispatchNo,
      printedAt: PACKED_AT,
      reprintCount: 0,
      createdAt: PACKED_AT,
      updatedAt: PACKED_AT,
    });
  }
}

async function seedDispatch(
  dispatchNo: string,
  orderNo: string,
  status: string,
  packageNos: string[],
  options: {
    carrierId?: string;
    carrierName?: string;
    fleetId?: string;
    plateNo?: string;
    trackingNo?: string;
    handedOverAt?: Timestamp | null;
    pickupCode?: string;
    pickupLocation?: string;
    signedAt?: Timestamp | null;
  } = {},
) {
  await db.doc(`dispatchOrders/${dispatchNo}`).set({
    dispatchNo,
    orderNo,
    companyId: COMPANY_ID,
    companyName: COMPANY_NAME,
    status,
    carrierId: options.carrierId ?? null,
    carrierName: options.carrierName ?? null,
    fleetId: options.fleetId ?? null,
    plateNo: options.plateNo ?? null,
    pickupAt: options.carrierId ? PICKUP_AT : null,
    trackingNo: options.trackingNo ?? null,
    handedOverAt: options.handedOverAt ?? null,
    pickupCode: options.pickupCode ?? null,
    pickupLocation: options.pickupLocation ?? null,
    signedAt: options.signedAt ?? null,
    version: options.carrierId ? 2 : 1,
    createdAt: CREATED,
    updatedAt: CREATED,
  });
  for (const packageNo of packageNos) {
    await db.doc(`dispatchOrders/${dispatchNo}/packages/${packageNo}`).set({
      packageNo,
      active: true,
      addedAt: CREATED,
    });
    await db.doc(`packageDispatchLocks/${packageNo}`).set({
      packageNo,
      dispatchNo,
      active: true,
      updatedAt: CREATED,
    });
  }
  await db.doc(`activeDispatchByOrder/${orderNo}`).set({
    orderNo,
    dispatchNo,
    active: true,
    updatedAt: CREATED,
  });
  if (options.trackingNo) {
    await db.doc(`uniqueKeys/trackingNo_${options.trackingNo}`).set({
      type: 'trackingNo',
      value: options.trackingNo,
      entityId: dispatchNo,
      createdAt: CREATED,
    });
  }
}

async function main() {
  await clearCollections();
  const uids = await seedUsersAndRoles();
  const packerUid = uids.PACKER!;
  const staffUid = uids.WAREHOUSE_STAFF!;
  await seedMasterData(packerUid, staffUid);

  const baseItems: ItemSeed[] = [
    { skuId: 'SKU-001', skuCode: 'SKU-001', name: 'Item One', requiredQty: 5, pickedQty: 0, packagedQty: 0, packedQty: 0 },
    { skuId: 'SKU-002', skuCode: 'SKU-002', name: 'Item Two', requiredQty: 3, pickedQty: 0, packagedQty: 0, packedQty: 0 },
  ];

  await seedOrder(`ORD-${DAY}-0001`, 'ALLOCATED', 'Customer A', baseItems);

  await seedOrder(`ORD-${DAY}-0002`, 'PICKED', 'Customer B', [
    { ...baseItems[0]!, pickedQty: 5 },
    { ...baseItems[1]!, pickedQty: 3 },
  ]);

  await seedOrder(
    `ORD-${DAY}-0003`,
    'PACKED',
    'Customer C',
    [
      { ...baseItems[0]!, pickedQty: 5, packagedQty: 5, packedQty: 5 },
      { ...baseItems[1]!, pickedQty: 3, packagedQty: 3, packedQty: 3 },
    ],
    false,
    CUSTOMER_EMAIL,
  );
  await seedPackage(
    `PKG-${DAY}-0001`,
    `ORD-${DAY}-0003`,
    'LABELED',
    [{ skuId: 'SKU-001', qty: 3 }],
    true,
    'Customer C',
  );
  await seedPackage(
    `PKG-${DAY}-0002`,
    `ORD-${DAY}-0003`,
    'LABELED',
    [
      { skuId: 'SKU-001', qty: 2 },
      { skuId: 'SKU-002', qty: 3 },
    ],
    true,
    'Customer C',
  );

  await seedOrder(
    `ORD-${DAY}-0004`,
    'READY_TO_DISPATCH',
    'Customer D',
    [
      { ...baseItems[0]!, pickedQty: 5, packagedQty: 5, packedQty: 5 },
      { ...baseItems[1]!, pickedQty: 3, packagedQty: 3, packedQty: 3 },
    ],
    false,
    CUSTOMER_EMAIL,
  );
  await seedPackage(
    `PKG-${DAY}-0003`,
    `ORD-${DAY}-0004`,
    'LABELED',
    [{ skuId: 'SKU-001', qty: 5 }],
    true,
    'Customer D',
    `DSP-${DAY}-0001`,
  );
  await seedPackage(
    `PKG-${DAY}-0004`,
    `ORD-${DAY}-0004`,
    'LABELED',
    [{ skuId: 'SKU-002', qty: 3 }],
    true,
    'Customer D',
    `DSP-${DAY}-0001`,
  );
  await seedDispatch(`DSP-${DAY}-0001`, `ORD-${DAY}-0004`, 'ASSIGNED', [
    `PKG-${DAY}-0003`,
    `PKG-${DAY}-0004`,
  ], {
    carrierId: 'CAR-01',
    carrierName: 'Carrier A',
    fleetId: 'FLT-01',
    plateNo: 'ABC-1234',
    trackingNo: 'TRK-0001',
  });

  await seedOrder(`ORD-${DAY}-0006`, 'ALLOCATED', 'Customer F', [
    { skuId: 'SKU-003', skuCode: 'SKU-003', name: 'Item Three', requiredQty: 2, pickedQty: 0, packagedQty: 0, packedQty: 0 },
  ]);
  await db.doc(`pickLists/PL-${DAY}-0002`).set({
    pickListNo: `PL-${DAY}-0002`,
    orderNo: `ORD-${DAY}-0006`,
    assigneeId: packerUid,
    assigneeName: 'Demo Packer',
    companyId: COMPANY_ID,
    companyName: COMPANY_NAME,
    status: 'ASSIGNED',
    version: 1,
    createdAt: CREATED,
    updatedAt: CREATED,
  });
  await db.doc(`pickLists/PL-${DAY}-0002/items/SKU-003_LOC-C1`).set({
    orderItemId: 'SKU-003',
    skuCode: 'SKU-003',
    name: 'Item Three',
    locationCode: 'LOC-C1',
    requiredQty: 2,
    pickedQty: 0,
    shortQty: 0,
    shortageReason: null,
    shortageNote: null,
  });

  await seedOrder(
    `ORD-${DAY}-0005`,
    'DISPATCHED',
    'Customer E',
    [
      { ...baseItems[0]!, pickedQty: 5, packagedQty: 5, packedQty: 5 },
      { ...baseItems[1]!, pickedQty: 3, packagedQty: 3, packedQty: 3 },
    ],
    false,
    CUSTOMER_EMAIL,
  );
  await seedPackage(
    `PKG-${DAY}-0005`,
    `ORD-${DAY}-0005`,
    'LABELED',
    [
      { skuId: 'SKU-001', qty: 5 },
      { skuId: 'SKU-002', qty: 3 },
    ],
    true,
    'Customer E',
    `DSP-${DAY}-0002`,
  );
  await seedDispatch(`DSP-${DAY}-0002`, `ORD-${DAY}-0005`, 'IN_TRANSIT', [
    `PKG-${DAY}-0005`,
  ], {
    carrierId: 'CAR-01',
    carrierName: 'Carrier A',
    fleetId: 'FLT-02',
    plateNo: 'ABC-5678',
    trackingNo: 'TRK-0002',
    handedOverAt: HANDED_AT,
    pickupCode: '618074',
    pickupLocation: 'Taipei Hub',
  });
  await db.doc(`cargoHandovers/DSP-${DAY}-0002`).set({
    dispatchNo: `DSP-${DAY}-0002`,
    orderNo: `ORD-${DAY}-0005`,
    confirmedBy: uids.LOGISTICS_COORDINATOR,
    receiverName: 'Receiver E',
    handoverAt: HANDED_AT,
    note: null,
    hasDiscrepancy: false,
    discrepancyNote: null,
    signaturePath: null,
    createdAt: HANDED_AT,
  });
  await db.doc(`dispatchOrders/DSP-${DAY}-0002/trackingEvents/SEED_1`).set({
    status: 'IN_TRANSIT',
    location: 'Taipei Hub',
    lat: 25.033,
    lng: 121.5654,
    description: 'Seed in-transit event',
    occurredAt: IN_TRANSIT_AT,
    source: 'SEED',
    externalEventId: null,
    createdAt: IN_TRANSIT_AT,
  });
  await db.doc(`dispatchOrders/DSP-${DAY}-0002/trackingEvents/SEED_2`).set({
    status: 'OUT_FOR_DELIVERY',
    location: 'Taipei City',
    lat: 25.0478,
    lng: 121.5319,
    description: 'Seed out-for-delivery event',
    occurredAt: OUT_FOR_DELIVERY_AT,
    source: 'SEED',
    externalEventId: null,
    createdAt: OUT_FOR_DELIVERY_AT,
  });

  // --- Customer portal demo: awaiting pickup (with pickup code) ---
  await seedOrder(
    `ORD-${DAY}-0007`,
    'DISPATCHED',
    'Customer G',
    [
      { skuId: 'SKU-001', skuCode: 'SKU-001', name: 'Item One', requiredQty: 2, pickedQty: 2, packagedQty: 2, packedQty: 2 },
      { skuId: 'SKU-003', skuCode: 'SKU-003', name: 'Item Three', requiredQty: 1, pickedQty: 1, packagedQty: 1, packedQty: 1 },
    ],
    false,
    CUSTOMER_EMAIL,
  );
  await seedPackage(
    `PKG-${DAY}-0006`,
    `ORD-${DAY}-0007`,
    'LABELED',
    [
      { skuId: 'SKU-001', qty: 2 },
      { skuId: 'SKU-003', qty: 1 },
    ],
    true,
    'Customer G',
    `DSP-${DAY}-0003`,
  );
  await seedDispatch(`DSP-${DAY}-0003`, `ORD-${DAY}-0007`, 'AWAITING_PICKUP', [
    `PKG-${DAY}-0006`,
  ], {
    carrierId: 'CAR-02',
    carrierName: 'Carrier B',
    fleetId: 'FLT-03',
    plateNo: 'XYZ-9999',
    trackingNo: 'TRK-0003',
    handedOverAt: HANDED_AT,
    pickupCode: '482913',
    pickupLocation: '台北車站智能櫃 A-12',
  });
  await db.doc(`cargoHandovers/DSP-${DAY}-0003`).set({
    dispatchNo: `DSP-${DAY}-0003`,
    orderNo: `ORD-${DAY}-0007`,
    confirmedBy: uids.LOGISTICS_COORDINATOR,
    receiverName: 'Receiver G',
    handoverAt: HANDED_AT,
    note: null,
    hasDiscrepancy: false,
    discrepancyNote: null,
    signaturePath: null,
    createdAt: HANDED_AT,
  });
  await db.doc(`dispatchOrders/DSP-${DAY}-0003/trackingEvents/SEED_1`).set({
    status: 'IN_TRANSIT',
    location: 'Taipei Hub',
    lat: 25.033,
    lng: 121.5654,
    description: 'Seed in-transit event',
    occurredAt: IN_TRANSIT_AT,
    source: 'SEED',
    externalEventId: null,
    createdAt: IN_TRANSIT_AT,
  });
  await db.doc(`dispatchOrders/DSP-${DAY}-0003/trackingEvents/SEED_2`).set({
    status: 'OUT_FOR_DELIVERY',
    location: 'Taipei Station',
    lat: 25.0478,
    lng: 121.517,
    description: 'Seed out-for-delivery event',
    occurredAt: OUT_FOR_DELIVERY_AT,
    source: 'SEED',
    externalEventId: null,
    createdAt: OUT_FOR_DELIVERY_AT,
  });
  await db.doc(`dispatchOrders/DSP-${DAY}-0003/trackingEvents/SEED_3`).set({
    status: 'AWAITING_PICKUP',
    location: '台北車站智能櫃 A-12',
    lat: 25.0478,
    lng: 121.517,
    description: '包裹已送達智能櫃，請憑取件碼取件',
    occurredAt: AWAITING_PICKUP_AT,
    source: 'SEED',
    externalEventId: null,
    createdAt: AWAITING_PICKUP_AT,
  });

  // --- Customer portal demo: signed for ---
  await seedOrder(
    `ORD-${DAY}-0008`,
    'DELIVERED',
    'Customer H',
    [
      { skuId: 'SKU-002', skuCode: 'SKU-002', name: 'Item Two', requiredQty: 4, pickedQty: 4, packagedQty: 4, packedQty: 4 },
    ],
    false,
    CUSTOMER_EMAIL,
  );
  await seedPackage(
    `PKG-${DAY}-0007`,
    `ORD-${DAY}-0008`,
    'LABELED',
    [{ skuId: 'SKU-002', qty: 4 }],
    true,
    'Customer H',
    `DSP-${DAY}-0004`,
  );
  await seedDispatch(`DSP-${DAY}-0004`, `ORD-${DAY}-0008`, 'DELIVERED', [
    `PKG-${DAY}-0007`,
  ], {
    carrierId: 'CAR-01',
    carrierName: 'Carrier A',
    fleetId: 'FLT-01',
    plateNo: 'ABC-1234',
    trackingNo: 'TRK-0004',
    handedOverAt: HANDED_AT,
    pickupCode: '731205',
    signedAt: DELIVERED_AT,
  });
  await db.doc(`cargoHandovers/DSP-${DAY}-0004`).set({
    dispatchNo: `DSP-${DAY}-0004`,
    orderNo: `ORD-${DAY}-0008`,
    confirmedBy: uids.LOGISTICS_COORDINATOR,
    receiverName: 'Receiver H',
    handoverAt: HANDED_AT,
    note: null,
    hasDiscrepancy: false,
    discrepancyNote: null,
    signaturePath: null,
    createdAt: HANDED_AT,
  });
  await db.doc(`dispatchOrders/DSP-${DAY}-0004/trackingEvents/SEED_1`).set({
    status: 'IN_TRANSIT',
    location: 'Taipei Hub',
    lat: 25.033,
    lng: 121.5654,
    description: 'Seed in-transit event',
    occurredAt: IN_TRANSIT_AT,
    source: 'SEED',
    externalEventId: null,
    createdAt: IN_TRANSIT_AT,
  });
  await db.doc(`dispatchOrders/DSP-${DAY}-0004/trackingEvents/SEED_2`).set({
    status: 'OUT_FOR_DELIVERY',
    location: 'Customer H address',
    lat: 25.033,
    lng: 121.5654,
    description: 'Seed out-for-delivery event',
    occurredAt: OUT_FOR_DELIVERY_AT,
    source: 'SEED',
    externalEventId: null,
    createdAt: OUT_FOR_DELIVERY_AT,
  });
  await db.doc(`dispatchOrders/DSP-${DAY}-0004/trackingEvents/SEED_3`).set({
    status: 'DELIVERED',
    location: 'Customer H address',
    lat: 25.033,
    lng: 121.5654,
    description: '收件人已簽收',
    occurredAt: DELIVERED_AT,
    source: 'SEED',
    externalEventId: null,
    createdAt: DELIVERED_AT,
  });

  await db.doc(`counters/package-${DAY}`).set({
    value: 7,
    updatedAt: CREATED,
  });
  await db.doc(`counters/dispatch-${DAY}`).set({
    value: 4,
    updatedAt: CREATED,
  });

  console.log('Seed complete:');
  console.log(JSON.stringify({
    users: USERS.map(
      (user) => `${user.email} / Dev@12345 (${user.roles.join(' + ')})`,
    ),
    orders: 8,
    pickLists: 2,
    skus: 3,
    locations: 7,
    packages: 7,
    dispatches: 4,
    customerDemo: `${CUSTOMER_EMAIL} sees 5 parcels, including AWAITING_PICKUP code 482913`,
    note: 'Start emulators first; then run npm run seed.',
  }, null, 2));
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
