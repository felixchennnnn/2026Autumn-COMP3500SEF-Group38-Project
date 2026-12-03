import { useMemo, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { collection, doc, getDoc, getDocs } from 'firebase/firestore';
import {
  Alert,
  Button,
  Card,
  Descriptions,
  Drawer,
  Form,
  Input,
  Space,
  Table,
  Tag,
  Timeline,
  Typography,
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import type {
  DispatchStatus,
  DispatchSummary,
  TrackingEventStatus,
} from '@wms/shared';
import { db } from '../../lib/firebase';
import { functionErrorMessage } from '../../lib/function-errors';
import { callFunction } from '../../lib/functions';
import { TrackingMap } from '../../components/TrackingMap';
import { useI18n } from '../../i18n/LanguageProvider';
import { statusLabel } from '../../i18n/statusLabels';
import { eventHexColor } from '../../lib/eventColors';
import { formatDateTime, toDate } from '../../lib/format';

interface SearchValues {
  dispatchNo?: string;
  orderNo?: string;
  trackingNo?: string;
}

/** AntD submits untouched fields as undefined/''; trim and send only filled ones. */
function cleanSearchValues(values: SearchValues): SearchValues {
  const entries = Object.entries(values)
    .filter(([, value]) => typeof value === 'string' && value.trim() !== '')
    .map(([key, value]) => [key, (value as string).trim()]);
  return Object.fromEntries(entries) as SearchValues;
}

interface TrackingDetail {
  dispatchNo: string;
  orderNo: string;
  status: DispatchStatus;
  carrierName?: string;
  plateNo?: string;
  trackingNo?: string;
  handedOverAt?: unknown;
}

interface DispatchPackageRow {
  packageNo: string;
  status: string;
}

interface TrackingEventRow {
  id: string;
  status: TrackingEventStatus;
  location?: string;
  lat?: number;
  lng?: number;
  description?: string;
  occurredAt: unknown;
  source: string;
}

async function fetchTrackingDetail(dispatchNo: string): Promise<TrackingDetail> {
  const snap = await getDoc(doc(db, 'dispatchOrders', dispatchNo));
  if (!snap.exists()) throw new Error('dispatch not found');
  return {
    dispatchNo: snap.id,
    orderNo: String(snap.get('orderNo') ?? ''),
    status: snap.get('status') as DispatchStatus,
    carrierName: (snap.get('carrierName') as string | null) ?? undefined,
    plateNo: (snap.get('plateNo') as string | null) ?? undefined,
    trackingNo: (snap.get('trackingNo') as string | null) ?? undefined,
    handedOverAt: snap.get('handedOverAt'),
  };
}

async function fetchPackages(dispatchNo: string): Promise<DispatchPackageRow[]> {
  const links = await getDocs(collection(db, 'dispatchOrders', dispatchNo, 'packages'));
  const rows: DispatchPackageRow[] = [];
  for (const link of links.docs) {
    const pkg = await getDoc(doc(db, 'packages', link.id));
    rows.push({
      packageNo: link.id,
      status: pkg.exists() ? String(pkg.get('status') ?? '') : '—',
    });
  }
  return rows.sort((a, b) => a.packageNo.localeCompare(b.packageNo));
}

async function fetchEvents(dispatchNo: string): Promise<TrackingEventRow[]> {
  const snap = await getDocs(collection(db, 'dispatchOrders', dispatchNo, 'trackingEvents'));
  return snap.docs
    .map((event) => ({
      id: event.id,
      status: event.get('status') as TrackingEventStatus,
      location: (event.get('location') as string | null) ?? undefined,
      lat: typeof event.get('lat') === 'number' ? (event.get('lat') as number) : undefined,
      lng: typeof event.get('lng') === 'number' ? (event.get('lng') as number) : undefined,
      description: (event.get('description') as string | null) ?? undefined,
      occurredAt: event.get('occurredAt'),
      source: String(event.get('source') ?? ''),
    }))
    .sort(
      (a, b) =>
        (toDate(a.occurredAt)?.getTime() ?? 0) - (toDate(b.occurredAt)?.getTime() ?? 0),
    );
}

export function TrackingPage() {
  const { t, language } = useI18n();
  const [form] = Form.useForm<SearchValues>();
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<DispatchSummary | null>(null);

  const search = useMutation({
    mutationFn: (values: SearchValues) =>
      callFunction<SearchValues, DispatchSummary[]>('searchDispatches', values),
    onError: (cause) => {
      setError(functionErrorMessage(cause, t));
    },
    onSuccess: () => setError(null),
  });

  const detail = useQuery({
    queryKey: ['trackingDetail', selected?.dispatchNo],
    queryFn: () => fetchTrackingDetail(selected!.dispatchNo),
    enabled: Boolean(selected),
  });

  const packages = useQuery({
    queryKey: ['trackingPackages', selected?.dispatchNo],
    queryFn: () => fetchPackages(selected!.dispatchNo),
    enabled: Boolean(selected),
  });

  const events = useQuery({
    queryKey: ['trackingEvents', selected?.dispatchNo],
    queryFn: () => fetchEvents(selected!.dispatchNo),
    enabled: Boolean(selected),
  });

  const columns: ColumnsType<DispatchSummary> = [
    { title: t('tracking.col.dispatch'), dataIndex: 'dispatchNo' },
    { title: t('tracking.col.order'), dataIndex: 'orderNo' },
    {
      title: t('tracking.col.status'),
      dataIndex: 'status',
      render: (status: string) => <Tag>{statusLabel(language, status)}</Tag>,
    },
    { title: t('tracking.col.carrier'), dataIndex: 'carrierName', render: (value) => value ?? t('common.dash') },
    { title: t('tracking.col.plate'), dataIndex: 'plateNo', render: (value) => value ?? t('common.dash') },
    { title: t('tracking.col.tracking'), dataIndex: 'trackingNo', render: (value) => value ?? t('common.dash') },
    {
      title: t('tracking.col.handedOverAt'),
      dataIndex: 'handedOverAt',
      render: (value: unknown) => formatDateTime(value, language),
    },
    {
      title: t('common.actions'),
      key: 'actions',
      width: 110,
      render: (_, row) => (
        <Button size="small" onClick={() => setSelected(row)}>
          {t('tracking.action.detail')}
        </Button>
      ),
    },
  ];

  const packageColumns: ColumnsType<DispatchPackageRow> = [
    { title: t('dispatch.detail.packageNo'), dataIndex: 'packageNo' },
    {
      title: t('dispatch.detail.packageStatus'),
      dataIndex: 'status',
      render: (status: string) => <Tag>{statusLabel(language, status)}</Tag>,
    },
  ];

  const mapPoints = useMemo(
    () =>
      (events.data ?? [])
        .filter(
          (event): event is TrackingEventRow & { lat: number; lng: number } =>
            typeof event.lat === 'number' && typeof event.lng === 'number',
        )
        .map((event) => ({
          lat: event.lat,
          lng: event.lng,
          title: `${statusLabel(language, event.status)}${event.location ? ` · ${event.location}` : ''}`,
          description: event.description,
          timeText: formatDateTime(event.occurredAt, language),
          source: event.source,
          color: eventHexColor(event.status),
        })),
    [events.data, language],
  );

  const timelineItems = (events.data ?? []).map((event) => ({
    color: event.status === 'DELIVERED' ? 'green' : event.status === 'EXCEPTION' ? 'red' : 'blue',
    children: (
      <Space direction="vertical" size={0}>
        <Typography.Text strong>
          {statusLabel(language, event.status)}
          {event.location ? ` · ${event.location}` : ''}
        </Typography.Text>
        {event.description && <Typography.Text>{event.description}</Typography.Text>}
        <Typography.Text type="secondary">
          {formatDateTime(event.occurredAt, language)} · {event.source}
        </Typography.Text>
      </Space>
    ),
  }));

  return (
    <Space direction="vertical" size="large" style={{ width: '100%' }}>
      <div>
        <Typography.Title level={3}>{t('tracking.title')}</Typography.Title>
        <Typography.Text type="secondary">{t('tracking.subtitle')}</Typography.Text>
      </div>

      <Card>
        <Form
          form={form}
          layout="inline"
          onFinish={(values) => {
            const cleaned = cleanSearchValues(values);
            if (!cleaned.dispatchNo && !cleaned.orderNo && !cleaned.trackingNo) {
              setError(t('tracking.error.empty'));
              return;
            }
            search.mutate(cleaned);
          }}
          style={{ gap: 12, flexWrap: 'wrap' }}
        >
          <Form.Item name="dispatchNo">
            <Input placeholder={t('tracking.placeholder.dispatch')} allowClear />
          </Form.Item>
          <Form.Item name="orderNo">
            <Input placeholder={t('tracking.placeholder.order')} allowClear />
          </Form.Item>
          <Form.Item name="trackingNo">
            <Input placeholder={t('tracking.placeholder.tracking')} allowClear />
          </Form.Item>
          <Button type="primary" htmlType="submit" loading={search.isPending}>
            {t('tracking.search')}
          </Button>
        </Form>
      </Card>

      {error && <Alert type="error" showIcon message={error} />}

      <Card>
        <Table
          rowKey="dispatchNo"
          columns={columns}
          dataSource={search.data ?? []}
          pagination={false}
          locale={{
            emptyText: search.isSuccess ? t('tracking.empty.none') : t('tracking.empty.initial'),
          }}
        />
      </Card>

      <Drawer
        title={`${t('tracking.detail.title')} · ${selected?.dispatchNo ?? ''}`}
        width={720}
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        destroyOnClose
      >
        <Space direction="vertical" size="large" style={{ width: '100%' }}>
          {detail.error && (
            <Alert
              type="error"
              showIcon
              message={t('tracking.detail.loadError')}
              description={detail.error instanceof Error ? detail.error.message : undefined}
            />
          )}
          {detail.data && (
            <Descriptions column={2} size="small" bordered>
              <Descriptions.Item label={t('tracking.detail.dispatch')}>
                {detail.data.dispatchNo}
              </Descriptions.Item>
              <Descriptions.Item label={t('tracking.detail.order')}>
                {detail.data.orderNo}
              </Descriptions.Item>
              <Descriptions.Item label={t('common.status')}>
                <Tag>{statusLabel(language, detail.data.status)}</Tag>
              </Descriptions.Item>
              <Descriptions.Item label={t('tracking.detail.carrier')}>
                {detail.data.carrierName ?? t('common.dash')}
              </Descriptions.Item>
              <Descriptions.Item label={t('tracking.detail.plate')}>
                {detail.data.plateNo ?? t('common.dash')}
              </Descriptions.Item>
              <Descriptions.Item label={t('tracking.detail.trackingNo')}>
                {detail.data.trackingNo ?? t('common.dash')}
              </Descriptions.Item>
              <Descriptions.Item label={t('tracking.detail.handedOverAt')} span={2}>
                {formatDateTime(detail.data.handedOverAt, language)}
              </Descriptions.Item>
            </Descriptions>
          )}

          <div>
            <Typography.Title level={5}>{t('tracking.detail.packages')}</Typography.Title>
            <Table
              rowKey="packageNo"
              size="small"
              columns={packageColumns}
              dataSource={packages.data ?? []}
              loading={packages.isLoading}
              pagination={false}
              locale={{ emptyText: t('dispatch.detail.noPackages') }}
            />
          </div>

          <div>
            <Typography.Title level={5}>{t('tracking.detail.timeline')}</Typography.Title>
            {timelineItems.length > 0 ? (
              <Timeline items={timelineItems} />
            ) : (
              <Typography.Text type="secondary">
                {t('tracking.detail.timelineEmpty')}
              </Typography.Text>
            )}
          </div>

          <div>
            <Typography.Title level={5}>{t('tracking.map.title')}</Typography.Title>
            <TrackingMap points={mapPoints} />
          </div>
        </Space>
      </Drawer>
    </Space>
  );
}
