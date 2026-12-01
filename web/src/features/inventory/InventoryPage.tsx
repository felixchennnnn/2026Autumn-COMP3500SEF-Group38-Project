import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  collection,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  where,
} from 'firebase/firestore';
import {
  Alert,
  Button,
  Card,
  Form,
  Input,
  InputNumber,
  Modal,
  Select,
  Space,
  Statistic,
  Table,
  Tabs,
  Tag,
  Typography,
  message,
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import type {
  CycleCountStatus,
  LocationDoc,
  ReservationDoc,
  SkuDoc,
} from '@wms/shared';
import { db } from '../../lib/firebase';
import { callFunction } from '../../lib/functions';
import { useAuth } from '../auth/AuthProvider';
import { useI18n } from '../../i18n/LanguageProvider';
import { formatDateTime } from '../../lib/format';

interface InventoryRow {
  skuId: string;
  onHand: number;
  reserved: number;
  available: number;
}

interface LocationRow {
  id: string;
  skuId: string;
  locationCode: string;
  qty: number;
}

interface ReceiptRow {
  id: string;
  receiptNo: string;
  skuId: string;
  qty: number;
  putAwayQty: number;
  locationCode: string;
  status: string;
  supplierName?: string;
  receivedAt: unknown;
}

interface CountRow {
  id: string;
  countId: string;
  skuId: string;
  locationCode?: string;
  systemQty: number;
  countedQty: number;
  difference: number;
  status: CycleCountStatus;
  version: number;
  note?: string;
  countedAt?: unknown;
}

interface MovementRow {
  id: string;
  skuId: string;
  type: string;
  qty: number;
  reason?: string;
  refType: string;
  refId: string;
  createdAt: unknown;
}

interface ReservationRow {
  orderNo: string;
  status: 'ACTIVE' | 'CONSUMED' | 'RELEASED';
  items: { skuId: string; qty: number }[];
  reason?: string;
  updatedAt?: unknown;
}

interface ReservableOrderRow {
  orderNo: string;
  customerName: string;
  status: string;
}

interface ReconcileRow {
  type: string;
  skuId: string;
  stored?: number;
  expected?: number;
  delta?: number;
  locationQty?: number;
  onHand?: number;
}

interface ReconcileResult {
  checked: number;
  apply: boolean;
  fixed: number;
  discrepancies: ReconcileRow[];
}

interface CompanyRow {
  companyId: string;
  name: string;
  active: boolean;
}

interface InboundValues {
  receiptNo: string;
  companyId?: string;
  skuId: string;
  qty: number;
  supplierName?: string;
  locationCode?: string;
  note?: string;
}

interface PutAwayValues {
  receiptNo: string;
  qty: number;
  toLocationCode: string;
}

interface PutAwayPayload extends PutAwayValues {
  skuId: string;
}

interface CountValues {
  countId: string;
  companyId?: string;
  skuId: string;
  locationCode?: string;
  countedQty: number;
  note?: string;
}

interface AdjustValues {
  adjustmentId: string;
  companyId?: string;
  skuId: string;
  qtyDelta: number;
  reason: string;
  locationCode?: string;
  note?: string;
}

const ADJUSTMENT_REASONS = [
  'DAMAGED',
  'LOST',
  'FOUND',
  'SYSTEM_CORRECTION',
  'SUPPLIER_ERROR',
  'OTHER',
] as const;

function stamp(): string {
  const date = new Date();
  const day = date.toISOString().slice(0, 10).replace(/-/g, '');
  const suffix = String(date.getTime()).slice(-5);
  return `${day}-${suffix}`;
}

function asNumber(value: unknown, fallback = 0): number {
  return typeof value === 'number' ? value : fallback;
}

async function fetchCompanies(): Promise<CompanyRow[]> {
  const snap = await getDocs(collection(db, 'companies'));
  return snap.docs
    .map((item) => ({
      companyId: String(item.get('companyId') ?? item.id),
      name: String(item.get('name') ?? item.id),
      active: item.get('active') === true,
    }))
    .filter((item) => item.active)
    .sort((a, b) => a.name.localeCompare(b.name));
}

async function fetchInventory(companyId: string): Promise<InventoryRow[]> {
  const snap = await getDocs(
    query(collection(db, 'inventory'), where('companyId', '==', companyId)),
  );
  return snap.docs
    .map((item) => ({
      skuId: String(item.get('skuId') ?? item.id.split('__')[1] ?? item.id),
      onHand: asNumber(item.get('onHand')),
      reserved: asNumber(item.get('reserved')),
      available: asNumber(item.get('available')),
    }))
    .sort((a, b) => a.skuId.localeCompare(b.skuId));
}

async function fetchLocations(companyId: string): Promise<LocationRow[]> {
  const snap = await getDocs(
    query(
      collection(db, 'inventoryLocations'),
      where('companyId', '==', companyId),
      limit(200),
    ),
  );
  return snap.docs
    .map((item) => ({
      id: item.id,
      skuId: String(item.get('skuId') ?? ''),
      locationCode: String(item.get('locationCode') ?? ''),
      qty: asNumber(item.get('qty')),
    }))
    .sort((a, b) =>
      `${a.skuId}${a.locationCode}`.localeCompare(`${b.skuId}${b.locationCode}`),
    );
}

async function fetchReceipts(companyId: string): Promise<ReceiptRow[]> {
  const snap = await getDocs(
    query(
      collection(db, 'inboundReceipts'),
      where('companyId', '==', companyId),
      limit(50),
    ),
  );
  const rows = snap.docs.map((item) => ({
    id: item.id,
    receiptNo: String(item.get('receiptNo') ?? item.id),
    skuId: String(item.get('skuId') ?? ''),
    qty: asNumber(item.get('qty')),
    putAwayQty: asNumber(item.get('putAwayQty')),
    locationCode: String(item.get('locationCode') ?? ''),
    status: String(item.get('status') ?? ''),
    supplierName: (item.get('supplierName') as string | null) ?? undefined,
    receivedAt: item.get('receivedAt'),
  }));
  return rows.sort(
    (a, b) =>
      ((b.receivedAt as { toMillis?: () => number })?.toMillis?.() ?? 0) -
      ((a.receivedAt as { toMillis?: () => number })?.toMillis?.() ?? 0),
  );
}

async function fetchCounts(companyId: string): Promise<CountRow[]> {
  const snap = await getDocs(
    query(collection(db, 'cycleCounts'), where('companyId', '==', companyId), limit(50)),
  );
  const rows = snap.docs.map((item) => ({
    id: item.id,
    countId: String(item.get('countId') ?? item.id),
    skuId: String(item.get('skuId') ?? ''),
    locationCode: (item.get('locationCode') as string | null) ?? undefined,
    systemQty: asNumber(item.get('systemQty')),
    countedQty: asNumber(item.get('countedQty')),
    difference: asNumber(item.get('difference')),
    status: item.get('status') as CycleCountStatus,
    version: asNumber(item.get('version'), 1),
    note: (item.get('note') as string | null) ?? undefined,
    countedAt: item.get('countedAt'),
  }));
  return rows.sort(
    (a, b) =>
      ((b.countedAt as { toMillis?: () => number })?.toMillis?.() ?? 0) -
      ((a.countedAt as { toMillis?: () => number })?.toMillis?.() ?? 0),
  );
}

async function fetchMovements(companyId: string): Promise<MovementRow[]> {
  const snap = await getDocs(
    query(
      collection(db, 'stockMovements'),
      where('companyId', '==', companyId),
      limit(60),
    ),
  );
  const rows = snap.docs.map((item) => ({
    id: item.id,
    skuId: String(item.get('skuId') ?? ''),
    type: String(item.get('type') ?? ''),
    qty: asNumber(item.get('qty')),
    reason: (item.get('reason') as string | null) ?? undefined,
    refType: String(item.get('refType') ?? ''),
    refId: String(item.get('refId') ?? ''),
    createdAt: item.get('createdAt'),
  }));
  return rows.sort(
    (a, b) =>
      ((b.createdAt as { toMillis?: () => number })?.toMillis?.() ?? 0) -
      ((a.createdAt as { toMillis?: () => number })?.toMillis?.() ?? 0),
  );
}

async function fetchSkuMaster(): Promise<SkuDoc[]> {
  const snap = await getDocs(query(collection(db, 'skus'), orderBy('skuId')));
  return snap.docs.map((doc) => ({
    skuId: doc.id,
    name: String(doc.get('name') ?? ''),
    barcode: (doc.get('barcode') as string | null) ?? undefined,
    uom: String(doc.get('uom') ?? 'EA'),
    active: Boolean(doc.get('active')),
    version: Number(doc.get('version') ?? 1),
  }));
}

async function fetchLocationMaster(): Promise<LocationDoc[]> {
  const snap = await getDocs(query(collection(db, 'locations'), orderBy('locationCode')));
  return snap.docs.map((doc) => ({
    locationCode: doc.id,
    zone: String(doc.get('zone') ?? ''),
    aisle: (doc.get('aisle') as string | null) ?? undefined,
    capacity: (doc.get('capacity') as number | null) ?? undefined,
    active: Boolean(doc.get('active')),
    version: Number(doc.get('version') ?? 1),
  }));
}

async function fetchReservations(companyId: string): Promise<ReservationRow[]> {
  const snap = await getDocs(
    query(
      collection(db, 'reservations'),
      where('companyId', '==', companyId),
      limit(100),
    ),
  );
  return snap.docs
    .map((doc) => ({
      orderNo: String(doc.get('orderNo') ?? doc.id),
      status: (doc.get('status') as ReservationRow['status']) ?? 'ACTIVE',
      items: Array.isArray(doc.get('items'))
        ? (doc.get('items') as { skuId: string; qty: number }[])
        : [],
      reason: (doc.get('reason') as string | null) ?? undefined,
      updatedAt: doc.get('updatedAt'),
    }))
    .sort((a, b) => a.orderNo.localeCompare(b.orderNo));
}

async function fetchReservableOrders(companyId: string): Promise<ReservableOrderRow[]> {
  const snap = await getDocs(
    query(collection(db, 'orders'), where('companyId', '==', companyId), limit(100)),
  );
  return snap.docs
    .filter((doc) =>
      ['CREATED', 'ALLOCATED', 'PICKING'].includes(String(doc.get('status'))),
    )
    .map((doc) => ({
      orderNo: doc.id,
      customerName: String(doc.get('customerName') ?? ''),
      status: String(doc.get('status') ?? ''),
    }));
}

const zh = {
  title: '庫存作業',
  subtitle: '入庫收貨、上架、盤點與庫存調整（E 模組）。',
  company: '貨主公司',
  chooseCompany: '選擇貨主公司',
  companyHint: '以下庫存、入庫、上架、盤點與調整都會套用到所選公司。',
  noCompany: '沒有可用的貨主公司，請先建立 companies 主檔。',
  tabOverview: '庫存總覽',
  tabInbound: '入庫收貨',
  tabPutAway: '上架',
  tabCycle: '盤點',
  tabAdjust: '庫存調整',
  tabMovements: '異動紀錄',
  tabReservations: '保留作業',
  tabReconcile: '庫存對帳',
  reservationTitle: '庫存保留',
  reservationOrder: '訂單',
  reservationStatus: '狀態',
  reservationItems: '保留品項',
  reservationReason: '原因',
  reserve: '建立保留',
  release: '釋放保留',
  reserveOk: '已建立保留',
  releaseOk: '已釋放保留',
  reserveHint: '只列出 CREATED／ALLOCATED／PICKING 的訂單；重複建立會回傳既有保留。',
  chooseOrder: '選擇訂單',
  reconciliationTitle: '庫存對帳',
  reconciliationHint:
    '比對 inventory.reserved／available 與 ACTIVE reservations，以及庫位總量與 onHand。',
  runReconcile: '執行對帳',
  applyReconcile: '套用修正',
  reconcileChecked: '已檢查 SKU 數',
  reconcileClean: '沒有差異',
  reconcileDiffs: '差異',
  reconcileFixed: '已修正',
  discrepancy: '差異類型',
  stored: '目前值',
  expected: '預期值',
  skuName: '名稱',
  onHand: '現有庫存',
  reserved: '已保留',
  available: '可用庫存',
  sku: 'SKU',
  qty: '數量',
  location: '庫位',
  skuId: 'SKU',
  supplier: '供應商',
  note: '備註',
  receiptNo: '收貨單號',
  countId: '盤點單號',
  systemQty: '系統數量',
  countedQty: '實盤數量',
  difference: '差異',
  status: '狀態',
  receivedAt: '收貨時間',
  remaining: '未上架',
  action: '操作',
  submit: '送出',
  cancel: '取消',
  approve: '核准',
  reject: '駁回',
  rejectTitle: '駁回盤點',
  rejectReason: '駁回原因',
  adjustReason: '調整原因',
  qtyDelta: '調整數量（可為負）',
  adjustmentId: '調整單號',
  ref: '來源',
  time: '時間',
  empty: '沒有資料',
  inboundOk: '入庫完成',
  putAwayOk: '上架完成',
  countOk: '盤點已送出',
  approveOk: '盤點已核准',
  rejectOk: '盤點已駁回',
  adjustOk: '庫存已調整',
  error: '操作失敗',
  auto: '系統自動產生',
  allSku: '全部 SKU',
  locationsTitle: '庫位明細',
  inventoryTitle: '庫存',
  receiptsTitle: '最近收貨',
  countsTitle: '盤點單',
  movementsTitle: '庫存異動',
  chooseReceipt: '選擇收貨單',
  stockValue: 'SKU 數',
  totalOnHand: '總現有量',
  pendingCounts: '待核准盤點',
  type: '類型',
};

const en: typeof zh = {
  title: 'Inventory Operations',
  subtitle: 'Receiving, put-away, cycle counts and stock adjustments (E module).',
  company: 'Owner Company',
  chooseCompany: 'Select owner company',
  companyHint: 'Inventory, receiving, put-away, cycle counts and adjustments below apply to the selected company.',
  noCompany: 'No active owner company found. Create a companies record first.',
  tabOverview: 'Overview',
  tabInbound: 'Inbound',
  tabPutAway: 'Put-away',
  tabCycle: 'Cycle Count',
  tabAdjust: 'Adjustment',
  tabMovements: 'Movements',
  tabReservations: 'Reservations',
  tabReconcile: 'Reconciliation',
  reservationTitle: 'Stock reservations',
  reservationOrder: 'Order',
  reservationStatus: 'Status',
  reservationItems: 'Reserved items',
  reservationReason: 'Reason',
  reserve: 'Reserve',
  release: 'Release',
  reserveOk: 'Reservation created',
  releaseOk: 'Reservation released',
  reserveHint: 'Shows CREATED / ALLOCATED / PICKING orders; repeating a reserve returns the existing one.',
  chooseOrder: 'Select an order',
  reconciliationTitle: 'Inventory reconciliation',
  reconciliationHint:
    'Compares inventory.reserved / available with ACTIVE reservations, and bin totals with onHand.',
  runReconcile: 'Run reconciliation',
  applyReconcile: 'Apply fixes',
  reconcileChecked: 'SKUs checked',
  reconcileClean: 'No discrepancies',
  reconcileDiffs: 'Discrepancies',
  reconcileFixed: 'Fixed',
  discrepancy: 'Type',
  stored: 'Stored',
  expected: 'Expected',
  skuName: 'Name',
  onHand: 'On hand',
  reserved: 'Reserved',
  available: 'Available',
  sku: 'SKU',
  qty: 'Qty',
  location: 'Location',
  skuId: 'SKU',
  supplier: 'Supplier',
  note: 'Note',
  receiptNo: 'Receipt No.',
  countId: 'Count ID',
  systemQty: 'System Qty',
  countedQty: 'Counted Qty',
  difference: 'Difference',
  status: 'Status',
  receivedAt: 'Received At',
  remaining: 'Remaining',
  action: 'Actions',
  submit: 'Submit',
  cancel: 'Cancel',
  approve: 'Approve',
  reject: 'Reject',
  rejectTitle: 'Reject cycle count',
  rejectReason: 'Rejection reason',
  adjustReason: 'Reason',
  qtyDelta: 'Qty delta (may be negative)',
  adjustmentId: 'Adjustment ID',
  ref: 'Reference',
  time: 'Time',
  empty: 'No data',
  inboundOk: 'Inbound received',
  putAwayOk: 'Put-away completed',
  countOk: 'Cycle count submitted',
  approveOk: 'Cycle count approved',
  rejectOk: 'Cycle count rejected',
  adjustOk: 'Stock adjusted',
  error: 'Operation failed',
  auto: 'auto-generated',
  allSku: 'All SKUs',
  locationsTitle: 'Bin balances',
  inventoryTitle: 'Inventory',
  receiptsTitle: 'Recent receipts',
  countsTitle: 'Cycle counts',
  movementsTitle: 'Stock movements',
  chooseReceipt: 'Select a receipt',
  stockValue: 'SKUs',
  totalOnHand: 'Total on hand',
  pendingCounts: 'Pending counts',
  type: 'Type',
};

export function InventoryPage() {
  const { role } = useAuth();
  const { language } = useI18n();
  const labels = language === 'zh' ? zh : en;
  const queryClient = useQueryClient();
  const isManager = role === 'WAREHOUSE_MANAGER';

  const [error, setError] = useState<string | null>(null);
  const [companyId, setCompanyId] = useState<string>();
  const [inboundForm] = Form.useForm<InboundValues>();
  const [putAwayForm] = Form.useForm<PutAwayValues>();
  const [countForm] = Form.useForm<CountValues>();
  const [adjustForm] = Form.useForm<AdjustValues>();
  const [rejectTarget, setRejectTarget] = useState<CountRow | null>(null);
  const [rejectForm] = Form.useForm<{ note: string }>();
  const [reserveOrderNo, setReserveOrderNo] = useState<string>();
  const [reconcileResult, setReconcileResult] = useState<ReconcileResult | null>(null);

  const companies = useQuery({ queryKey: ['companies'], queryFn: fetchCompanies });
  const activeCompanyId = companyId ?? companies.data?.[0]?.companyId ?? '';
  const selectedCompany = companies.data?.find(
    (company) => company.companyId === activeCompanyId,
  );

  const inventory = useQuery({
    queryKey: ['inventory', activeCompanyId],
    queryFn: () => fetchInventory(activeCompanyId),
    enabled: Boolean(activeCompanyId),
  });
  const locations = useQuery({
    queryKey: ['inventoryLocations', activeCompanyId],
    queryFn: () => fetchLocations(activeCompanyId),
    enabled: Boolean(activeCompanyId),
  });
  const receipts = useQuery({
    queryKey: ['inboundReceipts', activeCompanyId],
    queryFn: () => fetchReceipts(activeCompanyId),
    enabled: Boolean(activeCompanyId),
  });
  const counts = useQuery({
    queryKey: ['cycleCounts', activeCompanyId],
    queryFn: () => fetchCounts(activeCompanyId),
    enabled: Boolean(activeCompanyId),
  });
  const movements = useQuery({
    queryKey: ['stockMovements', activeCompanyId],
    queryFn: () => fetchMovements(activeCompanyId),
    enabled: Boolean(activeCompanyId),
  });
  const skuMaster = useQuery({ queryKey: ['skus'], queryFn: fetchSkuMaster });
  const locationMaster = useQuery({ queryKey: ['locations'], queryFn: fetchLocationMaster });
  const reservations = useQuery({
    queryKey: ['reservations', activeCompanyId],
    queryFn: () => fetchReservations(activeCompanyId),
    enabled: Boolean(activeCompanyId),
  });
  const reservableOrders = useQuery({
    queryKey: ['reservableOrders', activeCompanyId],
    queryFn: () => fetchReservableOrders(activeCompanyId),
    enabled: isManager && Boolean(activeCompanyId),
  });

  const skuById = useMemo(
    () => new Map((skuMaster.data ?? []).map((sku) => [sku.skuId, sku])),
    [skuMaster.data],
  );

  const skuOptions = useMemo(() => {
    const active = (skuMaster.data ?? []).filter((sku) => sku.active);
    if (active.length > 0) {
      return active.map((sku) => ({
        value: sku.skuId,
        label: `${sku.skuId} · ${sku.name}`,
      }));
    }
    return (inventory.data ?? []).map((row) => ({ value: row.skuId, label: row.skuId }));
  }, [inventory.data, skuMaster.data]);

  const companySkuOptions = useMemo(
    () =>
      (inventory.data ?? []).map((row) => ({
        value: row.skuId,
        label: `${row.skuId} · ${skuById.get(row.skuId)?.name ?? ''}`,
      })),
    [inventory.data, skuById],
  );

  const putAwayLocationOptions = useMemo(
    () =>
      (locationMaster.data ?? [])
        .filter((location) => location.active && location.locationCode !== 'RECEIVING')
        .map((location) => ({
          value: location.locationCode,
          label: `${location.locationCode} · ${location.zone}`,
        })),
    [locationMaster.data],
  );

  const inboundLocationOptions = useMemo(
    () =>
      (locationMaster.data ?? [])
        .filter((location) => location.active)
        .map((location) => ({
          value: location.locationCode,
          label: `${location.locationCode} · ${location.zone}`,
        })),
    [locationMaster.data],
  );

  const countSku = Form.useWatch('skuId', countForm);
  const adjustSku = Form.useWatch('skuId', adjustForm);

  const countLocationOptions = useMemo(
    () =>
      (locations.data ?? [])
        .filter((row) => !countSku || row.skuId === countSku)
        .map((row) => ({
          value: row.locationCode,
          label: `${row.locationCode} · ${row.skuId}`,
        })),
    [countSku, locations.data],
  );

  const adjustLocationOptions = useMemo(
    () =>
      (locations.data ?? [])
        .filter((row) => !adjustSku || row.skuId === adjustSku)
        .map((row) => ({
          value: row.locationCode,
          label: `${row.locationCode} · ${row.skuId}`,
        })),
    [adjustSku, locations.data],
  );

  function invalidateInventory() {
    for (const key of [
      'inventory',
      'inventoryLocations',
      'inboundReceipts',
      'reservations',
      'reservableOrders',
      'cycleCounts',
      'stockMovements',
    ]) {
      void queryClient.invalidateQueries({ queryKey: [key] });
    }
  }

  const onError = (cause: unknown) =>
    setError(cause instanceof Error ? cause.message : labels.error);

  const receive = useMutation({
    mutationFn: (values: InboundValues) => {
      if (!activeCompanyId) throw new Error(labels.noCompany);
      return callFunction<
        InboundValues & { companyId: string },
        { receiptNo: string; onHand: number }
      >('receiveInbound', { ...values, companyId: activeCompanyId });
    },
    onSuccess: () => {
      setError(null);
      inboundForm.resetFields();
      inboundForm.setFieldValue('receiptNo', `INB-${stamp()}`);
      inboundForm.setFieldValue('locationCode', 'RECEIVING');
      message.success(labels.inboundOk);
      invalidateInventory();
    },
    onError,
  });

  const putAway = useMutation({
    mutationFn: (values: PutAwayValues) =>
      callFunction<PutAwayPayload, { receiptNo: string; remaining: number }>('putAway', {
        ...values,
        skuId: receipts.data?.find((row) => row.receiptNo === values.receiptNo)?.skuId ?? '',
      }),
    onSuccess: () => {
      setError(null);
      putAwayForm.resetFields();
      message.success(labels.putAwayOk);
      invalidateInventory();
    },
    onError,
  });

  const submitCount = useMutation({
    mutationFn: (values: CountValues) => {
      if (!activeCompanyId) throw new Error(labels.noCompany);
      return callFunction<
        CountValues & { companyId: string },
        { countId: string; difference: number }
      >('submitCycleCount', { ...values, companyId: activeCompanyId });
    },
    onSuccess: () => {
      setError(null);
      countForm.resetFields();
      countForm.setFieldValue('countId', `CC-${stamp()}`);
      message.success(labels.countOk);
      invalidateInventory();
    },
    onError,
  });

  const decideCount = useMutation({
    mutationFn: (input: {
      countId: string;
      version: number;
      approve: boolean;
      note?: string;
    }) => callFunction<typeof input, { countId: string; status: string }>('approveCycleCount', input),
    onSuccess: (_data, variables) => {
      setError(null);
      setRejectTarget(null);
      rejectForm.resetFields();
      message.success(variables.approve ? labels.approveOk : labels.rejectOk);
      invalidateInventory();
    },
    onError,
  });

  const adjust = useMutation({
    mutationFn: (values: AdjustValues) => {
      if (!activeCompanyId) throw new Error(labels.noCompany);
      return callFunction<
        AdjustValues & { companyId: string },
        { adjustmentId: string; onHand: number }
      >('adjustStock', { ...values, companyId: activeCompanyId });
    },
    onSuccess: () => {
      setError(null);
      adjustForm.resetFields();
      adjustForm.setFieldValue('adjustmentId', `ADJ-${stamp()}`);
      message.success(labels.adjustOk);
      invalidateInventory();
    },
    onError,
  });

  const reserve = useMutation({
    mutationFn: (orderNo: string) =>
      callFunction<{ orderNo: string }, { orderNo: string; status: string }>('reserveOrder', {
        orderNo,
      }),
    onSuccess: () => {
      setError(null);
      setReserveOrderNo(undefined);
      message.success(labels.reserveOk);
      invalidateInventory();
    },
    onError,
  });

  const release = useMutation({
    mutationFn: (orderNo: string) =>
      callFunction<{ orderNo: string }, { orderNo: string; status: string }>(
        'releaseReservation',
        { orderNo },
      ),
    onSuccess: () => {
      setError(null);
      message.success(labels.releaseOk);
      invalidateInventory();
    },
    onError,
  });

  const reconcile = useMutation({
    mutationFn: (apply: boolean) => {
      if (!activeCompanyId) throw new Error(labels.noCompany);
      return callFunction<{ companyId: string; apply: boolean }, ReconcileResult>(
        'reconcileInventory',
        { companyId: activeCompanyId, apply },
      );
    },
    onSuccess: (data) => {
      setError(null);
      setReconcileResult(data);
      message.success(
        data.discrepancies.length === 0
          ? labels.reconcileClean
          : `${labels.reconcileDiffs}: ${data.discrepancies.length}`,
      );
      invalidateInventory();
    },
    onError,
  });

  const inventoryColumns: ColumnsType<InventoryRow> = [
    {
      title: labels.sku,
      key: 'skuId',
      render: (_, row) => (
        <Space direction="vertical" size={0}>
          <Typography.Text strong>{row.skuId}</Typography.Text>
          <Typography.Text type="secondary">
            {skuById.get(row.skuId)?.name ?? '—'}
          </Typography.Text>
        </Space>
      ),
    },
    { title: labels.onHand, dataIndex: 'onHand', key: 'onHand' },
    { title: labels.reserved, dataIndex: 'reserved', key: 'reserved' },
    {
      title: labels.available,
      dataIndex: 'available',
      key: 'available',
      render: (value: number) => <Tag color={value > 0 ? 'green' : 'red'}>{value}</Tag>,
    },
  ];

  const locationColumns: ColumnsType<LocationRow> = [
    { title: labels.sku, dataIndex: 'skuId', key: 'skuId' },
    { title: labels.location, dataIndex: 'locationCode', key: 'locationCode' },
    { title: labels.qty, dataIndex: 'qty', key: 'qty' },
  ];

  const receiptColumns: ColumnsType<ReceiptRow> = [
    { title: labels.receiptNo, dataIndex: 'receiptNo', key: 'receiptNo' },
    { title: labels.sku, dataIndex: 'skuId', key: 'skuId' },
    { title: labels.qty, dataIndex: 'qty', key: 'qty' },
    {
      title: labels.remaining,
      key: 'remaining',
      render: (_, row) => row.qty - row.putAwayQty,
    },
    { title: labels.location, dataIndex: 'locationCode', key: 'locationCode' },
    {
      title: labels.status,
      dataIndex: 'status',
      key: 'status',
      render: (value: string) => <Tag>{value}</Tag>,
    },
    {
      title: labels.receivedAt,
      dataIndex: 'receivedAt',
      key: 'receivedAt',
      render: (value: unknown) => formatDateTime(value, language),
    },
  ];

  const countColumns: ColumnsType<CountRow> = [
    { title: labels.countId, dataIndex: 'countId', key: 'countId' },
    { title: labels.sku, dataIndex: 'skuId', key: 'skuId' },
    {
      title: labels.location,
      dataIndex: 'locationCode',
      key: 'locationCode',
      render: (value?: string) => value ?? labels.allSku,
    },
    { title: labels.systemQty, dataIndex: 'systemQty', key: 'systemQty' },
    { title: labels.countedQty, dataIndex: 'countedQty', key: 'countedQty' },
    {
      title: labels.difference,
      dataIndex: 'difference',
      key: 'difference',
      render: (value: number) => (
        <Tag color={value === 0 ? 'default' : value > 0 ? 'green' : 'red'}>
          {value > 0 ? `+${value}` : value}
        </Tag>
      ),
    },
    {
      title: labels.status,
      dataIndex: 'status',
      key: 'status',
      render: (value: CycleCountStatus) => (
        <Tag color={value === 'APPROVED' ? 'green' : value === 'REJECTED' ? 'red' : 'orange'}>
          {value}
        </Tag>
      ),
    },
    ...(isManager
      ? [
          {
            title: labels.action,
            key: 'actions',
            render: (_: unknown, row: CountRow) =>
              row.status === 'PENDING' ? (
                <Space>
                  <Button
                    size="small"
                    type="primary"
                    loading={decideCount.isPending}
                    onClick={() =>
                      decideCount.mutate({
                        countId: row.countId,
                        version: row.version,
                        approve: true,
                      })
                    }
                  >
                    {labels.approve}
                  </Button>
                  <Button size="small" danger onClick={() => setRejectTarget(row)}>
                    {labels.reject}
                  </Button>
                </Space>
              ) : (
                <Typography.Text type="secondary">{row.note ?? labels.empty}</Typography.Text>
              ),
          },
        ]
      : []),
  ];

  const movementColumns: ColumnsType<MovementRow> = [
    {
      title: labels.time,
      dataIndex: 'createdAt',
      key: 'createdAt',
      render: (value: unknown) => formatDateTime(value, language),
    },
    { title: labels.type, dataIndex: 'type', key: 'type' },
    { title: labels.sku, dataIndex: 'skuId', key: 'skuId' },
    {
      title: labels.qty,
      dataIndex: 'qty',
      key: 'qty',
      render: (value: number) => (
        <Typography.Text type={value < 0 ? 'danger' : undefined}>
          {value > 0 ? `+${value}` : value}
        </Typography.Text>
      ),
    },
    {
      title: labels.adjustReason,
      dataIndex: 'reason',
      key: 'reason',
      render: (value?: string) => value ?? '—',
    },
    {
      title: labels.ref,
      key: 'ref',
      render: (_, row) => `${row.refType} / ${row.refId}`,
    },
  ];

  const pendingCounts = (counts.data ?? []).filter((row) => row.status === 'PENDING').length;
  const totalOnHand = (inventory.data ?? []).reduce((sum, row) => sum + row.onHand, 0);

  const overviewTab = (
    <Space direction="vertical" size="large" style={{ width: '100%' }}>
      <Space size="large" wrap>
        <Card>
          <Statistic title={labels.stockValue} value={inventory.data?.length ?? 0} />
        </Card>
        <Card>
          <Statistic title={labels.totalOnHand} value={totalOnHand} />
        </Card>
        <Card>
          <Statistic title={labels.pendingCounts} value={pendingCounts} />
        </Card>
      </Space>
      <Card title={labels.inventoryTitle}>
        <Table
          rowKey="skuId"
          size="small"
          loading={inventory.isLoading}
          columns={inventoryColumns}
          dataSource={inventory.data ?? []}
          pagination={false}
          locale={{ emptyText: labels.empty }}
        />
      </Card>
      <Card title={labels.locationsTitle}>
        <Table
          rowKey="id"
          size="small"
          loading={locations.isLoading}
          columns={locationColumns}
          dataSource={locations.data ?? []}
          pagination={false}
          locale={{ emptyText: labels.empty }}
        />
      </Card>
    </Space>
  );

  const inboundTab = (
    <Space direction="vertical" size="large" style={{ width: '100%' }}>
      <Card title={labels.tabInbound}>
        <Form
          form={inboundForm}
          layout="inline"
          initialValues={{ receiptNo: `INB-${stamp()}`, locationCode: 'RECEIVING' }}
          onFinish={(values) => receive.mutate(values)}
          style={{ gap: 12, flexWrap: 'wrap' }}
        >
          <Form.Item name="receiptNo" label={labels.receiptNo} rules={[{ required: true }]}>
            <Input style={{ width: 190 }} />
          </Form.Item>
          <Form.Item name="skuId" label={labels.sku} rules={[{ required: true }]}>
            <Select
              showSearch
              optionFilterProp="label"
              style={{ width: 220 }}
              options={skuOptions}
            />
          </Form.Item>
          <Form.Item name="qty" label={labels.qty} rules={[{ required: true }]}>
            <InputNumber min={1} precision={0} style={{ width: 100 }} />
          </Form.Item>
          <Form.Item name="supplierName" label={labels.supplier}>
            <Input style={{ width: 150 }} />
          </Form.Item>
          <Form.Item name="locationCode" label={labels.location}>
            <Select
              showSearch
              optionFilterProp="label"
              style={{ width: 200 }}
              options={inboundLocationOptions}
            />
          </Form.Item>
          <Button type="primary" htmlType="submit" loading={receive.isPending}>
            {labels.submit}
          </Button>
        </Form>
      </Card>
      <Card title={labels.receiptsTitle}>
        <Table
          rowKey="id"
          size="small"
          loading={receipts.isLoading}
          columns={receiptColumns}
          dataSource={receipts.data ?? []}
          pagination={false}
          locale={{ emptyText: labels.empty }}
        />
      </Card>
    </Space>
  );

  const putAwayTab = (
    <Space direction="vertical" size="large" style={{ width: '100%' }}>
      <Card title={labels.tabPutAway}>
        <Form
          form={putAwayForm}
          layout="inline"
          onFinish={(values) => putAway.mutate(values)}
          style={{ gap: 12, flexWrap: 'wrap' }}
        >
          <Form.Item name="receiptNo" label={labels.receiptNo} rules={[{ required: true }]}>
            <Select
              showSearch
              style={{ width: 210 }}
              placeholder={labels.chooseReceipt}
              options={(receipts.data ?? [])
                .filter((row) => row.qty - row.putAwayQty > 0)
                .map((row) => ({
                  value: row.receiptNo,
                  label: `${row.receiptNo} · ${row.skuId} · ${row.qty - row.putAwayQty}`,
                }))}
            />
          </Form.Item>
          <Form.Item name="qty" label={labels.qty} rules={[{ required: true }]}>
            <InputNumber min={1} precision={0} style={{ width: 100 }} />
          </Form.Item>
          <Form.Item
            name="toLocationCode"
            label={labels.location}
            rules={[{ required: true }]}
          >
            <Select
              showSearch
              optionFilterProp="label"
              style={{ width: 200 }}
              options={putAwayLocationOptions}
            />
          </Form.Item>
          <Button type="primary" htmlType="submit" loading={putAway.isPending}>
            {labels.submit}
          </Button>
        </Form>
      </Card>
      <Card title={labels.receiptsTitle}>
        <Table
          rowKey="id"
          size="small"
          loading={receipts.isLoading}
          columns={receiptColumns}
          dataSource={receipts.data ?? []}
          pagination={false}
          locale={{ emptyText: labels.empty }}
        />
      </Card>
    </Space>
  );

  const cycleTab = (
    <Space direction="vertical" size="large" style={{ width: '100%' }}>
      <Card title={labels.tabCycle}>
        <Form
          form={countForm}
          layout="inline"
          initialValues={{ countId: `CC-${stamp()}` }}
          onFinish={(values) => submitCount.mutate(values)}
          style={{ gap: 12, flexWrap: 'wrap' }}
        >
          <Form.Item name="countId" label={labels.countId} rules={[{ required: true }]}>
            <Input style={{ width: 180 }} />
          </Form.Item>
          <Form.Item name="skuId" label={labels.sku} rules={[{ required: true }]}>
            <Select
              showSearch
              optionFilterProp="label"
              style={{ width: 220 }}
              options={companySkuOptions}
            />
          </Form.Item>
          <Form.Item name="locationCode" label={labels.location}>
            <Select
              allowClear
              showSearch
              optionFilterProp="label"
              style={{ width: 200 }}
              options={countLocationOptions}
            />
          </Form.Item>
          <Form.Item
            name="countedQty"
            label={labels.countedQty}
            rules={[{ required: true }]}
          >
            <InputNumber min={0} precision={0} style={{ width: 110 }} />
          </Form.Item>
          <Button type="primary" htmlType="submit" loading={submitCount.isPending}>
            {labels.submit}
          </Button>
        </Form>
      </Card>
      <Card title={labels.countsTitle}>
        <Table
          rowKey="id"
          size="small"
          loading={counts.isLoading}
          columns={countColumns}
          dataSource={counts.data ?? []}
          pagination={false}
          locale={{ emptyText: labels.empty }}
        />
      </Card>
    </Space>
  );

  const adjustTab = isManager ? (
    <Space direction="vertical" size="large" style={{ width: '100%' }}>
      <Card title={labels.tabAdjust}>
        <Form
          form={adjustForm}
          layout="inline"
          initialValues={{ adjustmentId: `ADJ-${stamp()}` }}
          onFinish={(values) => adjust.mutate(values)}
          style={{ gap: 12, flexWrap: 'wrap' }}
        >
          <Form.Item name="adjustmentId" label={labels.adjustmentId} rules={[{ required: true }]}>
            <Input style={{ width: 180 }} />
          </Form.Item>
          <Form.Item name="skuId" label={labels.sku} rules={[{ required: true }]}>
            <Select
              showSearch
              optionFilterProp="label"
              style={{ width: 220 }}
              options={companySkuOptions}
            />
          </Form.Item>
          <Form.Item name="qtyDelta" label={labels.qtyDelta} rules={[{ required: true }]}>
            <InputNumber precision={0} style={{ width: 150 }} />
          </Form.Item>
          <Form.Item name="reason" label={labels.adjustReason} rules={[{ required: true }]}>
            <Select
              style={{ width: 180 }}
              options={ADJUSTMENT_REASONS.map((reason) => ({ value: reason, label: reason }))}
            />
          </Form.Item>
          <Form.Item name="locationCode" label={labels.location}>
            <Select
              allowClear
              showSearch
              optionFilterProp="label"
              style={{ width: 200 }}
              options={adjustLocationOptions}
            />
          </Form.Item>
          <Button type="primary" htmlType="submit" loading={adjust.isPending}>
            {labels.submit}
          </Button>
        </Form>
      </Card>
      <Card title={labels.movementsTitle}>
        <Table
          rowKey="id"
          size="small"
          loading={movements.isLoading}
          columns={movementColumns}
          dataSource={movements.data ?? []}
          pagination={false}
          locale={{ emptyText: labels.empty }}
        />
      </Card>
    </Space>
  ) : null;

  const movementsTab = (
    <Card title={labels.movementsTitle}>
      <Table
        rowKey="id"
        size="small"
        loading={movements.isLoading}
        columns={movementColumns}
        dataSource={movements.data ?? []}
        pagination={false}
        locale={{ emptyText: labels.empty }}
      />
    </Card>
  );

  const reservationColumns: ColumnsType<ReservationRow> = [
    { title: labels.reservationOrder, dataIndex: 'orderNo', width: 170 },
    {
      title: labels.reservationStatus,
      dataIndex: 'status',
      width: 120,
      render: (status: ReservationRow['status']) => (
        <Tag color={status === 'ACTIVE' ? 'blue' : status === 'CONSUMED' ? 'green' : 'default'}>
          {status}
        </Tag>
      ),
    },
    {
      title: labels.reservationItems,
      dataIndex: 'items',
      render: (items: ReservationRow['items']) =>
        items.length > 0 ? items.map((item) => `${item.skuId} × ${item.qty}`).join(', ') : '—',
    },
    {
      title: labels.reservationReason,
      dataIndex: 'reason',
      width: 180,
      render: (reason?: string) => reason ?? '—',
    },
    {
      title: labels.time,
      dataIndex: 'updatedAt',
      width: 180,
      render: (value: unknown) => formatDateTime(value, language),
    },
    {
      title: labels.action,
      key: 'actions',
      width: 130,
      render: (_, row) =>
        isManager && row.status === 'ACTIVE' ? (
          <Button
            size="small"
            danger
            loading={release.isPending && release.variables === row.orderNo}
            onClick={() => {
              Modal.confirm({
                title: `${labels.release} · ${row.orderNo}`,
                okText: labels.release,
                cancelText: labels.cancel,
                onOk: () => release.mutateAsync(row.orderNo),
              });
            }}
          >
            {labels.release}
          </Button>
        ) : (
          <Typography.Text type="secondary">—</Typography.Text>
        ),
    },
  ];

  const reservationTab = (
    <Space direction="vertical" size="large" style={{ width: '100%' }}>
      {isManager && (
        <Card title={labels.reservationTitle}>
          <Space wrap>
            <Select
              showSearch
              optionFilterProp="label"
              style={{ width: 360 }}
              placeholder={labels.chooseOrder}
              value={reserveOrderNo}
              onChange={setReserveOrderNo}
              options={(reservableOrders.data ?? []).map((order) => ({
                value: order.orderNo,
                label: `${order.orderNo} · ${order.customerName} · ${order.status}`,
              }))}
            />
            <Button
              type="primary"
              disabled={!reserveOrderNo}
              loading={reserve.isPending}
              onClick={() => reserveOrderNo && reserve.mutate(reserveOrderNo)}
            >
              {labels.reserve}
            </Button>
          </Space>
          <Typography.Paragraph type="secondary" style={{ marginTop: 12, marginBottom: 0 }}>
            {labels.reserveHint}
          </Typography.Paragraph>
        </Card>
      )}
      <Card title={labels.tabReservations}>
        <Table
          rowKey="orderNo"
          size="small"
          loading={reservations.isLoading}
          columns={reservationColumns}
          dataSource={reservations.data ?? []}
          pagination={{ pageSize: 10 }}
          locale={{ emptyText: labels.empty }}
        />
      </Card>
    </Space>
  );

  const reconcileColumns: ColumnsType<ReconcileRow> = [
    { title: labels.discrepancy, dataIndex: 'type', width: 190 },
    { title: labels.sku, dataIndex: 'skuId', width: 120 },
    {
      title: labels.stored,
      dataIndex: 'stored',
      width: 100,
      render: (value?: number) => value ?? '—',
    },
    {
      title: labels.expected,
      dataIndex: 'expected',
      width: 100,
      render: (value?: number) => value ?? '—',
    },
    {
      title: labels.difference,
      dataIndex: 'delta',
      width: 100,
      render: (value?: number) => value ?? '—',
    },
    {
      title: labels.onHand,
      dataIndex: 'onHand',
      width: 100,
      render: (value?: number) => value ?? '—',
    },
    {
      title: labels.location,
      dataIndex: 'locationQty',
      width: 110,
      render: (value?: number) => value ?? '—',
    },
  ];

  const reconcileTab = (
    <Space direction="vertical" size="large" style={{ width: '100%' }}>
      <Card title={labels.reconciliationTitle}>
        <Space wrap>
          <Button
            type="primary"
            loading={reconcile.isPending}
            onClick={() => reconcile.mutate(false)}
          >
            {labels.runReconcile}
          </Button>
          <Button
            disabled={!reconcileResult || reconcileResult.discrepancies.length === 0}
            loading={reconcile.isPending}
            onClick={() => {
              Modal.confirm({
                title: labels.applyReconcile,
                okText: labels.applyReconcile,
                cancelText: labels.cancel,
                onOk: () => reconcile.mutateAsync(true),
              });
            }}
          >
            {labels.applyReconcile}
          </Button>
        </Space>
        <Typography.Paragraph type="secondary" style={{ marginTop: 12, marginBottom: 0 }}>
          {labels.reconciliationHint}
        </Typography.Paragraph>
        {reconcileResult && (
          <Space size="large" style={{ marginTop: 16 }}>
            <Statistic title={labels.reconcileChecked} value={reconcileResult.checked} />
            <Statistic
              title={labels.reconcileDiffs}
              value={reconcileResult.discrepancies.length}
            />
            <Statistic title={labels.reconcileFixed} value={reconcileResult.fixed} />
          </Space>
        )}
      </Card>
      <Card title={labels.reconcileDiffs}>
        <Table
          rowKey={(row) => `${row.type}-${row.skuId}-${row.stored ?? ''}-${row.expected ?? ''}`}
          size="small"
          columns={reconcileColumns}
          dataSource={reconcileResult?.discrepancies ?? []}
          pagination={{ pageSize: 10 }}
          locale={{
            emptyText: reconcileResult ? labels.reconcileClean : labels.empty,
          }}
        />
      </Card>
    </Space>
  );

  const tabItems = [
    { key: 'overview', label: labels.tabOverview, children: overviewTab },
    { key: 'inbound', label: labels.tabInbound, children: inboundTab },
    { key: 'putaway', label: labels.tabPutAway, children: putAwayTab },
    { key: 'cycle', label: labels.tabCycle, children: cycleTab },
    ...(adjustTab
      ? [{ key: 'adjust', label: labels.tabAdjust, children: adjustTab }]
      : []),
    { key: 'reservations', label: labels.tabReservations, children: reservationTab },
    ...(isManager
      ? [{ key: 'reconcile', label: labels.tabReconcile, children: reconcileTab }]
      : []),
    { key: 'movements', label: labels.tabMovements, children: movementsTab },
  ];

  return (
    <Space direction="vertical" size="large" style={{ width: '100%' }}>
      <div>
        <Space align="center" wrap>
          <Typography.Title level={3} style={{ marginBottom: 0 }}>
            {labels.title}
          </Typography.Title>
          <Select
            style={{ minWidth: 300 }}
            value={activeCompanyId || undefined}
            onChange={(value) => {
              setCompanyId(value);
              setReconcileResult(null);
            }}
            loading={companies.isLoading}
            placeholder={labels.chooseCompany}
            options={(companies.data ?? []).map((company) => ({
              value: company.companyId,
              label: `${company.name} (${company.companyId})`,
            }))}
          />
          {selectedCompany && <Tag color="geekblue">{selectedCompany.name}</Tag>}
        </Space>
        <Typography.Paragraph type="secondary" style={{ marginBottom: 0 }}>
          {labels.subtitle}
        </Typography.Paragraph>
        <Typography.Text type="secondary" style={{ fontSize: 12 }}>
          {labels.companyHint}
        </Typography.Text>
      </div>

      {!companies.isLoading && (companies.data ?? []).length === 0 && (
        <Alert type="warning" showIcon message={labels.noCompany} />
      )}

      {error && (
        <Alert type="error" showIcon closable message={error} onClose={() => setError(null)} />
      )}

      <Tabs items={tabItems} />

      <Modal
        title={`${labels.rejectTitle} · ${rejectTarget?.countId ?? ''}`}
        open={Boolean(rejectTarget)}
        onCancel={() => {
          setRejectTarget(null);
          rejectForm.resetFields();
        }}
        onOk={() => rejectForm.submit()}
        okText={labels.reject}
        cancelText={labels.cancel}
        confirmLoading={decideCount.isPending}
      >
        <Form
          form={rejectForm}
          layout="vertical"
          onFinish={(values) => {
            if (!rejectTarget) return;
            decideCount.mutate({
              countId: rejectTarget.countId,
              version: rejectTarget.version,
              approve: false,
              note: values.note,
            });
          }}
        >
          <Form.Item
            name="note"
            label={labels.rejectReason}
            rules={[{ required: true, message: labels.rejectReason }]}
          >
            <Input.TextArea rows={3} maxLength={500} showCount />
          </Form.Item>
        </Form>
      </Modal>
    </Space>
  );
}
