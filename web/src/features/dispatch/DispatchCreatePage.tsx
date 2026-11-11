import { useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery } from '@tanstack/react-query';
import { collection, getDocs, query, where } from 'firebase/firestore';
import {
  Alert,
  Button,
  Card,
  DatePicker,
  Form,
  Input,
  Select,
  Space,
  Table,
  Tag,
  Typography,
  message,
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import type { Dayjs } from 'dayjs';
import { db } from '../../lib/firebase';
import { callFunction } from '../../lib/functions';
import { useI18n } from '../../i18n/LanguageProvider';
import { newIdempotencyKey } from '../../lib/format';

interface OrderOption {
  orderNo: string;
  customerName: string;
}

interface LabeledPackage {
  packageNo: string;
  status: string;
  note?: string;
}

interface CarrierOption {
  id: string;
  name: string;
}

interface FleetOption {
  id: string;
  carrierId: string;
  plateNo: string;
  driverName?: string;
}

interface FormValues {
  orderNo: string;
  carrierId?: string;
  fleetId?: string;
  pickupAt?: Dayjs;
  trackingNo?: string;
}

async function fetchPackedOrders(): Promise<OrderOption[]> {
  const snap = await getDocs(
    query(collection(db, 'orders'), where('status', '==', 'PACKED')),
  );
  return snap.docs.map((doc) => ({
    orderNo: doc.id,
    customerName: String(doc.get('customerName') ?? ''),
  }));
}

async function fetchLabeledPackages(orderNo: string): Promise<LabeledPackage[]> {
  const snap = await getDocs(
    query(
      collection(db, 'packages'),
      where('orderNo', '==', orderNo),
      where('status', '==', 'LABELED'),
    ),
  );
  return snap.docs
    .map((doc) => ({
      packageNo: doc.id,
      status: String(doc.get('status') ?? ''),
      note: (doc.get('note') as string | null) ?? undefined,
    }))
    .sort((a, b) => a.packageNo.localeCompare(b.packageNo));
}

async function fetchCarriers(): Promise<CarrierOption[]> {
  const snap = await getDocs(query(collection(db, 'carriers'), where('active', '==', true)));
  return snap.docs.map((doc) => ({
    id: doc.id,
    name: String(doc.get('name') ?? doc.id),
  }));
}

async function fetchFleets(): Promise<FleetOption[]> {
  const snap = await getDocs(query(collection(db, 'fleets'), where('active', '==', true)));
  return snap.docs.map((doc) => ({
    id: doc.id,
    carrierId: String(doc.get('carrierId') ?? ''),
    plateNo: String(doc.get('plateNo') ?? doc.id),
    driverName: (doc.get('driverName') as string | null) ?? undefined,
  }));
}

export function DispatchCreatePage() {
  const [params] = useSearchParams();
  const orderNoFromQuery = params.get('orderNo') ?? undefined;
  const { t } = useI18n();
  const navigate = useNavigate();
  const [form] = Form.useForm<FormValues>();
  const [actionError, setActionError] = useState<string | null>(null);
  const idempotencyKey = useRef(newIdempotencyKey('dispatch'));

  const watchedOrderNo = Form.useWatch('orderNo', form) ?? orderNoFromQuery ?? '';
  const watchedCarrierId = Form.useWatch('carrierId', form);

  const packedOrders = useQuery({
    queryKey: ['orders', 'PACKED'],
    queryFn: fetchPackedOrders,
  });

  const packages = useQuery({
    queryKey: ['packages', 'LABELED', watchedOrderNo],
    queryFn: () => fetchLabeledPackages(watchedOrderNo),
    enabled: Boolean(watchedOrderNo),
  });

  const carriers = useQuery({ queryKey: ['carriers'], queryFn: fetchCarriers });
  const fleets = useQuery({ queryKey: ['fleets'], queryFn: fetchFleets });

  const create = useMutation({
    mutationFn: (input: {
      orderNo: string;
      packageNos: string[];
      carrierId?: string;
      fleetId?: string;
      pickupAt?: string;
      trackingNo?: string;
      idempotencyKey: string;
    }) =>
      callFunction<typeof input, { dispatchNo: string; status: string; version: number }>(
        'createDispatch',
        input,
      ),
    onSuccess: (result) => {
      setActionError(null);
      message.success(t('dispatch.create.success'));
      navigate(`/coordinator/dispatch-orders/${result.dispatchNo}`);
    },
    onError: (error) =>
      setActionError(error instanceof Error ? error.message : t('dispatch.create.error')),
  });

  async function submit() {
    const values = await form.validateFields();
    const orderNo = values.orderNo;
    if (!orderNo) return;
    const packageNos = (packages.data ?? []).map((pkg) => pkg.packageNo);
    if (packageNos.length === 0) {
      setActionError(t('dispatch.create.noPackages'));
      return;
    }
    if (Boolean(values.carrierId) !== Boolean(values.fleetId)) {
      setActionError(t('dispatch.create.carrierPair'));
      return;
    }
    setActionError(null);
    create.mutate({
      orderNo,
      packageNos,
      ...(values.carrierId ? { carrierId: values.carrierId } : {}),
      ...(values.fleetId ? { fleetId: values.fleetId } : {}),
      ...(values.pickupAt ? { pickupAt: values.pickupAt.toISOString() } : {}),
      ...(values.trackingNo?.trim() ? { trackingNo: values.trackingNo.trim() } : {}),
      idempotencyKey: idempotencyKey.current,
    });
  }

  const packageColumns: ColumnsType<LabeledPackage> = [
    { title: t('pack.col.packageNo'), dataIndex: 'packageNo' },
    {
      title: t('dispatch.col.status'),
      dataIndex: 'status',
      render: (status: string) => <Tag color="green">{status}</Tag>,
    },
    {
      title: t('pack.col.note'),
      dataIndex: 'note',
      render: (note?: string) => note ?? t('common.dash'),
    },
  ];

  const availableFleets = (fleets.data ?? []).filter(
    (fleet) => !watchedCarrierId || fleet.carrierId === watchedCarrierId,
  );

  return (
    <Space direction="vertical" size="large" style={{ width: '100%' }}>
      <div>
        <Typography.Title level={3}>{t('dispatch.createTitle')}</Typography.Title>
        <Typography.Text type="secondary">{t('dispatch.create.subtitle')}</Typography.Text>
      </div>

      {actionError && (
        <Alert type="error" showIcon closable message={actionError} onClose={() => setActionError(null)} />
      )}

      <Card>
        <Form
          form={form}
          layout="vertical"
          initialValues={{ orderNo: orderNoFromQuery }}
          onValuesChange={(changed) => {
            if ('carrierId' in changed) form.setFieldValue('fleetId', undefined);
          }}
        >
          <Form.Item
            name="orderNo"
            label={t('dispatch.create.order')}
            rules={[{ required: true, message: t('dispatch.create.selectOrder') }]}
          >
            <Select
              placeholder={t('dispatch.create.selectOrder')}
              loading={packedOrders.isLoading}
              options={(packedOrders.data ?? []).map((order) => ({
                value: order.orderNo,
                label: `${order.orderNo} · ${order.customerName}`,
              }))}
            />
          </Form.Item>

          <Space size="large" wrap align="start">
            <Form.Item name="carrierId" label={t('dispatch.create.carrier')} style={{ minWidth: 220 }}>
              <Select
                allowClear
                placeholder={t('dispatch.create.selectCarrier')}
                options={(carriers.data ?? []).map((carrier) => ({
                  value: carrier.id,
                  label: carrier.name,
                }))}
              />
            </Form.Item>
            <Form.Item name="fleetId" label={t('dispatch.create.fleet')} style={{ minWidth: 220 }}>
              <Select
                allowClear
                disabled={!watchedCarrierId}
                placeholder={t('dispatch.create.selectFleet')}
                options={availableFleets.map((fleet) => ({
                  value: fleet.id,
                  label: `${fleet.plateNo}${fleet.driverName ? ` · ${fleet.driverName}` : ''}`,
                }))}
              />
            </Form.Item>
            <Form.Item name="pickupAt" label={t('dispatch.create.pickupAt')}>
              <DatePicker showTime style={{ width: 220 }} />
            </Form.Item>
            <Form.Item name="trackingNo" label={t('dispatch.create.trackingNo')}>
              <Input allowClear style={{ width: 220 }} />
            </Form.Item>
          </Space>

          <Button
            type="primary"
            loading={create.isPending}
            disabled={!watchedOrderNo || packages.isLoading}
            onClick={() => void submit()}
          >
            {t('dispatch.create.submit')}
          </Button>
        </Form>
      </Card>

      <Card title={t('dispatch.create.packages')}>
        <Space direction="vertical" size="middle" style={{ width: '100%' }}>
          <Typography.Text type="secondary">{t('dispatch.create.packagesHint')}</Typography.Text>
          {watchedOrderNo && !packages.isLoading && (packages.data ?? []).length === 0 && (
            <Alert type="warning" showIcon message={t('dispatch.create.noPackages')} />
          )}
          <Table
            rowKey="packageNo"
            size="small"
            columns={packageColumns}
            dataSource={packages.data ?? []}
            loading={packages.isLoading}
            pagination={false}
            locale={{ emptyText: t('dispatch.create.noPackages') }}
          />
        </Space>
      </Card>
    </Space>
  );
}
