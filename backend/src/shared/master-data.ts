import type { Transaction } from 'firebase-admin/firestore';
import { db } from './firestore';
import { DomainError } from '../core/domain-error';

export interface SkuRecord {
  skuId: string;
  name: string;
  barcode?: string;
  uom: string;
  active: boolean;
  version: number;
}

export interface LocationRecord {
  locationCode: string;
  zone: string;
  active: boolean;
  version: number;
}

export async function requireActiveSku(
  tx: Transaction,
  skuId: string,
): Promise<SkuRecord> {
  const snap = await tx.get(db.doc(`skus/${skuId}`));
  if (!snap.exists) {
    throw new DomainError('NOT_FOUND', { skuId, reason: 'SKU_NOT_FOUND' });
  }
  if (snap.get('active') !== true) {
    throw new DomainError('INVALID_STATE', { skuId, reason: 'SKU_INACTIVE' });
  }
  return {
    skuId,
    name: String(snap.get('name') ?? skuId),
    barcode: (snap.get('barcode') as string | null) ?? undefined,
    uom: String(snap.get('uom') ?? 'EA'),
    active: true,
    version: Number(snap.get('version') ?? 1),
  };
}

export async function requireActiveLocation(
  tx: Transaction,
  locationCode: string,
): Promise<LocationRecord> {
  const snap = await tx.get(db.doc(`locations/${locationCode}`));
  if (!snap.exists) {
    throw new DomainError('NOT_FOUND', {
      locationCode,
      reason: 'LOCATION_NOT_FOUND',
    });
  }
  if (snap.get('active') !== true) {
    throw new DomainError('INVALID_STATE', {
      locationCode,
      reason: 'LOCATION_INACTIVE',
    });
  }
  return {
    locationCode,
    zone: String(snap.get('zone') ?? ''),
    active: true,
    version: Number(snap.get('version') ?? 1),
  };
}
