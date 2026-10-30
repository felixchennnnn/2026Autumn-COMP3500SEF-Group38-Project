import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  collection,
  doc,
  getDoc,
  getDocs,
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
  Space,
  Table,
  Tag,
  Typography,
  message,
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import type { OrderStatus, PackageStatus } from '@wms/shared';
import { db } from '../../lib/firebase';
import { callFunction } from '../../lib/functions';
import { useI18n } from '../../i18n/LanguageProvider';
import { statusLabel } from '../../i18n/statusLabels';
import { formatDateTime } from '../../lib/format';

interface OrderInfo {
  orderNo: string;
  status: OrderStatus;
  customerName: string;
}

interface OrderItemRow {
  id: string;
  skuCode: string;
  name: string;
  requiredQty: number;
  pickedQty: number;
  packagedQty: number;
  packedQty: number;
}

interface PackageRow {
  packageNo: string;
  status: PackageStatus;
  version: number;
  note?: string;
  sealedAt?: unknown;
}

interface LabelResult {
  packageNo: string;
  barcode: string;
  reprintCount: number;
  pdfUrl: string | null;
  pdfPending?: boolean;
}

const packageColor: Record<PackageStatus, string> = {
  OPEN: 'orange',
  PACKED: 'blue',
  LABELED: 'green',
  VOID: 'default',
};

async function fetchOrder(orderNo: string): Promise<OrderInfo> {
  const snap = await getDoc(doc(db, 'orders', orderNo));
  if (!snap.exists()) throw new Error('order not found');
  return {
    orderNo: snap.id,
    status: snap.get('status') as OrderStatus,
    customerName: String(snap.get('customerName') ?? ''),
  };
}

async function fetchOrderItems(orderNo: string): Promise<OrderItemRow[]> {
  const snap = await getDocs(collection(db, 'orders', orderNo, 'items'));
  return snap.docs
    .map((item) => ({
      id: item.id,
      skuCode: String(item.get('skuCode') ?? ''),
      name: String(item.get('name') ?? ''),
      requiredQty: Number(item.get('requiredQty') ?? 0),
      pickedQty: Number(item.get('pickedQty') ?? 0),
      packagedQty: Number(item.get('packagedQty') ?? 0),
      packedQty: Number(item.get('packedQty') ?? 0),
    }))
    .sort((a, b) => a.skuCode.localeCompare(b.skuCode));
}

async function fetchPackages(orderNo: string): Promise<PackageRow[]> {
  const snap = await getDocs(
    query(collection(db, 'packages'), where('orderNo', '==', orderNo)),
  );
  return snap.docs
    .map((item) => ({
      packageNo: item.id,
      status: item.get('status') as PackageStatus,
      version: Number(item.get('version') ?? 1),
      note: (item.get('note') as string | null) ?? undefined,
      sealedAt: item.get('sealedAt'),
    }))
    .sort((a, b) => a.packageNo.localeCompare(b.packageNo));
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => {
    switch (char) {
      case '&':
        return '&amp;';
      case '<':
        return '&lt;';
      case '>':
        return '&gt;';
      case '"':
        return '&quot;';
      default:
        return '&#39;';
    }
  });
}

function printLabel(
  pkg: PackageRow,
  order: OrderInfo,
  labels: { title: string; order: string; customer: string },
): void {
  const win = window.open('', '_blank', 'width=420,height=620');
  if (!win) return;
  win.document.write(`<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<title>${escapeHtml(pkg.packageNo)}</title>
<style>
  @page { size: A6; margin: 8mm; }
  body { font-family: Arial, sans-serif; color: #000; margin: 0; }
  .label { border: 2px solid #000; padding: 8mm; }
  .muted { color: #444; font-size: 11px; text-transform: uppercase; letter-spacing: .08em; }
  .package { font-family: monospace; font-size: 30px; font-weight: 700; margin: 4px 0 10px; }
  .row { display: flex; justify-content: space-between; margin-top: 6px; font-size: 13px; }
  .bars { display: flex; align-items: flex-end; gap: 2px; margin-top: 12px; height: 64px; }
  .bars span { display: block; background: #000; }
  .hint { margin-top: 8px; font-size: 10px; color: #666; }
</style>
</head>
<body>
  <div class="label">
    <div class="muted">${escapeHtml(labels.title)}</div>
    <div class="package">${escapeHtml(pkg.packageNo)}</div>
    <div class="row"><span>${escapeHtml(labels.order)}</span><strong>${escapeHtml(order.orderNo)}</strong></div>
    <div class="row"><span>${escapeHtml(labels.customer)}</span><strong>${escapeHtml(order.customerName)}</strong></div>
    <div class="bars">${Array.from(pkg.packageNo)
      .map(
        (char) =>
          `<span style="width:${(char.charCodeAt(0) % 4) + 1}px;height:${40 + (char.charCodeAt(0) % 24)}px"></span>`,
      )
      .join('')}</div>
    <div class="hint">Temporary browser printout. Server-side PDF/barcode generation is pending.</div>
  </div>
</body>
</html>`);
  win.document.close();
  win.focus();
  win.print();
}

export function PackPage() {
  const { orderNo } = useParams<{ orderNo: string }>();
  const { t, language } = useI18n();
  const queryClient = useQueryClient();
  const [actionError, setActionError] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [createForm] = Form.useForm<{ note?: string }>();
  const [addTarget, setAddTarget] = useState<PackageRow | null>(null);
  const [addQty, setAddQty] = useState<Record<string, number>>({});
  const [labelResult, setLabelResult] = useState<LabelResult | null>(null);

  const order = useQuery({
    queryKey: ['order', orderNo],
    queryFn: () => fetchOrder(orderNo!),
    enabled: Boolean(orderNo),
  });

  const orderItems = useQuery({
    queryKey: ['orderItems', orderNo],
    queryFn: () => fetchOrderItems(orderNo!),
    enabled: Boolean(orderNo),
  });

  const packages = useQuery({
    queryKey: ['packages', orderNo],
    queryFn: () => fetchPackages(orderNo!),
    enabled: Boolean(orderNo),
  });

  function invalidateAll() {
    void queryClient.invalidateQueries({ queryKey: ['order', orderNo] });
    void queryClient.invalidateQueries({ queryKey: ['orderItems', orderNo] });
    void queryClient.invalidateQueries({ queryKey: ['packages', orderNo] });
  }

  const createPackage = useMutation({
    mutationFn: (note?: string) =>
      callFunction<{ orderNo: string; note?: string }, { packageNo: string; version: number }>(
        'createPackage',
        { orderNo: orderNo!, ...(note?.trim() ? { note: note.trim() } : {}) },
      ),
    onSuccess: () => {
      setActionError(null);
      setCreateOpen(false);
      createForm.resetFields();
      message.success(t('pack.create.success'));
      invalidateAll();
    },
    onError: (error) =>
      setActionError(error instanceof Error ? error.message : t('pack.error.create')),
  });

  const addItems = useMutation({
    mutationFn: (input: {
      packageNo: string;
      version: number;
      items: { orderItemId: string; qty: number }[];
    }) => callFunction<typeof input, { packageNo: string; version: number }>('addPackageItems', input),
    onSuccess: () => {
      setActionError(null);
      setAddTarget(null);
      setAddQty({});
      message.success(t('pack.add.success'));
      invalidateAll();
    },
    onError: (error) =>
      setActionError(error instanceof Error ? error.message : t('pack.error.add')),
  });

  const sealPackage = useMutation({
    mutationFn: (input: { packageNo: string; version: number }) =>
      callFunction<typeof input, { packageNo: string; status: string }>('sealPackage', input),
    onSuccess: () => {
      setActionError(null);
      message.success(t('pack.seal.success'));
      invalidateAll();
    },
    onError: (error) =>
      setActionError(error instanceof Error ? error.message : t('pack.error.seal')),
  });

  const generateLabel = useMutation({
    mutationFn: (pkg: PackageRow) =>
      callFunction<{ packageNo: string }, LabelResult>('generateLabel', {
        packageNo: pkg.packageNo,
      }),
    onSuccess: (result) => {
      setActionError(null);
      setLabelResult(result);
      message.success(t('pack.label.success'));
      invalidateAll();
    },
    onError: (error) =>
      setActionError(error instanceof Error ? error.message : t('pack.error.label')),
  });

  function openAddItems(pkg: PackageRow) {
    setAddQty({});
    setAddTarget(pkg);
  }

  function submitAddItems() {
    if (!addTarget) return;
    const items = Object.entries(addQty)
      .filter(([, qty]) => qty > 0)
      .map(([orderItemId, qty]) => ({ orderItemId, qty }));
    if (items.length === 0) {
      setActionError(t('pack.add.intro'));
      return;
    }
    setActionError(null);
    addItems.mutate({ packageNo: addTarget.packageNo, version: addTarget.version, items });
  }

  function confirmSeal(pkg: PackageRow) {
    Modal.confirm({
      title: t('pack.action.seal'),
      content: t('pack.seal.confirm'),
      okText: t('common.confirm'),
      cancelText: t('common.cancel'),
      onOk: () => sealPackage.mutateAsync({ packageNo: pkg.packageNo, version: pkg.version }),
    });
  }

  const itemColumns: ColumnsType<OrderItemRow> = [
    {
      title: t('common.sku'),
      key: 'sku',
      render: (_, item) => (
        <Space direction="vertical" size={0}>
          <Typography.Text strong>{item.skuCode}</Typography.Text>
          <Typography.Text type="secondary">{item.name}</Typography.Text>
        </Space>
      ),
    },
    { title: t('common.requiredQty'), dataIndex: 'requiredQty', width: 100 },
    { title: t('common.pickedQty'), dataIndex: 'pickedQty', width: 100 },
    { title: t('common.packagedQty'), dataIndex: 'packagedQty', width: 110 },
    { title: t('common.packedQty'), dataIndex: 'packedQty', width: 100 },
    {
      title: t('pack.add.remaining'),
      key: 'remaining',
      width: 100,
      render: (_, item) => (
        <Tag color={item.pickedQty - item.packagedQty > 0 ? 'blue' : 'default'}>
          {Math.max(0, item.pickedQty - item.packagedQty)}
        </Tag>
      ),
    },
  ];

  const packageColumns: ColumnsType<PackageRow> = [
    { title: t('pack.col.packageNo'), dataIndex: 'packageNo', key: 'packageNo' },
    {
      title: t('pack.col.status'),
      dataIndex: 'status',
      key: 'status',
      render: (status: PackageStatus) => (
        <Tag color={packageColor[status]}>{statusLabel(language, status)}</Tag>
      ),
    },
    {
      title: t('pack.col.note'),
      dataIndex: 'note',
      render: (note?: string) => note ?? t('common.dash'),
    },
    {
      title: t('pack.col.sealedAt'),
      dataIndex: 'sealedAt',
      render: (value: unknown) => formatDateTime(value, language),
    },
    { title: t('pack.col.version'), dataIndex: 'version', width: 80 },
    {
      title: t('common.actions'),
      key: 'actions',
      width: 280,
      render: (_, pkg) => (
        <Space wrap>
          {pkg.status === 'OPEN' && (
            <>
              <Button size="small" onClick={() => openAddItems(pkg)}>
                {t('pack.action.addItems')}
              </Button>
              <Button size="small" danger onClick={() => confirmSeal(pkg)}>
                {t('pack.action.seal')}
              </Button>
            </>
          )}
          {(pkg.status === 'PACKED' || pkg.status === 'LABELED') && (
            <>
              <Button
                size="small"
                type={pkg.status === 'PACKED' ? 'primary' : 'default'}
                loading={generateLabel.isPending && generateLabel.variables?.packageNo === pkg.packageNo}
                onClick={() => generateLabel.mutate(pkg)}
              >
                {t('pack.action.label')}
              </Button>
              <Button
                size="small"
                disabled={!order.data}
                onClick={() =>
                  order.data &&
                  printLabel(pkg, order.data, {
                    title: t('pack.title'),
                    order: t('common.order'),
                    customer: t('common.customer'),
                  })
                }
              >
                {t('pack.action.print')}
              </Button>
            </>
          )}
        </Space>
      ),
    },
  ];

  const addColumns: ColumnsType<OrderItemRow> = [
    {
      title: t('common.sku'),
      key: 'sku',
      render: (_, item) => (
        <Space direction="vertical" size={0}>
          <Typography.Text strong>{item.skuCode}</Typography.Text>
          <Typography.Text type="secondary">{item.name}</Typography.Text>
        </Space>
      ),
    },
    {
      title: t('pack.add.remaining'),
      key: 'remaining',
      width: 110,
      render: (_, item) => Math.max(0, item.pickedQty - item.packagedQty),
    },
    {
      title: t('common.qty'),
      key: 'qty',
      width: 140,
      render: (_, item) => {
        const remaining = Math.max(0, item.pickedQty - item.packagedQty);
        return (
          <InputNumber
            min={0}
            max={remaining}
            precision={0}
            value={addQty[item.id] ?? 0}
            onChange={(value) =>
              setAddQty((prev) => ({
                ...prev,
                [item.id]: typeof value === 'number' ? value : 0,
              }))
            }
            style={{ width: '100%' }}
          />
        );
      },
    },
  ];

  if (!orderNo) {
    return <Alert type="error" showIcon message={t('pack.orderMissing')} />;
  }

  const loadError = order.error ?? orderItems.error ?? packages.error;

  return (
    <Space direction="vertical" size="large" style={{ width: '100%' }}>
      <div>
        <Typography.Title level={3}>{t('pack.title')}</Typography.Title>
        <Typography.Text type="secondary">{t('pack.subtitle')}</Typography.Text>
      </div>

      <Card>
        <Space wrap size="large">
          <Typography.Text>
            {t('pack.order')}: <Typography.Text code>{orderNo}</Typography.Text>
          </Typography.Text>
          {order.data && (
            <>
              <Typography.Text>
                {t('common.customer')}: {order.data.customerName}
              </Typography.Text>
              <Typography.Text>
                {t('pack.status')}:{' '}
                <Tag>{statusLabel(language, order.data.status)}</Tag>
              </Typography.Text>
            </>
          )}
          <Button
            type="primary"
            disabled={!order.data || !['PICKED', 'PACKED'].includes(order.data.status)}
            onClick={() => setCreateOpen(true)}
          >
            {t('pack.action.create')}
          </Button>
        </Space>
      </Card>

      {actionError && <Alert type="error" showIcon closable message={actionError} onClose={() => setActionError(null)} />}
      {loadError && (
        <Alert
          type="error"
          showIcon
          message={t('pack.error.load')}
          description={loadError instanceof Error ? loadError.message : undefined}
        />
      )}

      <Card title={t('pack.items.title')}>
        <Table
          rowKey="id"
          size="small"
          columns={itemColumns}
          dataSource={orderItems.data ?? []}
          loading={orderItems.isLoading}
          pagination={false}
          locale={{ emptyText: t('pack.empty.items') }}
        />
      </Card>

      <Card title={t('pack.packages.title')}>
        <Table
          rowKey="packageNo"
          size="small"
          columns={packageColumns}
          dataSource={packages.data ?? []}
          loading={packages.isLoading}
          pagination={false}
          locale={{ emptyText: t('pack.empty.packages') }}
        />
      </Card>

      <Modal
        title={t('pack.create.title')}
        open={createOpen}
        onCancel={() => setCreateOpen(false)}
        onOk={() => createForm.submit()}
        okText={t('pack.create.submit')}
        cancelText={t('common.cancel')}
        confirmLoading={createPackage.isPending}
      >
        <Form form={createForm} layout="vertical" onFinish={(values) => createPackage.mutate(values.note)}>
          <Form.Item name="note" label={t('pack.create.note')}>
            <Input.TextArea rows={3} maxLength={1000} showCount />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        title={`${t('pack.add.title')} · ${addTarget?.packageNo ?? ''}`}
        open={Boolean(addTarget)}
        width={720}
        onCancel={() => setAddTarget(null)}
        onOk={submitAddItems}
        okText={t('pack.add.submit')}
        cancelText={t('common.cancel')}
        confirmLoading={addItems.isPending}
      >
        <Space direction="vertical" size="middle" style={{ width: '100%' }}>
          <Typography.Text type="secondary">{t('pack.add.intro')}</Typography.Text>
          <Table
            rowKey="id"
            size="small"
            columns={addColumns}
            dataSource={(orderItems.data ?? []).filter(
              (item) => item.pickedQty - item.packagedQty > 0,
            )}
            pagination={false}
            locale={{ emptyText: t('pack.empty.items') }}
          />
        </Space>
      </Modal>

      <Modal
        title={t('pack.action.label')}
        open={Boolean(labelResult)}
        onCancel={() => setLabelResult(null)}
        footer={
          <Space>
            <Button onClick={() => setLabelResult(null)}>{t('common.close')}</Button>
            <Button
              type="primary"
              onClick={() => {
                if (!labelResult || !order.data) return;
                const pkg = packages.data?.find(
                  (item) => item.packageNo === labelResult.packageNo,
                );
                if (pkg) {
                  printLabel(pkg, order.data, {
                    title: t('pack.title'),
                    order: t('common.order'),
                    customer: t('common.customer'),
                  });
                }
              }}
            >
              {t('pack.action.print')}
            </Button>
          </Space>
        }
      >
        {labelResult && (
          <Space direction="vertical" size="middle">
            <Typography.Text>
              {t('pack.col.packageNo')}: <Typography.Text code>{labelResult.packageNo}</Typography.Text>
            </Typography.Text>
            <Typography.Text>
              {t('pack.label.reprint')}: {labelResult.reprintCount}
            </Typography.Text>
            <Alert type="info" showIcon message={t('pack.label.printHint')} />
          </Space>
        )}
      </Modal>
    </Space>
  );
}
