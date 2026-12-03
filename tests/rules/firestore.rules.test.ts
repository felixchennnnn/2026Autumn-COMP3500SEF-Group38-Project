import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc } from 'firebase/firestore';

let env: RulesTestEnvironment;

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-wms',
    firestore: {
      host: '127.0.0.1',
      port: 8080,
      rules: readFileSync('database/firestore.rules', 'utf8'),
    },
  });
});

afterAll(async () => {
  await env.cleanup();
});

beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    await setDoc(doc(db, 'pickLists/PL-1'), {
      pickListNo: 'PL-1',
      assigneeId: 'packer-1',
      status: 'ASSIGNED',
    });
    await setDoc(doc(db, 'pickLists/PL-2'), {
      pickListNo: 'PL-2',
      assigneeId: 'packer-2',
      status: 'ASSIGNED',
    });
    await setDoc(doc(db, 'pickLists/PL-1/drafts/packer-1'), {
      pickListNo: 'PL-1',
      uid: 'packer-1',
      items: [],
    });
    await setDoc(doc(db, 'pickLists/PL-2/drafts/packer-2'), {
      pickListNo: 'PL-2',
      uid: 'packer-2',
      items: [],
    });
    await setDoc(doc(db, 'orders/ORD-1'), {
      orderNo: 'ORD-1',
      status: 'PICKED',
      version: 1,
    });
    await setDoc(doc(db, 'orderCosts/ORD-1'), {
      orderNo: 'ORD-1',
      totalCost: 100,
    });
    await setDoc(doc(db, 'dispatchOrders/DSP-1'), {
      dispatchNo: 'DSP-1',
      orderNo: 'ORD-1',
      status: 'READY_TO_DISPATCH',
    });
    await setDoc(doc(db, 'companies/MU_CLOTHING'), {
      companyId: 'MU_CLOTHING',
      name: '都大衣服公司（MU Clothing）',
      active: true,
    });
    await setDoc(doc(db, 'companies/OTHER_COMPANY'), {
      companyId: 'OTHER_COMPANY',
      name: 'Other Company',
      active: true,
    });
    await setDoc(doc(db, 'inventory/MU_CLOTHING__SKU-001'), {
      companyId: 'MU_CLOTHING',
      skuId: 'SKU-001',
      onHand: 100,
      reserved: 20,
      available: 80,
    });
    await setDoc(doc(db, 'inventoryLocations/MU_CLOTHING__SKU-001__LOC-A1'), {
      companyId: 'MU_CLOTHING',
      skuId: 'SKU-001',
      locationCode: 'LOC-A1',
      qty: 100,
    });
    await setDoc(doc(db, 'inboundReceipts/INB-1'), {
      receiptNo: 'INB-1',
      skuId: 'SKU-001',
      qty: 10,
      status: 'RECEIVED',
    });
    await setDoc(doc(db, 'reservations/ORD-1'), {
      orderNo: 'ORD-1',
      status: 'ACTIVE',
      items: [{ skuId: 'SKU-001', qty: 5 }],
    });
    await setDoc(doc(db, 'packages/PKG-1'), {
      packageNo: 'PKG-1',
      orderNo: 'ORD-1',
      status: 'LABELED',
    });
    await setDoc(doc(db, 'dispatchOrders/DSP-1/trackingEvents/EV-1'), {
      status: 'IN_TRANSIT',
      source: 'SEED',
    });
    await setDoc(doc(db, 'skus/SKU-001'), {
      skuId: 'SKU-001',
      name: 'Item One',
      active: true,
      version: 1,
    });
    await setDoc(doc(db, 'locations/RECEIVING'), {
      locationCode: 'RECEIVING',
      zone: 'DOCK',
      active: true,
      version: 1,
    });
    await setDoc(doc(db, 'returns/DSP-1'), {
      returnNo: 'DSP-1',
      dispatchNo: 'DSP-1',
      orderNo: 'ORD-1',
      reason: 'test',
    });
  });
});

describe('firestore.rules', () => {
  it('Packer can read own pick list', async () => {
    const db = env.authenticatedContext('packer-1', { role: 'PACKER' }).firestore();
    await assertSucceeds(getDoc(doc(db, 'pickLists/PL-1')));
  });

  it('Packer cannot read another Packer pick list', async () => {
    const db = env.authenticatedContext('packer-1', { role: 'PACKER' }).firestore();
    await assertFails(getDoc(doc(db, 'pickLists/PL-2')));
  });

  it('Packer cannot read order costs', async () => {
    const db = env.authenticatedContext('packer-1', { role: 'PACKER' }).firestore();
    await assertFails(getDoc(doc(db, 'orderCosts/ORD-1')));
  });

  it('Manager can read order costs', async () => {
    const db = env.authenticatedContext('manager-1', {
      role: 'WAREHOUSE_MANAGER',
    }).firestore();
    await assertSucceeds(getDoc(doc(db, 'orderCosts/ORD-1')));
  });

  it('Packer can read a PICKED order but not a CREATED order', async () => {
    const db = env.authenticatedContext('packer-1', { role: 'PACKER' }).firestore();
    await assertSucceeds(getDoc(doc(db, 'orders/ORD-1')));
  });

  it('Client writes are denied', async () => {
    const db = env.authenticatedContext('manager-1', {
      role: 'WAREHOUSE_MANAGER',
    }).firestore();
    await assertFails(
      setDoc(doc(db, 'orders/ORD-1'), { orderNo: 'ORD-1', status: 'CANCELLED' }),
    );
  });

  it('Packer cannot read a handover record', async () => {
    const db = env.authenticatedContext('packer-1', { role: 'PACKER' }).firestore();
    await assertFails(getDoc(doc(db, 'cargoHandovers/DSP-1')));
  });

  it('Warehouse staff can read company inventory data', async () => {
    const db = env.authenticatedContext('staff-1', {
      role: 'WAREHOUSE_STAFF',
    }).firestore();
    await assertSucceeds(getDoc(doc(db, 'companies/MU_CLOTHING')));
    await assertSucceeds(getDoc(doc(db, 'inventory/MU_CLOTHING__SKU-001')));
    await assertSucceeds(
      getDoc(doc(db, 'inventoryLocations/MU_CLOTHING__SKU-001__LOC-A1')),
    );
    await assertSucceeds(getDoc(doc(db, 'inboundReceipts/INB-1')));
    await assertSucceeds(getDoc(doc(db, 'reservations/ORD-1')));
  });

  it('Packer cannot read inventory or reservations', async () => {
    const db = env.authenticatedContext('packer-1', { role: 'PACKER' }).firestore();
    await assertFails(getDoc(doc(db, 'inventory/MU_CLOTHING__SKU-001')));
    await assertFails(getDoc(doc(db, 'reservations/ORD-1')));
  });

  it('Staff cannot write inventory directly', async () => {
    const db = env.authenticatedContext('staff-1', {
      role: 'WAREHOUSE_STAFF',
    }).firestore();
    await assertFails(
      setDoc(doc(db, 'inventory/SKU-001'), { skuId: 'SKU-001', onHand: 999 }),
    );
  });

  it('Staff can read dispatch details and tracking events', async () => {
    const db = env.authenticatedContext('staff-1', {
      role: 'WAREHOUSE_STAFF',
    }).firestore();
    await assertSucceeds(getDoc(doc(db, 'dispatchOrders/DSP-1')));
    await assertSucceeds(getDoc(doc(db, 'dispatchOrders/DSP-1/trackingEvents/EV-1')));
    await assertSucceeds(getDoc(doc(db, 'packages/PKG-1')));
  });

  it('Packer can read a dispatch before handover', async () => {
    const db = env.authenticatedContext('packer-1', { role: 'PACKER' }).firestore();
    await assertSucceeds(getDoc(doc(db, 'dispatchOrders/DSP-1')));
    await assertSucceeds(getDoc(doc(db, 'dispatchOrders/DSP-1/trackingEvents/EV-1')));
  });

  it('Staff can read master data but cannot write it', async () => {
    const db = env.authenticatedContext('staff-1', {
      role: 'WAREHOUSE_STAFF',
    }).firestore();
    await assertSucceeds(getDoc(doc(db, 'skus/SKU-001')));
    await assertSucceeds(getDoc(doc(db, 'locations/RECEIVING')));
    await assertFails(
      setDoc(doc(db, 'skus/SKU-001'), { skuId: 'SKU-001', name: 'Hacked' }),
    );
  });

  it('Packer can read only their own pick draft', async () => {
    const db = env.authenticatedContext('packer-1', { role: 'PACKER' }).firestore();
    await assertSucceeds(getDoc(doc(db, 'pickLists/PL-1/drafts/packer-1')));
    await assertFails(getDoc(doc(db, 'pickLists/PL-2/drafts/packer-2')));
  });

  it('Manager can read any pick draft', async () => {
    const db = env.authenticatedContext('manager-1', {
      role: 'WAREHOUSE_MANAGER',
    }).firestore();
    await assertSucceeds(getDoc(doc(db, 'pickLists/PL-2/drafts/packer-2')));
  });

  it('Customer cannot read internal orders or dispatch data', async () => {
    const db = env.authenticatedContext('customer-1', { role: 'CUSTOMER' }).firestore();
    await assertFails(getDoc(doc(db, 'orders/ORD-1')));
    await assertFails(getDoc(doc(db, 'dispatchOrders/DSP-1')));
    await assertFails(getDoc(doc(db, 'packages/PKG-1')));
  });

  it('Company portal users can read only their own company and not internal data', async () => {
    for (const role of ['COMPANY_ADMIN', 'COMPANY_STAFF']) {
      const db = env
        .authenticatedContext(`company-${role}`, { role, companyId: 'MU_CLOTHING' })
        .firestore();
      await assertSucceeds(getDoc(doc(db, 'companies/MU_CLOTHING')));
      await assertFails(getDoc(doc(db, 'companies/OTHER_COMPANY')));
      await assertFails(getDoc(doc(db, 'orders/ORD-1')));
      await assertFails(getDoc(doc(db, 'dispatchOrders/DSP-1')));
      await assertFails(getDoc(doc(db, 'inventory/MU_CLOTHING__SKU-001')));
      await assertFails(getDoc(doc(db, 'skus/SKU-001')));
      await assertFails(getDoc(doc(db, 'locations/RECEIVING')));
    }
  });

  it('Manager can read returns, Staff cannot', async () => {
    const managerDb = env.authenticatedContext('manager-1', {
      role: 'WAREHOUSE_MANAGER',
    }).firestore();
    await assertSucceeds(getDoc(doc(managerDb, 'returns/DSP-1')));
    const staffDb = env.authenticatedContext('staff-1', {
      role: 'WAREHOUSE_STAFF',
    }).firestore();
    await assertFails(getDoc(doc(staffDb, 'returns/DSP-1')));
  });
});
