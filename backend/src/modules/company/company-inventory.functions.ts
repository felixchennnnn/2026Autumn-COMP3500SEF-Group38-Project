import { onCall } from 'firebase-functions/v2/https';
import type {
  CompanyCatalogItem,
  CompanyCycleCount,
  CompanyInboundReceipt,
  CompanyInventoryActivity,
  CompanyInventoryItem,
  CompanyInventoryLocation,
  CompanyStockMovement,
  CycleCountStatus,
  InventoryMovementType,
} from '../../shared/domain';
import { db } from '../../shared/firestore';
import { requireCompanyContext } from './company-context';
import { toIso } from './company-shared';

/**
 * Company portal inventory feed: own stock, bins, inbound receipts, cycle
 * counts, movements, active SKU catalog and usable warehouse locations.
 */
export const listCompanyInventory = onCall({ region: 'asia-east1' }, async (request) => {
  const context = await requireCompanyContext(
    request,
    'COMPANY_ADMIN',
    'COMPANY_STAFF',
  );

  const [
    inventorySnap,
    locationSnap,
    receiptSnap,
    countSnap,
    movementSnap,
    skuSnap,
    warehouseLocationSnap,
  ] = await Promise.all([
    db.collection('inventory').where('companyId', '==', context.companyId).get(),
    db
      .collection('inventoryLocations')
      .where('companyId', '==', context.companyId)
      .get(),
    db
      .collection('inboundReceipts')
      .where('companyId', '==', context.companyId)
      .limit(100)
      .get(),
    db
      .collection('cycleCounts')
      .where('companyId', '==', context.companyId)
      .limit(100)
      .get(),
    db
      .collection('stockMovements')
      .where('companyId', '==', context.companyId)
      .limit(100)
      .get(),
    db.collection('skus').get(),
    db.collection('locations').where('active', '==', true).get(),
  ]);

  const skuById = new Map(
    skuSnap.docs.map((doc) => [
      doc.id,
      {
        name: String(doc.get('name') ?? doc.id),
        uom: String(doc.get('uom') ?? 'EA'),
        barcode: (doc.get('barcode') as string | null) ?? undefined,
        active: doc.get('active') === true,
      },
    ]),
  );

  const availableBySku = new Map<string, number>();
  const items: CompanyInventoryItem[] = inventorySnap.docs
    .map((doc) => {
      const skuId = String(doc.get('skuId') ?? doc.id.split('__')[1] ?? doc.id);
      const sku = skuById.get(skuId);
      const available = Number(doc.get('available') ?? 0);
      availableBySku.set(skuId, available);
      return {
        skuId,
        name: sku?.name ?? skuId,
        uom: sku?.uom ?? 'EA',
        onHand: Number(doc.get('onHand') ?? 0),
        reserved: Number(doc.get('reserved') ?? 0),
        available,
      };
    })
    .sort((a, b) => a.skuId.localeCompare(b.skuId));

  const locations: CompanyInventoryLocation[] = locationSnap.docs
    .map((doc) => {
      const skuId = String(doc.get('skuId') ?? '');
      return {
        skuId,
        name: skuById.get(skuId)?.name ?? skuId,
        locationCode: String(doc.get('locationCode') ?? ''),
        qty: Number(doc.get('qty') ?? 0),
      };
    })
    .sort((a, b) =>
      `${a.skuId}${a.locationCode}`.localeCompare(`${b.skuId}${b.locationCode}`),
    );

  const receipts: CompanyInboundReceipt[] = receiptSnap.docs
    .map((doc) => {
      const skuId = String(doc.get('skuId') ?? '');
      return {
        receiptNo: String(doc.get('receiptNo') ?? doc.id),
        skuId,
        name: skuById.get(skuId)?.name ?? skuId,
        qty: Number(doc.get('qty') ?? 0),
        putAwayQty: Number(doc.get('putAwayQty') ?? 0),
        status: String(doc.get('status') ?? 'RECEIVED') as 'RECEIVED' | 'PUT_AWAY',
        locationCode: String(doc.get('locationCode') ?? 'RECEIVING'),
        supplierName: (doc.get('supplierName') as string | null) ?? undefined,
        receivedAt: toIso(doc.get('receivedAt')),
      };
    })
    .sort((a, b) => (b.receivedAt ?? '').localeCompare(a.receivedAt ?? ''));

  const counts: CompanyCycleCount[] = countSnap.docs
    .map((doc) => {
      const skuId = String(doc.get('skuId') ?? '');
      return {
        countId: String(doc.get('countId') ?? doc.id),
        skuId,
        name: skuById.get(skuId)?.name ?? skuId,
        locationCode: (doc.get('locationCode') as string | null) ?? null,
        systemQty: Number(doc.get('systemQty') ?? 0),
        countedQty: Number(doc.get('countedQty') ?? 0),
        difference: Number(doc.get('difference') ?? 0),
        status: String(doc.get('status') ?? 'PENDING') as CycleCountStatus,
        countedAt: toIso(doc.get('countedAt')),
        approvedAt: toIso(doc.get('approvedAt')),
        note: (doc.get('note') as string | null) ?? null,
      };
    })
    .sort((a, b) => (b.countedAt ?? '').localeCompare(a.countedAt ?? ''));

  const movements: CompanyStockMovement[] = movementSnap.docs
    .map((doc) => {
      const skuId = String(doc.get('skuId') ?? '');
      return {
        id: doc.id,
        skuId,
        name: skuById.get(skuId)?.name ?? skuId,
        type: String(doc.get('type') ?? 'ADJUSTMENT') as InventoryMovementType,
        qty: Number(doc.get('qty') ?? 0),
        reason: (doc.get('reason') as string | null) ?? null,
        refType: String(doc.get('refType') ?? ''),
        refId: String(doc.get('refId') ?? ''),
        createdAt: toIso(doc.get('createdAt')),
      };
    })
    .sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? ''));

  const catalog: CompanyCatalogItem[] = skuSnap.docs
    .filter((doc) => doc.get('active') === true)
    .map((doc) => ({
      skuId: doc.id,
      name: String(doc.get('name') ?? doc.id),
      barcode: (doc.get('barcode') as string | null) ?? undefined,
      uom: String(doc.get('uom') ?? 'EA'),
      available: availableBySku.get(doc.id) ?? 0,
    }))
    .sort((a, b) => a.skuId.localeCompare(b.skuId));

  const warehouseLocations = warehouseLocationSnap.docs
    .map((doc) => ({
      locationCode: doc.id,
      zone: String(doc.get('zone') ?? ''),
    }))
    .sort((a, b) => a.locationCode.localeCompare(b.locationCode));

  const data: CompanyInventoryActivity = {
    items,
    locations,
    receipts,
    counts,
    movements,
    catalog,
    warehouseLocations,
  };
  return { data };
});
