import { useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  collection,
  doc,
  getDoc,
  getDocs,
} from 'firebase/firestore';
import {
  Alert,
  Button,
  Card,
  Checkbox,
  DatePicker,
  Descriptions,
  Form,
  Input,
  Modal,
  Select,
  Space,
  Table,
  Tag,
  Timeline,
  Typography,
  message,
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import type { Dayjs } from 'dayjs';
import dayjs from 'dayjs';
import type { DispatchStatus, TrackingEventStatus } from '@wms/shared';
import { TRACKING_EVENT_STATUSES } from '@wms/shared';
import { db } from '../../lib/firebase';
import { callFunction } from '../../lib/functions';
import { useAuth } from '../auth/AuthProvider';
import { useI18n } from '../../i18n/LanguageProvider';
import { statusLabel } from '../../i18n/statusLabels';
import { formatDateTime, newIdempotencyKey, toDate } from '../../lib/format';

interface DispatchInfo {
  dispatchNo: string;
  orderNo: string;
  status: DispatchStatus;
  carrierId?: string;
  carrierName?: string;
  fleetId?: string;
  plateNo?: string;
  pickupAt?: unknown;
  trackingNo?: string;
  handedOverAt?: unknown;
  version: number;
}

interface DispatchPackageRow {
  packageNo: string;
  status: string;
  totalQty: number;
  items: { skuId: string; qty: number }[];
}

interface ReturnInfo {
  returnNo: string;
  locationCode: string;
  reason: string;
  note?: string;
  items: { skuId: string; qty: number }[];
  returnedAt?: unknown;
}

interface LocationOption {
  value: string;
  label: string;
}

interface TrackingEventRow {
  id: string;
  status: TrackingEventStatus;
  location?: string;
  description?: string;
  occurredAt: unknown;
  source: string;
}

interface HandoverInfo {
  receiverName: string;
  note?: string;
  handoverAt: unknown;
  hasDiscrepancy: boolean;
  discrepancyNote?: string;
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

async function fetchDispatch(dispatchNo: string): Promise<DispatchInfo> {
  const snap = await getDoc(doc(db, 'dispatchOrders', dispatchNo));
  if (!snap.exists()) throw new Error('dispatch not found');
  return {
    dispatchNo: snap.id,
    orderNo: String(snap.get('orderNo') ?? ''),
    status: snap.get('status') as DispatchStatus,
    carrierId: (snap.get('carrierId') as string | null) ?? undefined,
    carrierName: (snap.get('carrierName') as string | null) ?? undefined,
    fleetId: (snap.get('fleetId') as string | null) ?? undefined,
    plateNo: (snap.get('plateNo') as string | null) ?? undefined,
    pickupAt: snap.get('pickupAt'),
    trackingNo: (snap.get('trackingNo') as string | null) ?? undefined,
    handedOverAt: snap.get('handedOverAt'),
    version: Number(snap.get('version') ?? 1),
  };
}

async function fetchDispatchPackages(dispatchNo: string): Promise<DispatchPackageRow[]> {
  const links = await getDocs(collection(db, 'dispatchOrders', dispatchNo, 'packages'));
  const rows: DispatchPackageRow[] = [];
  for (const link of links.docs) {
    const pkg = await getDoc(doc(db, 'packages', link.id));
    const itemSnap = await getDocs(collection(db, 'packages', link.id, 'items'));
    const items = itemSnap.docs.map((item) => ({
      skuId: String(item.get('orderItemId') ?? item.id),
      qty: Number(item.get('qty') ?? 0),
    }));
    rows.push({
      packageNo: link.id,
      status: pkg.exists() ? String(pkg.get('status') ?? '') : '—',
      totalQty: items.reduce((sum, item) => sum + item.qty, 0),
      items,
    });
  }
  return rows.sort((a, b) => a.packageNo.localeCompare(b.packageNo));
}

async function fetchReturn(dispatchNo: string): Promise<ReturnInfo | null> {
  const snap = await getDoc(doc(db, 'returns', dispatchNo));
  if (!snap.exists()) return null;
  return {
    returnNo: String(snap.get('returnNo') ?? dispatchNo),
    locationCode: String(snap.get('locationCode') ?? ''),
    reason: String(snap.get('reason') ?? ''),
    note: (snap.get('note') as string | null) ?? undefined,
    items: Array.isArray(snap.get('items'))
      ? (snap.get('items') as { skuId: string; qty: number }[])
      : [],
    returnedAt: snap.get('returnedAt'),
  };
}

async function fetchReturnLocations(): Promise<LocationOption[]> {
  const snap = await getDocs(collection(db, 'locations'));
  return snap.docs
    .filter((item) => item.get('active') === true && item.id !== 'RECEIVING')
    .map((item) => ({
      value: item.id,
      label: `${item.id} · ${String(item.get('zone') ?? '')}`,
    }))
    .sort((a, b) => a.value.localeCompare(b.value));
}

async function fetchTrackingEvents(dispatchNo: string): Promise<TrackingEventRow[]> {
  const snap = await getDocs(
    collection(db, 'dispatchOrders', dispatchNo, 'trackingEvents'),
  );
  return snap.docs
    .map((event) => ({
      id: event.id,
      status: event.get('status') as TrackingEventStatus,
      location: (event.get('location') as string | null) ?? undefined,
      description: (event.get('description') as string | null) ?? undefined,
      occurredAt: event.get('occurredAt'),
      source: String(event.get('source') ?? ''),
    }))
    .sort(
      (a, b) =>
        (toDate(a.occurredAt)?.getTime() ?? 0) - (toDate(b.occurredAt)?.getTime() ?? 0),
    );
}

async function fetchHandover(dispatchNo: string): Promise<HandoverInfo | null> {
  const snap = await getDoc(doc(db, 'cargoHandovers', dispatchNo));
  if (!snap.exists()) return null;
  return {
    receiverName: String(snap.get('receiverName') ?? ''),
    note: (snap.get('note') as string | null) ?? undefined,
    handoverAt: snap.get('handoverAt'),
    hasDiscrepancy: Boolean(snap.get('hasDiscrepancy')),
    discrepancyNote: (snap.get('discrepancyNote') as string | null) ?? undefined,
  };
}

async function fetchCarriers(): Promise<CarrierOption[]> {
  const snap = await getDocs(collection(db, 'carriers'));
  return snap.docs
    .filter((item) => item.get('active') === true)
    .map((item) => ({ id: item.id, name: String(item.get('name') ?? item.id) }));
}

async function fetchFleets(): Promise<FleetOption[]> {
  const snap = await getDocs(collection(db, 'fleets'));
  return snap.docs
    .filter((item) => item.get('active') === true)
    .map((item) => ({
      id: item.id,
      carrierId: String(item.get('carrierId') ?? ''),
      plateNo: String(item.get('plateNo') ?? item.id),
      driverName: (item.get('driverName') as string | null) ?? undefined,
    }));
}

interface AssignValues {
  carrierId: string;
  fleetId: string;
  pickupAt?: Dayjs;
}

interface HandoverValues {
  receiverName: string;
  note?: string;
  hasDiscrepancy?: boolean;
  discrepancyNote?: string;
}

interface EventValues {
  status: TrackingEventStatus;
  location?: string;
  description?: string;
  occurredAt: Dayjs;
}

export function DispatchDetailPage() {
  const { dispatchNo } = useParams<{ dispatchNo: string }>();
  const { t, language } = useI18n();
  const { role } = useAuth();
  const queryClient = useQueryClient();
  const [actionError, setActionError] = useState<string | null>(null);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [assignForm] = Form.useForm<AssignValues>();
  const [handoverForm] = Form.useForm<HandoverValues>();
  const [eventForm] = Form.useForm<EventValues>();
  const [cancelForm] = Form.useForm<{ reason: string }>();
  const [returnForm] = Form.useForm<{ locationCode: string; reason: string; note?: string }>();
  const handoverIdempotencyKey = useRef(newIdempotencyKey('handover'));

  const isCoordinator = role === 'LOGISTICS_COORDINATOR';
  const isManager = role === 'WAREHOUSE_MANAGER';

  const dispatch = useQuery({
    queryKey: ['dispatch', dispatchNo],
    queryFn: () => fetchDispatch(dispatchNo!),
    enabled: Boolean(dispatchNo),
  });

  const packages = useQuery({
    queryKey: ['dispatchPackages', dispatchNo],
    queryFn: () => fetchDispatchPackages(dispatchNo!),
    enabled: Boolean(dispatchNo),
  });

  const events = useQuery({
    queryKey: ['dispatchTrackingEvents', dispatchNo],
    queryFn: () => fetchTrackingEvents(dispatchNo!),
    enabled: Boolean(dispatchNo),
  });

  const handover = useQuery({
    queryKey: ['dispatchHandover', dispatchNo],
    queryFn: () => fetchHandover(dispatchNo!),
    enabled: Boolean(dispatchNo),
  });

  const returnInfo = useQuery({
    queryKey: ['dispatchReturn', dispatchNo],
    queryFn: () => fetchReturn(dispatchNo!),
    enabled: Boolean(dispatchNo),
  });

  const returnLocations = useQuery({
    queryKey: ['returnLocations'],
    queryFn: fetchReturnLocations,
    enabled: isManager,
  });

  const carriers = useQuery({
    queryKey: ['carriers'],
    queryFn: fetchCarriers,
    enabled: isCoordinator,
  });

  const fleets = useQuery({
    queryKey: ['fleets'],
    queryFn: fetchFleets,
    enabled: isCoordinator,
  });

  function invalidateAll() {
    void queryClient.invalidateQueries({ queryKey: ['dispatch', dispatchNo] });
    void queryClient.invalidateQueries({ queryKey: ['dispatchPackages', dispatchNo] });
    void queryClient.invalidateQueries({ queryKey: ['dispatchTrackingEvents', dispatchNo] });
    void queryClient.invalidateQueries({ queryKey: ['dispatchHandover', dispatchNo] });
    void queryClient.invalidateQueries({ queryKey: ['dispatchReturn', dispatchNo] });
    void queryClient.invalidateQueries({ queryKey: ['dispatches'] });
    void queryClient.invalidateQueries({ queryKey: ['inventory'] });
    void queryClient.invalidateQueries({ queryKey: ['reservations'] });
  }

  const assign = useMutation({
    mutationFn: (input: {
      dispatchNo: string;
      carrierId: string;
      fleetId: string;
      pickupAt?: string;
      version: number;
    }) =>
      callFunction<typeof input, { dispatchNo: string; status: string; version: number }>(
        'assignCarrierFleet',
        input,
      ),
    onSuccess: () => {
      setActionError(null);
      message.success(t('dispatch.detail.assignSuccess'));
      invalidateAll();
    },
    onError: (error) =>
      setActionError(error instanceof Error ? error.message : t('dispatch.detail.loadError')),
  });

  const handoverMutation = useMutation({
    mutationFn: (input: {
      dispatchNo: string;
      receiverName: string;
      note?: string;
      hasDiscrepancy?: boolean;
      discrepancyNote?: string;
      version: number;
      idempotencyKey: string;
    }) =>
      callFunction<typeof input, { dispatchNo: string; status: string; orderStatus: string }>(
        'confirmHandover',
        input,
      ),
    onSuccess: () => {
      setActionError(null);
      message.success(t('dispatch.detail.handoverSuccess'));
      handoverForm.resetFields();
      invalidateAll();
    },
    onError: (error) =>
      setActionError(error instanceof Error ? error.message : t('dispatch.detail.loadError')),
  });

  const addEvent = useMutation({
    mutationFn: (input: {
      dispatchNo: string;
      status: TrackingEventStatus;
      location?: string;
      description?: string;
      occurredAt: string;
    }) =>
      callFunction<typeof input, { dispatchNo: string; status: string }>(
        'addTrackingEvent',
        input,
      ),
    onSuccess: () => {
      setActionError(null);
      message.success(t('dispatch.detail.addEventSuccess'));
      eventForm.resetFields();
      invalidateAll();
    },
    onError: (error) =>
      setActionError(error instanceof Error ? error.message : t('dispatch.detail.loadError')),
  });

  const cancelMutation = useMutation({
    mutationFn: (input: { dispatchNo: string; version: number; reason: string }) =>
      callFunction<typeof input, { dispatchNo: string; status: string }>(
        'cancelDispatch',
        input,
      ),
    onSuccess: () => {
      setActionError(null);
      setCancelOpen(false);
      cancelForm.resetFields();
      message.success(t('dispatch.cancel.success'));
      invalidateAll();
    },
    onError: (error) =>
      setActionError(error instanceof Error ? error.message : t('dispatch.cancel.error')),
  });

  const returnMutation = useMutation({
    mutationFn: (input: {
      dispatchNo: string;
      locationCode: string;
      reason: string;
      note?: string;
    }) =>
      callFunction<typeof input, { dispatchNo: string; status: string }>('createReturn', input),
    onSuccess: () => {
      setActionError(null);
      returnForm.resetFields();
      message.success(t('dispatch.return.success'));
      invalidateAll();
    },
    onError: (error) =>
      setActionError(error instanceof Error ? error.message : t('dispatch.return.error')),
  });

  async function submitAssign() {
    if (!dispatch.data) return;
    let values: AssignValues;
    try {
      values = await assignForm.validateFields();
    } catch {
      return;
    }
    assign.mutate({
      dispatchNo: dispatch.data.dispatchNo,
      carrierId: values.carrierId,
      fleetId: values.fleetId,
      ...(values.pickupAt ? { pickupAt: values.pickupAt.toISOString() } : {}),
      version: dispatch.data.version,
    });
  }

  async function submitHandover() {
    if (!dispatch.data) return;
    let values: HandoverValues;
    try {
      values = await handoverForm.validateFields();
    } catch {
      return;
    }
    handoverMutation.mutate({
      dispatchNo: dispatch.data.dispatchNo,
      receiverName: values.receiverName.trim(),
      ...(values.note?.trim() ? { note: values.note.trim() } : {}),
      hasDiscrepancy: Boolean(values.hasDiscrepancy),
      ...(values.hasDiscrepancy && values.discrepancyNote?.trim()
        ? { discrepancyNote: values.discrepancyNote.trim() }
        : {}),
      version: dispatch.data.version,
      idempotencyKey: handoverIdempotencyKey.current,
    });
  }

  async function submitEvent() {
    if (!dispatch.data) return;
    let values: EventValues;
    try {
      values = await eventForm.validateFields();
    } catch {
      return;
    }
    addEvent.mutate({
      dispatchNo: dispatch.data.dispatchNo,
      status: values.status,
      ...(values.location?.trim() ? { location: values.location.trim() } : {}),
      ...(values.description?.trim() ? { description: values.description.trim() } : {}),
      occurredAt: values.occurredAt.toISOString(),
    });
  }

  const packageColumns: ColumnsType<DispatchPackageRow> = [
    { title: t('dispatch.detail.packageNo'), dataIndex: 'packageNo', width: 180 },
    {
      title: t('dispatch.detail.packageStatus'),
      dataIndex: 'status',
      width: 140,
      render: (status: string) => <Tag>{statusLabel(language, status)}</Tag>,
    },
    { title: t('dispatch.detail.packageQty'), dataIndex: 'totalQty', width: 100 },
    {
      title: t('dispatch.detail.packageItems'),
      dataIndex: 'items',
      render: (items: DispatchPackageRow['items']) =>
        items.length > 0
          ? items.map((item) => `${item.skuId} × ${item.qty}`).join(', ')
          : '—',
    },
  ];

  const watchedCarrierId = Form.useWatch('carrierId', assignForm);
  const hasDiscrepancy = Form.useWatch('hasDiscrepancy', handoverForm);
  const availableFleets = (fleets.data ?? []).filter(
    (fleet) => !watchedCarrierId || fleet.carrierId === watchedCarrierId,
  );

  if (!dispatchNo) {
    return <Alert type="error" showIcon message={t('dispatch.detail.notFound')} />;
  }

  const info = dispatch.data;
  const loadError = dispatch.error;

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
        <Typography.Title level={3}>
          {t('dispatch.detailTitle')} <Typography.Text code>{dispatchNo}</Typography.Text>
        </Typography.Title>
        <Typography.Text type="secondary">{t('dispatch.detail.subtitle')}</Typography.Text>
      </div>

      {actionError && (
        <Alert type="error" showIcon closable message={actionError} onClose={() => setActionError(null)} />
      )}
      {loadError && (
        <Alert
          type="error"
          showIcon
          message={t('dispatch.detail.loadError')}
          description={loadError instanceof Error ? loadError.message : undefined}
        />
      )}

      {info && (
        <Card
          title={t('dispatch.detail.overviewTitle')}
          extra={
            (isCoordinator || isManager) &&
            (info.status === 'CREATED' || info.status === 'ASSIGNED') ? (
              <Button danger onClick={() => setCancelOpen(true)}>
                {t('dispatch.action.cancel')}
              </Button>
            ) : null
          }
        >
          <Descriptions column={2} size="small">
            <Descriptions.Item label={t('dispatch.col.dispatchNo')}>{info.dispatchNo}</Descriptions.Item>
            <Descriptions.Item label={t('dispatch.col.orderNo')}>{info.orderNo}</Descriptions.Item>
            <Descriptions.Item label={t('common.status')}>
              <Tag>{statusLabel(language, info.status)}</Tag>
            </Descriptions.Item>
            <Descriptions.Item label={t('dispatch.detail.version')}>{info.version}</Descriptions.Item>
            <Descriptions.Item label={t('dispatch.detail.carrier')}>
              {info.carrierName ?? t('common.dash')}
            </Descriptions.Item>
            <Descriptions.Item label={t('dispatch.detail.plate')}>
              {info.plateNo ?? t('common.dash')}
            </Descriptions.Item>
            <Descriptions.Item label={t('dispatch.detail.pickupAt')}>
              {formatDateTime(info.pickupAt, language)}
            </Descriptions.Item>
            <Descriptions.Item label={t('dispatch.detail.trackingNo')}>
              {info.trackingNo ?? t('common.dash')}
            </Descriptions.Item>
            <Descriptions.Item label={t('dispatch.detail.handedOverAt')}>
              {formatDateTime(info.handedOverAt, language)}
            </Descriptions.Item>
          </Descriptions>
        </Card>
      )}

      <Card title={t('dispatch.detail.packages')}>
        <Table
          rowKey="packageNo"
          size="small"
          columns={packageColumns}
          dataSource={packages.data ?? []}
          loading={packages.isLoading}
          pagination={false}
          locale={{ emptyText: t('dispatch.detail.noPackages') }}
        />
      </Card>

      {isCoordinator && info && (info.status === 'CREATED' || info.status === 'ASSIGNED') && (
        <Card title={t('dispatch.detail.assignTitle')}>
          <Form
            form={assignForm}
            layout="inline"
            initialValues={{
              carrierId: info.carrierId,
              fleetId: info.fleetId,
              pickupAt: toDate(info.pickupAt) ? dayjs(toDate(info.pickupAt)!) : undefined,
            }}
            onValuesChange={(changed) => {
              if ('carrierId' in changed) assignForm.setFieldValue('fleetId', undefined);
            }}
          >
            <Form.Item
              name="carrierId"
              label={t('dispatch.create.carrier')}
              rules={[{ required: true }]}
            >
              <Select
                style={{ minWidth: 200 }}
                options={(carriers.data ?? []).map((carrier) => ({
                  value: carrier.id,
                  label: carrier.name,
                }))}
              />
            </Form.Item>
            <Form.Item
              name="fleetId"
              label={t('dispatch.create.fleet')}
              rules={[{ required: true }]}
            >
              <Select
                style={{ minWidth: 200 }}
                disabled={!watchedCarrierId}
                options={availableFleets.map((fleet) => ({
                  value: fleet.id,
                  label: `${fleet.plateNo}${fleet.driverName ? ` · ${fleet.driverName}` : ''}`,
                }))}
              />
            </Form.Item>
            <Form.Item name="pickupAt" label={t('dispatch.create.pickupAt')}>
              <DatePicker showTime />
            </Form.Item>
            <Button type="primary" loading={assign.isPending} onClick={submitAssign}>
              {t('dispatch.detail.assignSubmit')}
            </Button>
          </Form>
        </Card>
      )}

      {isCoordinator && info?.status === 'ASSIGNED' && (
        <Card title={t('dispatch.detail.handoverTitle')}>
          <Form form={handoverForm} layout="vertical">
            <Space size="large" wrap align="start">
              <Form.Item
                name="receiverName"
                label={t('dispatch.detail.receiver')}
                rules={[{ required: true }]}
                style={{ minWidth: 220 }}
              >
                <Input />
              </Form.Item>
              <Form.Item name="hasDiscrepancy" valuePropName="checked">
                <Checkbox>{t('dispatch.detail.hasDiscrepancy')}</Checkbox>
              </Form.Item>
            </Space>
            <Form.Item name="note" label={t('dispatch.detail.handoverNote')}>
              <Input.TextArea rows={2} maxLength={1000} />
            </Form.Item>
            {hasDiscrepancy && (
              <Form.Item
                name="discrepancyNote"
                label={t('dispatch.detail.discrepancyNote')}
                rules={[{ required: true }]}
              >
                <Input.TextArea rows={2} maxLength={1000} />
              </Form.Item>
            )}
            <Button
              type="primary"
              danger
              loading={handoverMutation.isPending}
              onClick={submitHandover}
            >
              {t('dispatch.detail.handoverSubmit')}
            </Button>
          </Form>
        </Card>
      )}

      {handover.data && (
        <Card title={t('dispatch.detail.handoverInfo')}>
          <Descriptions column={2} size="small">
            <Descriptions.Item label={t('dispatch.detail.receiver')}>
              {handover.data.receiverName}
            </Descriptions.Item>
            <Descriptions.Item label={t('dispatch.detail.handedOverAt')}>
              {formatDateTime(handover.data.handoverAt, language)}
            </Descriptions.Item>
            <Descriptions.Item label={t('dispatch.detail.hasDiscrepancy')}>
              {handover.data.hasDiscrepancy ? t('common.yes') : t('common.no')}
            </Descriptions.Item>
            <Descriptions.Item label={t('dispatch.detail.discrepancyNote')}>
              {handover.data.discrepancyNote ?? t('common.dash')}
            </Descriptions.Item>
            <Descriptions.Item label={t('dispatch.detail.handoverNote')} span={2}>
              {handover.data.note ?? t('common.dash')}
            </Descriptions.Item>
          </Descriptions>
        </Card>
      )}

      {isManager &&
        info &&
        !returnInfo.data &&
        ['HANDED_OVER', 'IN_TRANSIT', 'DELIVERED', 'EXCEPTION'].includes(info.status) && (
          <Card title={t('dispatch.return.title')}>
            <Form
              form={returnForm}
              layout="vertical"
              onFinish={(values) =>
                returnMutation.mutate({
                  dispatchNo: info.dispatchNo,
                  locationCode: values.locationCode,
                  reason: values.reason.trim(),
                  ...(values.note?.trim() ? { note: values.note.trim() } : {}),
                })
              }
            >
              <Typography.Paragraph type="secondary">
                {t('dispatch.return.hint')}
              </Typography.Paragraph>
              <Space size="large" wrap align="start">
                <Form.Item
                  name="locationCode"
                  label={t('dispatch.return.location')}
                  rules={[{ required: true }]}
                  style={{ minWidth: 240 }}
                >
                  <Select
                    showSearch
                    optionFilterProp="label"
                    options={returnLocations.data ?? []}
                  />
                </Form.Item>
                <Form.Item
                  name="reason"
                  label={t('dispatch.return.reason')}
                  rules={[{ required: true }]}
                  style={{ minWidth: 320 }}
                >
                  <Input />
                </Form.Item>
              </Space>
              <Form.Item name="note" label={t('dispatch.return.note')}>
                <Input.TextArea rows={2} maxLength={500} />
              </Form.Item>
              <Button type="primary" danger loading={returnMutation.isPending} htmlType="submit">
                {t('dispatch.return.submit')}
              </Button>
            </Form>
          </Card>
        )}

      {returnInfo.data && (
        <Card title={t('dispatch.return.infoTitle')}>
          <Descriptions column={2} size="small">
            <Descriptions.Item label={t('dispatch.return.location')}>
              {returnInfo.data.locationCode}
            </Descriptions.Item>
            <Descriptions.Item label={t('dispatch.return.returnedAt')}>
              {formatDateTime(returnInfo.data.returnedAt, language)}
            </Descriptions.Item>
            <Descriptions.Item label={t('dispatch.return.reason')}>
              {returnInfo.data.reason}
            </Descriptions.Item>
            <Descriptions.Item label={t('dispatch.return.items')}>
              {returnInfo.data.items.length > 0
                ? returnInfo.data.items.map((item) => `${item.skuId} × ${item.qty}`).join(', ')
                : t('common.dash')}
            </Descriptions.Item>
            <Descriptions.Item label={t('dispatch.return.note')} span={2}>
              {returnInfo.data.note ?? t('common.dash')}
            </Descriptions.Item>
          </Descriptions>
        </Card>
      )}

      <Card title={t('dispatch.detail.timelineTitle')}>
        {timelineItems.length > 0 ? (
          <Timeline items={timelineItems} />
        ) : (
          <Typography.Text type="secondary">{t('dispatch.detail.timelineEmpty')}</Typography.Text>
        )}
      </Card>

      {isManager && info && !['CREATED', 'ASSIGNED'].includes(info.status) && (
        <Card title={t('dispatch.detail.addEventTitle')}>
          <Form
            form={eventForm}
            layout="inline"
            initialValues={{ occurredAt: dayjs() }}
          >
            <Form.Item name="status" label={t('dispatch.detail.eventStatus')} rules={[{ required: true }]}>
              <Select
                style={{ minWidth: 160 }}
                options={TRACKING_EVENT_STATUSES.map((status) => ({
                  value: status,
                  label: statusLabel(language, status),
                }))}
              />
            </Form.Item>
            <Form.Item name="location" label={t('dispatch.detail.eventLocation')}>
              <Input allowClear />
            </Form.Item>
            <Form.Item name="description" label={t('dispatch.detail.eventDescription')}>
              <Input allowClear />
            </Form.Item>
            <Form.Item name="occurredAt" label={t('dispatch.detail.eventTime')} rules={[{ required: true }]}>
              <DatePicker showTime />
            </Form.Item>
            <Button type="primary" loading={addEvent.isPending} onClick={submitEvent}>
              {t('dispatch.detail.addEventSubmit')}
            </Button>
          </Form>
        </Card>
      )}

      <Modal
        title={`${t('dispatch.action.cancel')} · ${dispatchNo ?? ''}`}
        open={cancelOpen}
        onCancel={() => {
          setCancelOpen(false);
          cancelForm.resetFields();
        }}
        onOk={() => cancelForm.submit()}
        okText={t('dispatch.action.cancel')}
        cancelText={t('common.cancel')}
        confirmLoading={cancelMutation.isPending}
        okButtonProps={{ danger: true }}
      >
        <Typography.Paragraph type="secondary">
          {t('dispatch.cancel.hint')}
        </Typography.Paragraph>
        <Form
          form={cancelForm}
          layout="vertical"
          onFinish={(values) => {
            if (!info) return;
            cancelMutation.mutate({
              dispatchNo: info.dispatchNo,
              version: info.version,
              reason: values.reason.trim(),
            });
          }}
        >
          <Form.Item
            name="reason"
            label={t('dispatch.cancel.reason')}
            rules={[{ required: true }]}
          >
            <Input.TextArea rows={3} maxLength={500} showCount />
          </Form.Item>
        </Form>
      </Modal>
    </Space>
  );
}
