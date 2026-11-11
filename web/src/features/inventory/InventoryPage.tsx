import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  collection,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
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
import type { CycleCountStatus } from '@wms/shared';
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

interface InboundValues {
  receiptNo: string;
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
  skuId: string;
  locationCode?: string;
  countedQty: number;
  note?: string;
}

interface AdjustValues {
  adjustmentId: string;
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

async function fetchInventory(): Promise<InventoryRow[]> {
  const snap = await getDocs(query(collection(db, 'inventory'), orderBy('skuId')));
  return snap.docs
    .map((item) => ({
      skuId: item.id,
      onHand: asNumber(item.get('onHand')),
      reserved: asNumber(item.get('reserved')),
      available: asNumber(item.get('available')),
    }))
    .sort((a, b) => a.skuId.localeCompare(b.skuId));
}

async function fetchLocations(): Promise<LocationRow[]> {
  const snap = await getDocs(
    query(collection(db, 'inventoryLocations'), orderBy('skuId'), limit(200)),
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

async function fetchReceipts(): Promise<ReceiptRow[]> {
  const snap = await getDocs(
    query(collection(db, 'inboundReceipts'), orderBy('receivedAt', 'desc'), limit(30)),
  );
  return snap.docs.map((item) => ({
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
}

async function fetchCounts(): Promise<CountRow[]> {
  const snap = await getDocs(
    query(collection(db, 'cycleCounts'), orderBy('countedAt', 'desc'), limit(30)),
  );
  return snap.docs.map((item) => ({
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
  }));
}

async function fetchMovements(): Promise<MovementRow[]> {
  const snap = await getDocs(
    query(collection(db, 'stockMovements'), orderBy('createdAt', 'desc'), limit(40)),
  );
  return snap.docs.map((item) => ({
    id: item.id,
    skuId: String(item.get('skuId') ?? ''),
    type: String(item.get('type') ?? ''),
    qty: asNumber(item.get('qty')),
    reason: (item.get('reason') as string | null) ?? undefined,
    refType: String(item.get('refType') ?? ''),
    refId: String(item.get('refId') ?? ''),
    createdAt: item.get('createdAt'),
  }));
}

const zh = {
  title: '庫存作業',
  subtitle: '入庫收貨、上架、盤點與庫存調整（E 模組）。',
  tabOverview: '庫存總覽',
  tabInbound: '入庫收貨',
  tabPutAway: '上架',
  tabCycle: '盤點',
  tabAdjust: '庫存調整',
  tabMovements: '異動紀錄',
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
  tabOverview: 'Overview',
  tabInbound: 'Inbound',
  tabPutAway: 'Put-away',
  tabCycle: 'Cycle Count',
  tabAdjust: 'Adjustment',
  tabMovements: 'Movements',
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
  const [inboundForm] = Form.useForm<InboundValues>();
  const [putAwayForm] = Form.useForm<PutAwayValues>();
  const [countForm] = Form.useForm<CountValues>();
  const [adjustForm] = Form.useForm<AdjustValues>();
  const [rejectTarget, setRejectTarget] = useState<CountRow | null>(null);
  const [rejectForm] = Form.useForm<{ note: string }>();

  const inventory = useQuery({ queryKey: ['inventory'], queryFn: fetchInventory });
  const locations = useQuery({ queryKey: ['inventoryLocations'], queryFn: fetchLocations });
  const receipts = useQuery({ queryKey: ['inboundReceipts'], queryFn: fetchReceipts });
  const counts = useQuery({ queryKey: ['cycleCounts'], queryFn: fetchCounts });
  const movements = useQuery({ queryKey: ['stockMovements'], queryFn: fetchMovements });

  const skuOptions = useMemo(
    () => (inventory.data ?? []).map((row) => ({ value: row.skuId, label: row.skuId })),
    [inventory.data],
  );

  function invalidateInventory() {
    for (const key of [
      'inventory',
      'inventoryLocations',
      'inboundReceipts',
      'cycleCounts',
      'stockMovements',
    ]) {
      void queryClient.invalidateQueries({ queryKey: [key] });
    }
  }

  const onError = (cause: unknown) =>
    setError(cause instanceof Error ? cause.message : labels.error);

  const receive = useMutation({
    mutationFn: (values: InboundValues) =>
      callFunction<InboundValues, { receiptNo: string; onHand: number }>(
        'receiveInbound',
        values,
      ),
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
    mutationFn: (values: CountValues) =>
      callFunction<CountValues, { countId: string; difference: number }>(
        'submitCycleCount',
        values,
      ),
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
    mutationFn: (values: AdjustValues) =>
      callFunction<AdjustValues, { adjustmentId: string; onHand: number }>(
        'adjustStock',
        values,
      ),
    onSuccess: () => {
      setError(null);
      adjustForm.resetFields();
      adjustForm.setFieldValue('adjustmentId', `ADJ-${stamp()}`);
      message.success(labels.adjustOk);
      invalidateInventory();
    },
    onError,
  });

  const inventoryColumns: ColumnsType<InventoryRow> = [
    { title: labels.sku, dataIndex: 'skuId', key: 'skuId' },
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
            <Select style={{ width: 140 }} options={skuOptions} />
          </Form.Item>
          <Form.Item name="qty" label={labels.qty} rules={[{ required: true }]}>
            <InputNumber min={1} precision={0} style={{ width: 100 }} />
          </Form.Item>
          <Form.Item name="supplierName" label={labels.supplier}>
            <Input style={{ width: 150 }} />
          </Form.Item>
          <Form.Item name="locationCode" label={labels.location}>
            <Input style={{ width: 130 }} />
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
            <Input style={{ width: 130 }} />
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
            <Select style={{ width: 140 }} options={skuOptions} />
          </Form.Item>
          <Form.Item name="locationCode" label={labels.location}>
            <Select
              allowClear
              style={{ width: 150 }}
              options={(locations.data ?? []).map((row) => ({
                value: row.locationCode,
                label: `${row.locationCode} · ${row.skuId}`,
              }))}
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
            <Select style={{ width: 140 }} options={skuOptions} />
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
              style={{ width: 150 }}
              options={(locations.data ?? []).map((row) => ({
                value: row.locationCode,
                label: `${row.locationCode} · ${row.skuId}`,
              }))}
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

  const tabItems = [
    { key: 'overview', label: labels.tabOverview, children: overviewTab },
    { key: 'inbound', label: labels.tabInbound, children: inboundTab },
    { key: 'putaway', label: labels.tabPutAway, children: putAwayTab },
    { key: 'cycle', label: labels.tabCycle, children: cycleTab },
    ...(adjustTab
      ? [{ key: 'adjust', label: labels.tabAdjust, children: adjustTab }]
      : []),
    { key: 'movements', label: labels.tabMovements, children: movementsTab },
  ];

  return (
    <Space direction="vertical" size="large" style={{ width: '100%' }}>
      <div>
        <Typography.Title level={3}>{labels.title}</Typography.Title>
        <Typography.Text type="secondary">{labels.subtitle}</Typography.Text>
      </div>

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
