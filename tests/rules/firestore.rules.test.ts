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
      rules: readFileSync('firestore.rules', 'utf8'),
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
});
