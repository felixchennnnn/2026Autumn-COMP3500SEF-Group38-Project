import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { collection, getDocs, orderBy, query } from 'firebase/firestore';
import {
  Alert,
  Button,
  Card,
  Form,
  Input,
  InputNumber,
  Modal,
  Space,
  Switch,
  Table,
  Tabs,
  Tag,
  Typography,
  message,
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import type { LocationDoc, SkuDoc } from '@wms/shared';
import { db } from '../../lib/firebase';
import { callFunction } from '../../lib/functions';
import { useI18n } from '../../i18n/LanguageProvider';

async function fetchSkus(): Promise<SkuDoc[]> {
  const snap = await getDocs(query(collection(db, 'skus'), orderBy('skuId')));
  return snap.docs.map((doc) => ({
    skuId: doc.id,
    name: String(doc.get('name') ?? ''),
    barcode: (doc.get('barcode') as string | null) ?? undefined,
    uom: String(doc.get('uom') ?? 'EA'),
    weightKg: (doc.get('weightKg') as number | null) ?? undefined,
    lengthCm: (doc.get('lengthCm') as number | null) ?? undefined,
    widthCm: (doc.get('widthCm') as number | null) ?? undefined,
    heightCm: (doc.get('heightCm') as number | null) ?? undefined,
    reorderPoint: (doc.get('reorderPoint') as number | null) ?? undefined,
    active: Boolean(doc.get('active')),
    version: Number(doc.get('version') ?? 1),
  }));
}

async function fetchLocations(): Promise<LocationDoc[]> {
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

interface SkuFormValues {
  skuId: string;
  name: string;
  barcode?: string;
  uom: string;
  weightKg?: number;
  reorderPoint?: number;
  active: boolean;
}

interface LocationFormValues {
  locationCode: string;
  zone: string;
  aisle?: string;
  capacity?: number;
  active: boolean;
}

const zh = {
  title: '主檔管理',
  subtitle: 'SKU 與庫位主檔；所有寫入都走 Cloud Functions。',
  skuTab: 'SKU',
  locationTab: '庫位',
  addSku: '新增 SKU',
  addLocation: '新增庫位',
  edit: '編輯',
  search: '搜尋',
  active: '啟用',
  inactive: '停用',
  status: '狀態',
  actions: '操作',
  version: '版本',
  code: '代碼',
  name: '名稱',
  barcode: '條碼',
  uom: '單位',
  weight: '重量 (kg)',
  reorderPoint: '安全庫存',
  zone: '區域',
  aisle: '走道',
  capacity: '容量',
  save: '儲存',
  cancel: '取消',
  saved: '主檔已儲存',
  error: '操作失敗',
  empty: '沒有資料',
  toggleConfirm: '確定要變更啟用狀態？',
  toggleOn: '已啟用',
  toggleOff: '已停用',
};

const en: typeof zh = {
  title: 'Master Data',
  subtitle: 'SKU and location masters; all writes go through Cloud Functions.',
  skuTab: 'SKUs',
  locationTab: 'Locations',
  addSku: 'Add SKU',
  addLocation: 'Add Location',
  edit: 'Edit',
  search: 'Search',
  active: 'Active',
  inactive: 'Inactive',
  status: 'Status',
  actions: 'Actions',
  version: 'Version',
  code: 'Code',
  name: 'Name',
  barcode: 'Barcode',
  uom: 'UOM',
  weight: 'Weight (kg)',
  reorderPoint: 'Reorder point',
  zone: 'Zone',
  aisle: 'Aisle',
  capacity: 'Capacity',
  save: 'Save',
  cancel: 'Cancel',
  saved: 'Master data saved',
  error: 'Operation failed',
  empty: 'No data',
  toggleConfirm: 'Change active status?',
  toggleOn: 'Activated',
  toggleOff: 'Deactivated',
};

export function MasterDataPage() {
  const { language } = useI18n();
  const labels = language === 'zh' ? zh : en;
  const queryClient = useQueryClient();

  const [error, setError] = useState<string | null>(null);
  const [skuSearch, setSkuSearch] = useState('');
  const [locationSearch, setLocationSearch] = useState('');
  const [skuModalOpen, setSkuModalOpen] = useState(false);
  const [locationModalOpen, setLocationModalOpen] = useState(false);
  const [editingSku, setEditingSku] = useState<SkuDoc | null>(null);
  const [editingLocation, setEditingLocation] = useState<LocationDoc | null>(null);
  const [skuForm] = Form.useForm<SkuFormValues>();
  const [locationForm] = Form.useForm<LocationFormValues>();

  const skus = useQuery({ queryKey: ['skus'], queryFn: fetchSkus });
  const locations = useQuery({ queryKey: ['locations'], queryFn: fetchLocations });

  function invalidate() {
    void queryClient.invalidateQueries({ queryKey: ['skus'] });
    void queryClient.invalidateQueries({ queryKey: ['locations'] });
    void queryClient.invalidateQueries({ queryKey: ['inventory'] });
  }

  const upsertSku = useMutation({
    mutationFn: (values: SkuFormValues & { version?: number }) =>
      callFunction<typeof values, { skuId: string; version: number }>('upsertSku', values),
    onSuccess: () => {
      setError(null);
      setSkuModalOpen(false);
      setEditingSku(null);
      message.success(labels.saved);
      invalidate();
    },
    onError: (cause) =>
      setError(cause instanceof Error ? cause.message : labels.error),
  });

  const upsertLocation = useMutation({
    mutationFn: (values: LocationFormValues & { version?: number }) =>
      callFunction<typeof values, { locationCode: string; version: number }>(
        'upsertLocation',
        values,
      ),
    onSuccess: () => {
      setError(null);
      setLocationModalOpen(false);
      setEditingLocation(null);
      message.success(labels.saved);
      invalidate();
    },
    onError: (cause) =>
      setError(cause instanceof Error ? cause.message : labels.error),
  });

  function openSkuCreate() {
    setEditingSku(null);
    skuForm.resetFields();
    skuForm.setFieldsValue({ uom: 'EA', active: true });
    setSkuModalOpen(true);
  }

  function openSkuEdit(row: SkuDoc) {
    setEditingSku(row);
    skuForm.setFieldsValue({
      skuId: row.skuId,
      name: row.name,
      barcode: row.barcode,
      uom: row.uom,
      weightKg: row.weightKg,
      reorderPoint: row.reorderPoint,
      active: row.active,
    });
    setSkuModalOpen(true);
  }

  function openLocationCreate() {
    setEditingLocation(null);
    locationForm.resetFields();
    locationForm.setFieldsValue({ active: true });
    setLocationModalOpen(true);
  }

  function openLocationEdit(row: LocationDoc) {
    setEditingLocation(row);
    locationForm.setFieldsValue({
      locationCode: row.locationCode,
      zone: row.zone,
      aisle: row.aisle,
      capacity: row.capacity,
      active: row.active,
    });
    setLocationModalOpen(true);
  }

  const filteredSkus = useMemo(() => {
    const text = skuSearch.trim().toLowerCase();
    if (!text) return skus.data ?? [];
    return (skus.data ?? []).filter((row) =>
      `${row.skuId} ${row.name} ${row.barcode ?? ''}`.toLowerCase().includes(text),
    );
  }, [skus.data, skuSearch]);

  const filteredLocations = useMemo(() => {
    const text = locationSearch.trim().toLowerCase();
    if (!text) return locations.data ?? [];
    return (locations.data ?? []).filter((row) =>
      `${row.locationCode} ${row.zone} ${row.aisle ?? ''}`.toLowerCase().includes(text),
    );
  }, [locations.data, locationSearch]);

  const skuColumns: ColumnsType<SkuDoc> = [
    { title: 'SKU', dataIndex: 'skuId', width: 130 },
    { title: labels.name, dataIndex: 'name' },
    { title: labels.barcode, dataIndex: 'barcode', width: 150, render: (v?: string) => v ?? '—' },
    { title: labels.uom, dataIndex: 'uom', width: 80 },
    { title: labels.reorderPoint, dataIndex: 'reorderPoint', width: 110, render: (v?: number) => v ?? '—' },
    {
      title: labels.status,
      dataIndex: 'active',
      width: 100,
      render: (active: boolean) => (
        <Tag color={active ? 'green' : 'default'}>{active ? labels.active : labels.inactive}</Tag>
      ),
    },
    { title: labels.version, dataIndex: 'version', width: 80 },
    {
      title: labels.actions,
      key: 'actions',
      width: 220,
      render: (_, row) => (
        <Space>
          <Button size="small" onClick={() => openSkuEdit(row)}>
            {labels.edit}
          </Button>
          <Button
            size="small"
            danger={row.active}
            onClick={() => {
              Modal.confirm({
                title: labels.toggleConfirm,
                okText: labels.save,
                cancelText: labels.cancel,
                onOk: () =>
                  upsertSku.mutateAsync({
                    skuId: row.skuId,
                    name: row.name,
                    barcode: row.barcode,
                    uom: row.uom,
                    weightKg: row.weightKg,
                    reorderPoint: row.reorderPoint,
                    active: !row.active,
                    version: row.version,
                  }),
              });
            }}
          >
            {row.active ? labels.inactive : labels.active}
          </Button>
        </Space>
      ),
    },
  ];

  const locationColumns: ColumnsType<LocationDoc> = [
    { title: labels.code, dataIndex: 'locationCode', width: 140 },
    { title: labels.zone, dataIndex: 'zone', width: 110 },
    { title: labels.aisle, dataIndex: 'aisle', width: 100, render: (v?: string) => v ?? '—' },
    { title: labels.capacity, dataIndex: 'capacity', width: 100, render: (v?: number) => v ?? '—' },
    {
      title: labels.status,
      dataIndex: 'active',
      width: 100,
      render: (active: boolean) => (
        <Tag color={active ? 'green' : 'default'}>{active ? labels.active : labels.inactive}</Tag>
      ),
    },
    { title: labels.version, dataIndex: 'version', width: 80 },
    {
      title: labels.actions,
      key: 'actions',
      width: 220,
      render: (_, row) => (
        <Space>
          <Button size="small" onClick={() => openLocationEdit(row)}>
            {labels.edit}
          </Button>
          <Button
            size="small"
            danger={row.active}
            onClick={() => {
              Modal.confirm({
                title: labels.toggleConfirm,
                okText: labels.save,
                cancelText: labels.cancel,
                onOk: () =>
                  upsertLocation.mutateAsync({
                    locationCode: row.locationCode,
                    zone: row.zone,
                    aisle: row.aisle,
                    capacity: row.capacity,
                    active: !row.active,
                    version: row.version,
                  }),
              });
            }}
          >
            {row.active ? labels.inactive : labels.active}
          </Button>
        </Space>
      ),
    },
  ];

  const skuTab = (
    <Space direction="vertical" size="middle" style={{ width: '100%' }}>
      <Space wrap>
        <Input.Search
          allowClear
          placeholder={labels.search}
          style={{ width: 260 }}
          onChange={(event) => setSkuSearch(event.target.value)}
        />
        <Button type="primary" onClick={openSkuCreate}>
          {labels.addSku}
        </Button>
      </Space>
      <Table
        rowKey="skuId"
        size="small"
        columns={skuColumns}
        dataSource={filteredSkus}
        loading={skus.isLoading}
        pagination={{ pageSize: 10 }}
        locale={{ emptyText: labels.empty }}
      />
    </Space>
  );

  const locationTab = (
    <Space direction="vertical" size="middle" style={{ width: '100%' }}>
      <Space wrap>
        <Input.Search
          allowClear
          placeholder={labels.search}
          style={{ width: 260 }}
          onChange={(event) => setLocationSearch(event.target.value)}
        />
        <Button type="primary" onClick={openLocationCreate}>
          {labels.addLocation}
        </Button>
      </Space>
      <Table
        rowKey="locationCode"
        size="small"
        columns={locationColumns}
        dataSource={filteredLocations}
        loading={locations.isLoading}
        pagination={{ pageSize: 10 }}
        locale={{ emptyText: labels.empty }}
      />
    </Space>
  );

  return (
    <Space direction="vertical" size="large" style={{ width: '100%' }}>
      <div>
        <Typography.Title level={3}>{labels.title}</Typography.Title>
        <Typography.Text type="secondary">{labels.subtitle}</Typography.Text>
      </div>

      {error && (
        <Alert type="error" showIcon closable message={error} onClose={() => setError(null)} />
      )}

      <Card>
        <Tabs
          items={[
            { key: 'skus', label: labels.skuTab, children: skuTab },
            { key: 'locations', label: labels.locationTab, children: locationTab },
          ]}
        />
      </Card>

      <Modal
        title={editingSku ? `${labels.edit} · ${editingSku.skuId}` : labels.addSku}
        open={skuModalOpen}
        onCancel={() => setSkuModalOpen(false)}
        onOk={() => skuForm.submit()}
        okText={labels.save}
        cancelText={labels.cancel}
        confirmLoading={upsertSku.isPending}
      >
        <Form
          form={skuForm}
          layout="vertical"
          onFinish={(values) =>
            upsertSku.mutate({ ...values, version: editingSku?.version })
          }
        >
          <Form.Item name="skuId" label="SKU" rules={[{ required: true }]}>
            <Input disabled={Boolean(editingSku)} />
          </Form.Item>
          <Form.Item name="name" label={labels.name} rules={[{ required: true }]}>
            <Input />
          </Form.Item>
          <Form.Item name="barcode" label={labels.barcode}>
            <Input />
          </Form.Item>
          <Space size="middle" wrap>
            <Form.Item name="uom" label={labels.uom} rules={[{ required: true }]}>
              <Input style={{ width: 100 }} />
            </Form.Item>
            <Form.Item name="weightKg" label={labels.weight}>
              <InputNumber min={0.01} precision={2} style={{ width: 120 }} />
            </Form.Item>
            <Form.Item name="reorderPoint" label={labels.reorderPoint}>
              <InputNumber min={0} precision={0} style={{ width: 120 }} />
            </Form.Item>
            <Form.Item name="active" label={labels.status} valuePropName="checked">
              <Switch />
            </Form.Item>
          </Space>
        </Form>
      </Modal>

      <Modal
        title={
          editingLocation
            ? `${labels.edit} · ${editingLocation.locationCode}`
            : labels.addLocation
        }
        open={locationModalOpen}
        onCancel={() => setLocationModalOpen(false)}
        onOk={() => locationForm.submit()}
        okText={labels.save}
        cancelText={labels.cancel}
        confirmLoading={upsertLocation.isPending}
      >
        <Form
          form={locationForm}
          layout="vertical"
          onFinish={(values) =>
            upsertLocation.mutate({ ...values, version: editingLocation?.version })
          }
        >
          <Form.Item name="locationCode" label={labels.code} rules={[{ required: true }]}>
            <Input disabled={Boolean(editingLocation)} />
          </Form.Item>
          <Form.Item name="zone" label={labels.zone} rules={[{ required: true }]}>
            <Input />
          </Form.Item>
          <Space size="middle" wrap>
            <Form.Item name="aisle" label={labels.aisle}>
              <Input style={{ width: 120 }} />
            </Form.Item>
            <Form.Item name="capacity" label={labels.capacity}>
              <InputNumber min={1} precision={0} style={{ width: 140 }} />
            </Form.Item>
            <Form.Item name="active" label={labels.status} valuePropName="checked">
              <Switch />
            </Form.Item>
          </Space>
        </Form>
      </Modal>
    </Space>
  );
}
