import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Alert,
  Button,
  Card,
  Col,
  Form,
  Input,
  InputNumber,
  Modal,
  Row,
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
import {
  STOCK_ADJUSTMENT_REASONS,
  type CompanyCycleCount,
  type CompanyInboundReceipt,
  type CompanyInventoryActivity,
  type CompanyInventoryItem,
  type CompanyInventoryLocation,
  type CompanyStockMovement,
} from '@wms/shared';
import { callFunction } from '../../lib/functions';
import { useAuth } from '../auth/AuthProvider';
import { useI18n } from '../../i18n/LanguageProvider';
import { formatDateTime } from '../../lib/format';

interface InboundValues {
  receiptNo: string;
  skuId: string;
  qty: number;
  supplierName?: string;
  locationCode?: string;
  note?: string;
}

interface PutAwayValues {
  qty: number;
  toLocationCode: string;
}

interface AdjustValues {
  adjustmentId: string;
  skuId: string;
  qtyDelta: number;
  reason: string;
  locationCode?: string;
  note?: string;
}

interface CountValues {
  countId: string;
  skuId: string;
  locationCode?: string;
  countedQty: number;
  note?: string;
}

function stamp(): string {
  const date = new Date();
  const day = date.toISOString().slice(0, 10).replace(/-/g, '');
  return `${day}-${String(date.getTime()).slice(-5)}`;
}

const zh = {
  title: '公司庫存',
  subtitle: '管理 MU Clothing 自己的庫存、入庫、上架、盤點與調整。',
  refresh: '重新整理',
  receive: '入庫收貨',
  putAway: '上架',
  adjust: '庫存調整',
  count: '盤點',
  tabOverview: '庫存總覽',
  tabLocations: '庫位',
  tabInbound: '入庫收貨',
  tabCounts: '盤點',
  tabMovements: '異動紀錄',
  sku: 'SKU',
  name: '名稱',
  onHand: '現有',
  reserved: '已保留',
  available: '可用',
  location: '庫位',
  qty: '數量',
  receiptNo: '收貨單',
  status: '狀態',
  supplier: '供應商',
  receivedAt: '收貨時間',
  action: '操作',
  remaining: '待上架',
  countId: '盤點單',
  systemQty: '系統數量',
  countedQty: '盤點數量',
  difference: '差異',
  countedAt: '盤點時間',
  approvedAt: '審批時間',
  time: '時間',
  type: '類型',
  reason: '原因',
  ref: '來源',
  empty: '沒有資料',
  loadError: '讀取公司庫存失敗',
  receiveTitle: '入庫收貨',
  receiveIntro: '收貨後會增加公司庫存，貨物先放在 RECEIVING，之後再上架。',
  receiveSuccess: '入庫已完成',
  receiveError: '入庫失敗',
  putAwayTitle: '上架',
  putAwayIntro: '把收貨暫存區的貨物移到實際庫位。',
  putAwaySuccess: '上架完成',
  putAwayError: '上架失敗',
  adjustTitle: '庫存調整',
  adjustIntro: '以正數增加、負數減少公司庫存；需要填寫原因。',
  adjustSuccess: '庫存調整完成',
  adjustError: '庫存調整失敗',
  countTitle: '提交盤點',
  countIntro: '盤點會先建立待審批紀錄，由倉庫經理審批後才套用差異。',
  countSuccess: '盤點已提交，等待倉庫經理審批',
  countError: '提交盤點失敗',
  submit: '提交',
  cancel: '取消',
  note: '備註',
  qtyDelta: '調整數量（可負數）',
  pendingApproval: '待經理審批',
  statSku: 'SKU 數',
  statOnHand: '現有總量',
  statReserved: '已保留',
  statAvailable: '可用總量',
  actionPutAway: '上架',
  noCompany: '找不到公司資料。',
  noInventory: '目前沒有公司庫存；請先入庫收貨。',
  noLocations: '目前沒有庫位庫存。',
};

const en = {
  title: 'Company Inventory',
  subtitle: 'Manage MU Clothing-owned stock, receiving, put-away, counts and adjustments.',
  refresh: 'Refresh',
  receive: 'Receive Inbound',
  putAway: 'Put Away',
  adjust: 'Adjust Stock',
  count: 'Cycle Count',
  tabOverview: 'Inventory',
  tabLocations: 'Locations',
  tabInbound: 'Inbound',
  tabCounts: 'Cycle Counts',
  tabMovements: 'Movements',
  sku: 'SKU',
  name: 'Name',
  onHand: 'On Hand',
  reserved: 'Reserved',
  available: 'Available',
  location: 'Location',
  qty: 'Qty',
  receiptNo: 'Receipt',
  status: 'Status',
  supplier: 'Supplier',
  receivedAt: 'Received At',
  action: 'Actions',
  remaining: 'Remaining',
  countId: 'Count ID',
  systemQty: 'System Qty',
  countedQty: 'Counted Qty',
  difference: 'Difference',
  countedAt: 'Counted At',
  approvedAt: 'Approved At',
  time: 'Time',
  type: 'Type',
  reason: 'Reason',
  ref: 'Reference',
  empty: 'No data',
  loadError: 'Failed to load company inventory',
  receiveTitle: 'Receive Inbound',
  receiveIntro: 'Receiving increases company stock at RECEIVING; put it away to a bin afterwards.',
  receiveSuccess: 'Inbound received',
  receiveError: 'Failed to receive inbound',
  putAwayTitle: 'Put Away',
  putAwayIntro: 'Move received goods from the receiving dock to a storage location.',
  putAwaySuccess: 'Put-away completed',
  putAwayError: 'Failed to put away',
  adjustTitle: 'Adjust Stock',
  adjustIntro: 'Use a positive number to add stock and a negative number to remove it. A reason is required.',
  adjustSuccess: 'Stock adjusted',
  adjustError: 'Failed to adjust stock',
  countTitle: 'Submit Cycle Count',
  countIntro: 'A pending count is created first and applied after warehouse manager approval.',
  countSuccess: 'Cycle count submitted for manager approval',
  countError: 'Failed to submit cycle count',
  submit: 'Submit',
  cancel: 'Cancel',
  note: 'Note',
  qtyDelta: 'Qty delta (may be negative)',
  pendingApproval: 'Pending approval',
  statSku: 'SKUs',
  statOnHand: 'On Hand',
  statReserved: 'Reserved',
  statAvailable: 'Available',
  actionPutAway: 'Put Away',
  noCompany: 'Company profile not found.',
  noInventory: 'No company inventory yet. Receive inbound first.',
  noLocations: 'No bin balances yet.',
};

const adjustmentReasonZh: Record<string, string> = {
  DAMAGED: '損壞',
  LOST: '遺失',
  FOUND: '找到',
  SYSTEM_CORRECTION: '系統修正',
  SUPPLIER_ERROR: '供應商錯誤',
  OTHER: '其他',
};

const adjustmentReasonEn: Record<string, string> = {
  DAMAGED: 'Damaged',
  LOST: 'Lost',
  FOUND: 'Found',
  SYSTEM_CORRECTION: 'System Correction',
  SUPPLIER_ERROR: 'Supplier Error',
  OTHER: 'Other',
};

export function CompanyInventoryPage() {
  const { language } = useI18n();
  const { companyName } = useAuth();
  const labels = language === 'zh' ? zh : en;
  const reasons = language === 'zh' ? adjustmentReasonZh : adjustmentReasonEn;
  const queryClient = useQueryClient();

  const [actionError, setActionError] = useState<string | null>(null);
  const [receiveOpen, setReceiveOpen] = useState(false);
  const [putAwayTarget, setPutAwayTarget] = useState<CompanyInboundReceipt | null>(null);
  const [adjustOpen, setAdjustOpen] = useState(false);
  const [countOpen, setCountOpen] = useState(false);
  const [receiveForm] = Form.useForm<InboundValues>();
  const [putAwayForm] = Form.useForm<PutAwayValues>();
  const [adjustForm] = Form.useForm<AdjustValues>();
  const [countForm] = Form.useForm<CountValues>();

  const inventoryQuery = useQuery({
    queryKey: ['companyInventory'],
    queryFn: () =>
      callFunction<Record<string, never>, CompanyInventoryActivity>(
        'listCompanyInventory',
        {},
      ),
    refetchInterval: 30_000,
  });

  const data = inventoryQuery.data;
  const items = data?.items ?? [];
  const locations = data?.locations ?? [];
  const receipts = data?.receipts ?? [];
  const counts = data?.counts ?? [];
  const movements = data?.movements ?? [];
  const catalog = data?.catalog ?? [];
  const warehouseLocations = data?.warehouseLocations ?? [];

  const stats = useMemo(
    () => ({
      sku: items.length,
      onHand: items.reduce((sum, item) => sum + item.onHand, 0),
      reserved: items.reduce((sum, item) => sum + item.reserved, 0),
      available: items.reduce((sum, item) => sum + item.available, 0),
    }),
    [items],
  );

  const itemOptions = items.map((item) => ({
    value: item.skuId,
    label: `${item.skuId} · ${item.name}`,
  }));
  const catalogOptions = catalog.map((item) => ({
    value: item.skuId,
    label: `${item.skuId} · ${item.name} · ${labels.available} ${item.available}`,
  }));
  const warehouseOptions = warehouseLocations.map((location) => ({
    value: location.locationCode,
    label: `${location.locationCode}${location.zone ? ` · ${location.zone}` : ''}`,
  }));
  const adjustSku = Form.useWatch('skuId', adjustForm);
  const countSku = Form.useWatch('skuId', countForm);
  const adjustLocationOptions = locations
    .filter((row) => !adjustSku || row.skuId === adjustSku)
    .map((row) => ({ value: row.locationCode, label: `${row.locationCode} · ${row.skuId}` }));
  const countLocationOptions = locations
    .filter((row) => !countSku || row.skuId === countSku)
    .map((row) => ({ value: row.locationCode, label: `${row.locationCode} · ${row.skuId}` }));
  const putAwayLocationOptions = warehouseOptions.filter(
    (option) => option.value !== putAwayTarget?.locationCode,
  );

  function invalidate() {
    void queryClient.invalidateQueries({ queryKey: ['companyInventory'] });
    void queryClient.invalidateQueries({ queryKey: ['companyCatalog'] });
    void queryClient.invalidateQueries({ queryKey: ['companyOrders'] });
  }

  const onError = (fallback: string) => (cause: unknown) =>
    setActionError(cause instanceof Error ? cause.message : fallback);

  const receive = useMutation({
    mutationFn: (values: InboundValues) =>
      callFunction<InboundValues, { receiptNo: string; onHand: number }>(
        'receiveInbound',
        values,
      ),
    onSuccess: () => {
      setActionError(null);
      message.success(labels.receiveSuccess);
      setReceiveOpen(false);
      receiveForm.resetFields();
      receiveForm.setFieldValue('receiptNo', `INB-${stamp()}`);
      receiveForm.setFieldValue('locationCode', 'RECEIVING');
      invalidate();
    },
    onError: onError(labels.receiveError),
  });

  const putAway = useMutation({
    mutationFn: (input: {
      receiptNo: string;
      skuId: string;
      qty: number;
      toLocationCode: string;
    }) => callFunction<typeof input, { receiptNo: string; remaining: number }>('putAway', input),
    onSuccess: () => {
      setActionError(null);
      message.success(labels.putAwaySuccess);
      setPutAwayTarget(null);
      putAwayForm.resetFields();
      invalidate();
    },
    onError: onError(labels.putAwayError),
  });

  const adjust = useMutation({
    mutationFn: (values: AdjustValues) =>
      callFunction<AdjustValues, { adjustmentId: string; onHand: number }>(
        'adjustStock',
        values,
      ),
    onSuccess: () => {
      setActionError(null);
      message.success(labels.adjustSuccess);
      setAdjustOpen(false);
      adjustForm.resetFields();
      adjustForm.setFieldValue('adjustmentId', `ADJ-${stamp()}`);
      invalidate();
    },
    onError: onError(labels.adjustError),
  });

  const submitCount = useMutation({
    mutationFn: (values: CountValues) =>
      callFunction<CountValues, { countId: string; difference: number }>(
        'submitCycleCount',
        values,
      ),
    onSuccess: () => {
      setActionError(null);
      message.success(labels.countSuccess);
      setCountOpen(false);
      countForm.resetFields();
      countForm.setFieldValue('countId', `CC-${stamp()}`);
      invalidate();
    },
    onError: onError(labels.countError),
  });

  const itemColumns: ColumnsType<CompanyInventoryItem> = [
    { title: labels.sku, dataIndex: 'skuId', width: 130 },
    { title: labels.name, dataIndex: 'name' },
    { title: labels.onHand, dataIndex: 'onHand', width: 110 },
    { title: labels.reserved, dataIndex: 'reserved', width: 110 },
    {
      title: labels.available,
      dataIndex: 'available',
      width: 110,
      render: (value: number) => (
        <Typography.Text type={value > 0 ? undefined : 'secondary'}>{value}</Typography.Text>
      ),
    },
  ];

  const locationColumns: ColumnsType<CompanyInventoryLocation> = [
    { title: labels.sku, dataIndex: 'skuId', width: 130 },
    { title: labels.name, dataIndex: 'name' },
    { title: labels.location, dataIndex: 'locationCode', width: 150 },
    { title: labels.qty, dataIndex: 'qty', width: 110 },
  ];

  const receiptColumns: ColumnsType<CompanyInboundReceipt> = [
    { title: labels.receiptNo, dataIndex: 'receiptNo', width: 190 },
    { title: labels.sku, dataIndex: 'skuId', width: 120 },
    { title: labels.name, dataIndex: 'name' },
    { title: labels.qty, dataIndex: 'qty', width: 90 },
    {
      title: labels.remaining,
      key: 'remaining',
      width: 100,
      render: (_, row) => row.qty - row.putAwayQty,
    },
    {
      title: labels.status,
      dataIndex: 'status',
      width: 110,
      render: (status: string) => (
        <Tag color={status === 'PUT_AWAY' ? 'green' : 'orange'}>
          {status === 'PUT_AWAY' ? 'PUT_AWAY' : 'RECEIVED'}
        </Tag>
      ),
    },
    { title: labels.supplier, dataIndex: 'supplierName', width: 140, render: (v) => v ?? '—' },
    {
      title: labels.receivedAt,
      dataIndex: 'receivedAt',
      width: 180,
      render: (value: string | null) => formatDateTime(value, language),
    },
    {
      title: labels.action,
      key: 'action',
      width: 100,
      render: (_, row) =>
        row.qty - row.putAwayQty > 0 ? (
          <Button size="small" onClick={() => setPutAwayTarget(row)}>
            {labels.actionPutAway}
          </Button>
        ) : (
          '—'
        ),
    },
  ];

  const countColumns: ColumnsType<CompanyCycleCount> = [
    { title: labels.countId, dataIndex: 'countId', width: 190 },
    { title: labels.sku, dataIndex: 'skuId', width: 120 },
    { title: labels.name, dataIndex: 'name' },
    { title: labels.location, dataIndex: 'locationCode', width: 120, render: (v) => v ?? '—' },
    { title: labels.systemQty, dataIndex: 'systemQty', width: 100 },
    { title: labels.countedQty, dataIndex: 'countedQty', width: 100 },
    {
      title: labels.difference,
      dataIndex: 'difference',
      width: 100,
      render: (value: number) => (
        <Typography.Text type={value === 0 ? undefined : value > 0 ? 'success' : 'danger'}>
          {value > 0 ? `+${value}` : value}
        </Typography.Text>
      ),
    },
    {
      title: labels.status,
      dataIndex: 'status',
      width: 130,
      render: (status: string) => (
        <Tag color={status === 'APPROVED' ? 'green' : status === 'REJECTED' ? 'red' : 'orange'}>
          {status === 'PENDING' ? labels.pendingApproval : status}
        </Tag>
      ),
    },
    {
      title: labels.countedAt,
      dataIndex: 'countedAt',
      width: 180,
      render: (value: string | null) => formatDateTime(value, language),
    },
  ];

  const movementColumns: ColumnsType<CompanyStockMovement> = [
    {
      title: labels.time,
      dataIndex: 'createdAt',
      width: 180,
      render: (value: string | null) => formatDateTime(value, language),
    },
    { title: labels.sku, dataIndex: 'skuId', width: 120 },
    { title: labels.name, dataIndex: 'name' },
    { title: labels.type, dataIndex: 'type', width: 150 },
    {
      title: labels.qty,
      dataIndex: 'qty',
      width: 90,
      render: (value: number) => (value > 0 ? `+${value}` : value),
    },
    { title: labels.reason, dataIndex: 'reason', width: 130, render: (v) => v ?? '—' },
    {
      title: labels.ref,
      key: 'ref',
      render: (_, row) => `${row.refType} / ${row.refId}`,
    },
  ];

  const overviewTab = (
    <Space direction="vertical" size="large" style={{ width: '100%' }}>
      <Row gutter={16}>
        <Col xs={12} md={6}>
          <Card><Statistic title={labels.statSku} value={stats.sku} /></Card>
        </Col>
        <Col xs={12} md={6}>
          <Card><Statistic title={labels.statOnHand} value={stats.onHand} /></Card>
        </Col>
        <Col xs={12} md={6}>
          <Card><Statistic title={labels.statReserved} value={stats.reserved} /></Card>
        </Col>
        <Col xs={12} md={6}>
          <Card>
            <Statistic
              title={labels.statAvailable}
              value={stats.available}
              valueStyle={{ color: '#52c41a' }}
            />
          </Card>
        </Col>
      </Row>
      <Card title={labels.tabOverview}>
        <Table
          rowKey="skuId"
          size="small"
          columns={itemColumns}
          dataSource={items}
          loading={inventoryQuery.isLoading}
          pagination={false}
          locale={{ emptyText: labels.noInventory }}
        />
      </Card>
    </Space>
  );

  const locationsTab = (
    <Card title={labels.tabLocations}>
      <Table
        rowKey={(row) => `${row.skuId}-${row.locationCode}`}
        size="small"
        columns={locationColumns}
        dataSource={locations}
        loading={inventoryQuery.isLoading}
        pagination={false}
        locale={{ emptyText: labels.noLocations }}
      />
    </Card>
  );

  const inboundTab = (
    <Card title={labels.tabInbound}>
      <Table
        rowKey="receiptNo"
        size="small"
        columns={receiptColumns}
        dataSource={receipts}
        loading={inventoryQuery.isLoading}
        pagination={{ pageSize: 10 }}
        locale={{ emptyText: labels.empty }}
      />
    </Card>
  );

  const countsTab = (
    <Card title={labels.tabCounts}>
      <Table
        rowKey="countId"
        size="small"
        columns={countColumns}
        dataSource={counts}
        loading={inventoryQuery.isLoading}
        pagination={{ pageSize: 10 }}
        locale={{ emptyText: labels.empty }}
      />
    </Card>
  );

  const movementsTab = (
    <Card title={labels.tabMovements}>
      <Table
        rowKey="id"
        size="small"
        columns={movementColumns}
        dataSource={movements}
        loading={inventoryQuery.isLoading}
        pagination={{ pageSize: 10 }}
        locale={{ emptyText: labels.empty }}
      />
    </Card>
  );

  return (
    <Space direction="vertical" size="large" style={{ width: '100%' }}>
      <div>
        <Space align="center" wrap>
          <Typography.Title level={3} style={{ marginBottom: 0 }}>
            {labels.title}
          </Typography.Title>
          {companyName && <Tag color="geekblue">{companyName}</Tag>}
          <Button size="small" onClick={() => void inventoryQuery.refetch()}>
            {labels.refresh}
          </Button>
          <Button type="primary" size="small" onClick={() => setReceiveOpen(true)}>
            {labels.receive}
          </Button>
          <Button size="small" disabled={items.length === 0} onClick={() => setAdjustOpen(true)}>
            {labels.adjust}
          </Button>
          <Button size="small" disabled={items.length === 0} onClick={() => setCountOpen(true)}>
            {labels.count}
          </Button>
        </Space>
        <Typography.Paragraph type="secondary" style={{ marginBottom: 0 }}>
          {labels.subtitle}
        </Typography.Paragraph>
      </div>

      {(actionError || inventoryQuery.error) && (
        <Alert
          type="error"
          showIcon
          closable
          message={actionError ?? labels.loadError}
          description={
            !actionError && inventoryQuery.error instanceof Error
              ? inventoryQuery.error.message
              : undefined
          }
          onClose={() => setActionError(null)}
        />
      )}

      <Tabs
        items={[
          { key: 'overview', label: labels.tabOverview, children: overviewTab },
          { key: 'locations', label: labels.tabLocations, children: locationsTab },
          { key: 'inbound', label: labels.tabInbound, children: inboundTab },
          { key: 'counts', label: labels.tabCounts, children: countsTab },
          { key: 'movements', label: labels.tabMovements, children: movementsTab },
        ]}
      />

      <Modal
        title={labels.receiveTitle}
        open={receiveOpen}
        destroyOnClose
        confirmLoading={receive.isPending}
        okText={labels.submit}
        cancelText={labels.cancel}
        onCancel={() => {
          setReceiveOpen(false);
          setActionError(null);
        }}
        onOk={() => receiveForm.submit()}
      >
        <Typography.Paragraph type="secondary">{labels.receiveIntro}</Typography.Paragraph>
        {actionError && <Alert type="error" showIcon message={actionError} />}
        <Form
          form={receiveForm}
          layout="vertical"
          initialValues={{ receiptNo: `INB-${stamp()}`, locationCode: 'RECEIVING' }}
          onFinish={(values) => receive.mutate(values)}
        >
          <Form.Item name="receiptNo" label={labels.receiptNo} rules={[{ required: true }]}>
            <Input />
          </Form.Item>
          <Form.Item name="skuId" label={labels.sku} rules={[{ required: true }]}>
            <Select showSearch optionFilterProp="label" options={catalogOptions} />
          </Form.Item>
          <Form.Item name="qty" label={labels.qty} rules={[{ required: true }]}>
            <InputNumber min={1} precision={0} style={{ width: '100%' }} />
          </Form.Item>
          <Form.Item name="supplierName" label={labels.supplier}>
            <Input maxLength={200} />
          </Form.Item>
          <Form.Item name="locationCode" label={labels.location}>
            <Select showSearch optionFilterProp="label" options={warehouseOptions} />
          </Form.Item>
          <Form.Item name="note" label={labels.note}>
            <Input.TextArea rows={2} maxLength={500} />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        title={labels.putAwayTitle}
        open={Boolean(putAwayTarget)}
        destroyOnClose
        confirmLoading={putAway.isPending}
        okText={labels.submit}
        cancelText={labels.cancel}
        onCancel={() => {
          setPutAwayTarget(null);
          setActionError(null);
        }}
        onOk={() => putAwayForm.submit()}
      >
        <Typography.Paragraph type="secondary">{labels.putAwayIntro}</Typography.Paragraph>
        {actionError && <Alert type="error" showIcon message={actionError} />}
        <Form
          form={putAwayForm}
          layout="vertical"
          initialValues={{
            qty: putAwayTarget ? putAwayTarget.qty - putAwayTarget.putAwayQty : 1,
          }}
          onFinish={(values) => {
            if (!putAwayTarget) return;
            putAway.mutate({
              receiptNo: putAwayTarget.receiptNo,
              skuId: putAwayTarget.skuId,
              qty: values.qty,
              toLocationCode: values.toLocationCode,
            });
          }}
        >
          <Form.Item label={labels.receiptNo}>
            <Input value={putAwayTarget?.receiptNo ?? ''} disabled />
          </Form.Item>
          <Form.Item label={labels.sku}>
            <Input value={putAwayTarget ? `${putAwayTarget.skuId} · ${putAwayTarget.name}` : ''} disabled />
          </Form.Item>
          <Form.Item name="qty" label={labels.qty} rules={[{ required: true }]}>
            <InputNumber
              min={1}
              max={putAwayTarget ? putAwayTarget.qty - putAwayTarget.putAwayQty : undefined}
              precision={0}
              style={{ width: '100%' }}
            />
          </Form.Item>
          <Form.Item name="toLocationCode" label={labels.location} rules={[{ required: true }]}>
            <Select showSearch optionFilterProp="label" options={putAwayLocationOptions} />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        title={labels.adjustTitle}
        open={adjustOpen}
        destroyOnClose
        confirmLoading={adjust.isPending}
        okText={labels.submit}
        cancelText={labels.cancel}
        onCancel={() => {
          setAdjustOpen(false);
          setActionError(null);
        }}
        onOk={() => adjustForm.submit()}
      >
        <Typography.Paragraph type="secondary">{labels.adjustIntro}</Typography.Paragraph>
        {actionError && <Alert type="error" showIcon message={actionError} />}
        <Form
          form={adjustForm}
          layout="vertical"
          initialValues={{ adjustmentId: `ADJ-${stamp()}` }}
          onFinish={(values) => adjust.mutate(values)}
        >
          <Form.Item name="adjustmentId" label="ID" rules={[{ required: true }]}>
            <Input />
          </Form.Item>
          <Form.Item name="skuId" label={labels.sku} rules={[{ required: true }]}>
            <Select showSearch optionFilterProp="label" options={itemOptions} />
          </Form.Item>
          <Form.Item name="qtyDelta" label={labels.qtyDelta} rules={[{ required: true }]}>
            <InputNumber precision={0} style={{ width: '100%' }} />
          </Form.Item>
          <Form.Item name="reason" label={labels.reason} rules={[{ required: true }]}>
            <Select
              options={STOCK_ADJUSTMENT_REASONS.map((reason) => ({
                value: reason,
                label: reasons[reason] ?? reason,
              }))}
            />
          </Form.Item>
          <Form.Item name="locationCode" label={labels.location}>
            <Select
              allowClear
              showSearch
              optionFilterProp="label"
              options={adjustLocationOptions}
            />
          </Form.Item>
          <Form.Item name="note" label={labels.note}>
            <Input.TextArea rows={2} maxLength={500} />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        title={labels.countTitle}
        open={countOpen}
        destroyOnClose
        confirmLoading={submitCount.isPending}
        okText={labels.submit}
        cancelText={labels.cancel}
        onCancel={() => {
          setCountOpen(false);
          setActionError(null);
        }}
        onOk={() => countForm.submit()}
      >
        <Typography.Paragraph type="secondary">{labels.countIntro}</Typography.Paragraph>
        {actionError && <Alert type="error" showIcon message={actionError} />}
        <Form
          form={countForm}
          layout="vertical"
          initialValues={{ countId: `CC-${stamp()}` }}
          onFinish={(values) => submitCount.mutate(values)}
        >
          <Form.Item name="countId" label={labels.countId} rules={[{ required: true }]}>
            <Input />
          </Form.Item>
          <Form.Item name="skuId" label={labels.sku} rules={[{ required: true }]}>
            <Select showSearch optionFilterProp="label" options={itemOptions} />
          </Form.Item>
          <Form.Item name="locationCode" label={labels.location}>
            <Select
              allowClear
              showSearch
              optionFilterProp="label"
              options={countLocationOptions}
            />
          </Form.Item>
          <Form.Item name="countedQty" label={labels.countedQty} rules={[{ required: true }]}>
            <InputNumber min={0} precision={0} style={{ width: '100%' }} />
          </Form.Item>
          <Form.Item name="note" label={labels.note}>
            <Input.TextArea rows={2} maxLength={500} />
          </Form.Item>
        </Form>
      </Modal>
    </Space>
  );
}
