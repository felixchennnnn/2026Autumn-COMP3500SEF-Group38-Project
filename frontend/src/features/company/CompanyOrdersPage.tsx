import { useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Alert,
  Button,
  Card,
  Col,
  Descriptions,
  Drawer,
  Form,
  Input,
  InputNumber,
  Modal,
  Row,
  Select,
  Space,
  Statistic,
  Table,
  Tag,
  Timeline,
  Typography,
  message,
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import type { CompanyCatalogItem, CompanyOrderSummary } from '@wms/shared';
import { callFunction } from '../../lib/functions';
import { functionErrorMessage } from '../../lib/function-errors';
import { useAuth } from '../auth/AuthProvider';
import { useI18n } from '../../i18n/LanguageProvider';
import { customerStatusLabel, statusLabel } from '../../i18n/statusLabels';
import { formatDateTime, newIdempotencyKey } from '../../lib/format';

const STAGE_COLOR: Record<string, string> = {
  PREPARING: 'default',
  IN_TRANSIT: 'blue',
  OUT_FOR_DELIVERY: 'cyan',
  AWAITING_PICKUP: 'orange',
  DELIVERED: 'green',
  EXCEPTION: 'red',
  RETURNED: 'volcano',
  CANCELLED: 'default',
};

interface OrderLineValues {
  skuId?: string;
  qty?: number;
}

interface CreateOrderValues {
  items: OrderLineValues[];
  destination?: string;
  customerEmail?: string;
  note?: string;
}

interface CancelValues {
  reason: string;
}

interface CreateOrderResult {
  orderNo: string;
  pickListNo: string;
  status: string;
  packerName: string;
}

export function CompanyOrdersPage() {
  const { t, language } = useI18n();
  const { companyName } = useAuth();
  const queryClient = useQueryClient();
  const [createOpen, setCreateOpen] = useState(false);
  const [detailTarget, setDetailTarget] = useState<CompanyOrderSummary | null>(null);
  const [cancelTarget, setCancelTarget] = useState<CompanyOrderSummary | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [createForm] = Form.useForm<CreateOrderValues>();
  const [cancelForm] = Form.useForm<CancelValues>();
  const createKey = useRef(newIdempotencyKey('company-order'));

  const ordersQuery = useQuery({
    queryKey: ['companyOrders'],
    queryFn: () =>
      callFunction<Record<string, never>, { orders: CompanyOrderSummary[] }>(
        'listCompanyOrders',
        {},
      ),
    refetchInterval: 30_000,
  });

  const catalogQuery = useQuery({
    queryKey: ['companyCatalog'],
    queryFn: () =>
      callFunction<Record<string, never>, { items: CompanyCatalogItem[] }>(
        'listCompanyCatalog',
        {},
      ),
  });

  const orders = ordersQuery.data?.orders ?? [];
  const catalog = catalogQuery.data?.items ?? [];

  const stats = useMemo(
    () => ({
      total: orders.length,
      active: orders.filter(
        (order) =>
          order.stage !== 'DELIVERED' &&
          order.stage !== 'RETURNED' &&
          order.stage !== 'CANCELLED',
      ).length,
      awaitingPickup: orders.filter((order) => order.stage === 'AWAITING_PICKUP').length,
      delivered: orders.filter((order) => order.stage === 'DELIVERED').length,
    }),
    [orders],
  );

  function invalidate() {
    void queryClient.invalidateQueries({ queryKey: ['companyOrders'] });
    void queryClient.invalidateQueries({ queryKey: ['companyCatalog'] });
  }

  const createOrder = useMutation({
    mutationFn: (values: CreateOrderValues) => {
      const items = values.items
        .filter(
          (line): line is { skuId: string; qty: number } =>
            Boolean(line.skuId) && typeof line.qty === 'number' && line.qty > 0,
        )
        .map((line) => ({ skuId: line.skuId, qty: Math.trunc(line.qty) }));
      if (items.length === 0) throw new Error(t('company.create.noItems'));
      return callFunction<
        {
          idempotencyKey: string;
          items: { skuId: string; qty: number }[];
          destination?: string;
          customerEmail?: string;
          note?: string;
        },
        CreateOrderResult
      >('createCompanyOrder', {
        idempotencyKey: createKey.current,
        items,
        ...(values.destination?.trim()
          ? { destination: values.destination.trim() }
          : {}),
        ...(values.customerEmail?.trim()
          ? { customerEmail: values.customerEmail.trim() }
          : {}),
        ...(values.note?.trim() ? { note: values.note.trim() } : {}),
      });
    },
    onSuccess: (result) => {
      setActionError(null);
      message.success(`${t('company.create.success')}: ${result.orderNo}`);
      setCreateOpen(false);
      createForm.resetFields();
      createKey.current = newIdempotencyKey('company-order');
      invalidate();
    },
    onError: (error) => {
      setActionError(functionErrorMessage(error, t));
    },
  });

  const cancelOrder = useMutation({
    mutationFn: (input: { orderNo: string; reason?: string }) =>
      callFunction<{ orderNo: string; reason?: string }, { orderNo: string; status: string }>(
        'cancelCompanyOrder',
        input,
      ),
    onSuccess: () => {
      setActionError(null);
      message.success(t('company.cancel.success'));
      setCancelTarget(null);
      setDetailTarget(null);
      cancelForm.resetFields();
      invalidate();
    },
    onError: (error) => {
      setActionError(functionErrorMessage(error, t));
    },
  });

  const columns: ColumnsType<CompanyOrderSummary> = [
    { title: t('company.col.orderNo'), dataIndex: 'orderNo', width: 180 },
    {
      title: t('company.col.stage'),
      key: 'stage',
      width: 150,
      render: (_, row) => (
        <Space direction="vertical" size={0}>
          <Tag color={STAGE_COLOR[row.stage]}>
            {customerStatusLabel(language, row.stage)}
          </Tag>
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            {statusLabel(language, row.orderStatus)}
          </Typography.Text>
        </Space>
      ),
    },
    {
      title: t('company.col.items'),
      key: 'items',
      render: (_, row) =>
        row.items.length > 0
          ? row.items.map((item) => `${item.name} × ${item.qty}`).join(', ')
          : t('common.dash'),
    },
    {
      title: t('company.col.createdAt'),
      dataIndex: 'createdAt',
      width: 180,
      render: (value: string | null) => formatDateTime(value, language),
    },
    {
      title: t('company.col.latest'),
      key: 'latest',
      render: (_, row) => {
        const latest = row.events[row.events.length - 1];
        return latest ? (
          <Space direction="vertical" size={0}>
            <Typography.Text>
              {customerStatusLabel(language, latest.status)}
              {latest.location ? ` · ${latest.location}` : ''}
            </Typography.Text>
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>
              {formatDateTime(latest.occurredAt, language)}
            </Typography.Text>
          </Space>
        ) : (
          t('common.dash')
        );
      },
    },
    {
      title: t('company.col.actions'),
      key: 'actions',
      width: 190,
      render: (_, row) => (
        <Space>
          <Button size="small" onClick={() => setDetailTarget(row)}>
            {t('company.action.detail')}
          </Button>
          {row.canCancel && (
            <Button
              size="small"
              danger
              onClick={() => {
                setCancelTarget(row);
                cancelForm.resetFields();
              }}
            >
              {t('company.action.cancel')}
            </Button>
          )}
        </Space>
      ),
    },
  ];

  const timelineItems = (detailTarget?.events ?? [])
    .slice()
    .reverse()
    .map((event) => ({
      color:
        event.status === 'DELIVERED'
          ? 'green'
          : event.status === 'EXCEPTION' || event.status === 'RETURNED'
            ? 'red'
            : event.status === 'AWAITING_PICKUP'
              ? 'orange'
              : 'blue',
      children: (
        <Space direction="vertical" size={0}>
          <Typography.Text strong>
            {customerStatusLabel(language, event.status)}
            {event.location ? ` · ${event.location}` : ''}
          </Typography.Text>
          {event.description && <Typography.Text>{event.description}</Typography.Text>}
          <Typography.Text type="secondary">
            {formatDateTime(event.occurredAt, language)}
          </Typography.Text>
        </Space>
      ),
    }));

  async function copyPickupCode(code: string) {
    try {
      if (!navigator.clipboard?.writeText) throw new Error('clipboard unavailable');
      await navigator.clipboard.writeText(code);
      message.success(t('company.detail.copied'));
    } catch {
      message.error(code);
    }
  }

  return (
    <Space direction="vertical" size="large" style={{ width: '100%' }}>
      <div>
        <Space align="center" wrap>
          <Typography.Title level={3} style={{ marginBottom: 0 }}>
            {t('company.orders.title')}
          </Typography.Title>
          {(companyName || orders[0]?.companyName) && (
            <Tag color="geekblue">{companyName || orders[0]?.companyName}</Tag>
          )}
          <Button size="small" onClick={() => void ordersQuery.refetch()}>
            {t('company.orders.refresh')}
          </Button>
          <Button type="primary" size="small" onClick={() => setCreateOpen(true)}>
            {t('company.orders.create')}
          </Button>
        </Space>
        <Typography.Paragraph type="secondary" style={{ marginBottom: 0 }}>
          {t('company.orders.subtitle')}
        </Typography.Paragraph>
      </div>

      {(actionError || ordersQuery.error) && (
        <Alert
          type="error"
          showIcon
          closable
          message={actionError ?? t('company.orders.loadError')}
          description={
            !actionError && ordersQuery.error
              ? functionErrorMessage(ordersQuery.error, t)
              : undefined
          }
          onClose={() => setActionError(null)}
        />
      )}

      <Row gutter={16}>
        <Col xs={12} md={6}>
          <Card>
            <Statistic title={t('company.stat.total')} value={stats.total} />
          </Card>
        </Col>
        <Col xs={12} md={6}>
          <Card>
            <Statistic title={t('company.stat.active')} value={stats.active} />
          </Card>
        </Col>
        <Col xs={12} md={6}>
          <Card>
            <Statistic title={t('company.stat.awaitingPickup')} value={stats.awaitingPickup} />
          </Card>
        </Col>
        <Col xs={12} md={6}>
          <Card>
            <Statistic title={t('company.stat.delivered')} value={stats.delivered} />
          </Card>
        </Col>
      </Row>

      <Card>
        <Table
          rowKey="orderNo"
          columns={columns}
          dataSource={orders}
          loading={ordersQuery.isLoading}
          pagination={{ pageSize: 10 }}
          locale={{ emptyText: t('company.orders.empty') }}
        />
      </Card>

      <Modal
        title={t('company.create.title')}
        open={createOpen}
        width={760}
        destroyOnClose
        confirmLoading={createOrder.isPending}
        okText={t('company.create.submit')}
        cancelText={t('common.cancel')}
        onCancel={() => {
          setCreateOpen(false);
          setActionError(null);
        }}
        onOk={() => createForm.submit()}
      >
        <Typography.Paragraph type="secondary">
          {t('company.create.intro')}
        </Typography.Paragraph>
        {actionError && <Alert type="error" showIcon message={actionError} />}
        <Form
          form={createForm}
          layout="vertical"
          initialValues={{ items: [{ qty: 1 }], destination: '香港' }}
          onFinish={(values) => createOrder.mutate(values)}
        >
          <Form.List name="items">
            {(fields, { add, remove }) => (
              <Space direction="vertical" size="middle" style={{ width: '100%' }}>
                {fields.map((field) => (
                  <Space key={field.key} align="start" wrap>
                    <Form.Item
                      {...field}
                      name={[field.name, 'skuId']}
                      label={t('company.create.sku')}
                      rules={[{ required: true, message: t('company.create.itemRequired') }]}
                      style={{ minWidth: 360 }}
                    >
                      <Select
                        showSearch
                        popupMatchSelectWidth={360}
                        optionFilterProp="label"
                        placeholder={t('company.create.selectSku')}
                        loading={catalogQuery.isLoading}
                        options={catalog.map((item) => ({
                          value: item.skuId,
                          label: `${item.skuId} · ${item.name} · ${t('company.create.available')} ${item.available}`,
                          disabled: item.available <= 0,
                        }))}
                      />
                    </Form.Item>
                    <Form.Item
                      {...field}
                      name={[field.name, 'qty']}
                      label={t('company.create.qty')}
                      rules={[{ required: true, message: t('company.create.itemRequired') }]}
                    >
                      <InputNumber min={1} precision={0} style={{ width: 120 }} />
                    </Form.Item>
                    <Button
                      danger
                      style={{ marginTop: 30 }}
                      disabled={fields.length <= 1}
                      onClick={() => remove(field.name)}
                    >
                      {t('company.create.removeItem')}
                    </Button>
                  </Space>
                ))}
                <Button onClick={() => add({ qty: 1 })}>{t('company.create.addItem')}</Button>
              </Space>
            )}
          </Form.List>
          <Form.Item name="destination" label={t('company.create.destination')}>
            <Input placeholder="香港" maxLength={200} />
          </Form.Item>
          <Form.Item
            name="customerEmail"
            label={t('company.create.customerEmail')}
            extra={t('company.create.customerEmailHint')}
            rules={[
              { type: 'email', message: t('company.create.customerEmailInvalid') },
            ]}
          >
            <Input placeholder="customer@example.com" maxLength={200} />
          </Form.Item>
          <Form.Item name="note" label={t('company.create.note')}>
            <Input.TextArea rows={2} maxLength={500} />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        title={`${t('company.cancel.title')} · ${cancelTarget?.orderNo ?? ''}`}
        open={Boolean(cancelTarget)}
        onCancel={() => {
          setCancelTarget(null);
          cancelForm.resetFields();
        }}
        okText={t('company.cancel.submit')}
        cancelText={t('common.cancel')}
        confirmLoading={cancelOrder.isPending}
        okButtonProps={{ danger: true }}
        onOk={() => cancelForm.submit()}
      >
        <Typography.Paragraph type="secondary">
          {t('company.cancel.hint')}
        </Typography.Paragraph>
        {actionError && <Alert type="error" showIcon message={actionError} />}
        <Form
          form={cancelForm}
          layout="vertical"
          onFinish={(values) => {
            if (!cancelTarget) return;
            cancelOrder.mutate({
              orderNo: cancelTarget.orderNo,
              ...(values.reason?.trim() ? { reason: values.reason.trim() } : {}),
            });
          }}
        >
          <Form.Item
            name="reason"
            label={t('company.cancel.reason')}
            rules={[{ required: true }]}
          >
            <Input.TextArea rows={3} maxLength={500} showCount />
          </Form.Item>
        </Form>
      </Modal>

      <Drawer
        title={`${t('company.detail.title')} · ${detailTarget?.orderNo ?? ''}`}
        width={720}
        open={Boolean(detailTarget)}
        onClose={() => setDetailTarget(null)}
        destroyOnClose
      >
        {detailTarget && (
          <Space direction="vertical" size="large" style={{ width: '100%' }}>
            <Descriptions column={2} size="small" bordered>
              <Descriptions.Item label={t('company.detail.orderNo')}>
                {detailTarget.orderNo}
              </Descriptions.Item>
              <Descriptions.Item label={t('company.detail.company')}>
                {detailTarget.companyName}
              </Descriptions.Item>
              <Descriptions.Item label={t('company.detail.orderStatus')}>
                <Tag>{statusLabel(language, detailTarget.orderStatus)}</Tag>
              </Descriptions.Item>
              <Descriptions.Item label={t('company.detail.stage')}>
                <Tag color={STAGE_COLOR[detailTarget.stage]}>
                  {customerStatusLabel(language, detailTarget.stage)}
                </Tag>
              </Descriptions.Item>
              <Descriptions.Item label={t('company.detail.destination')}>
                {detailTarget.destination}
              </Descriptions.Item>
              <Descriptions.Item label={t('company.detail.customerEmail')}>
                {detailTarget.customerEmail ?? t('common.dash')}
              </Descriptions.Item>
              <Descriptions.Item label={t('company.detail.createdAt')}>
                {formatDateTime(detailTarget.createdAt, language)}
              </Descriptions.Item>
              <Descriptions.Item label={t('company.detail.pickList')}>
                {detailTarget.pickListNo ?? t('common.dash')}
              </Descriptions.Item>
              <Descriptions.Item label={t('company.detail.pickListStatus')}>
                {detailTarget.pickListStatus
                  ? statusLabel(language, detailTarget.pickListStatus)
                  : t('common.dash')}
              </Descriptions.Item>
              <Descriptions.Item label={t('company.detail.dispatch')}>
                {detailTarget.dispatchNo ?? t('common.dash')}
              </Descriptions.Item>
              <Descriptions.Item label={t('company.detail.trackingNo')}>
                {detailTarget.trackingNo ?? t('common.dash')}
              </Descriptions.Item>
              <Descriptions.Item label={t('company.detail.carrier')}>
                {detailTarget.carrierName ?? t('common.dash')}
              </Descriptions.Item>
              <Descriptions.Item label={t('company.detail.pickupLocation')}>
                {detailTarget.pickupLocation ?? t('common.dash')}
              </Descriptions.Item>
              <Descriptions.Item label={t('company.detail.pickupCode')} span={2}>
                {detailTarget.pickupCode ? (
                  <Space>
                    <Typography.Text code style={{ fontSize: 18 }}>
                      {detailTarget.pickupCode}
                    </Typography.Text>
                    <Button
                      size="small"
                      onClick={() => void copyPickupCode(detailTarget.pickupCode!)}
                    >
                      {t('company.detail.copyCode')}
                    </Button>
                  </Space>
                ) : (
                  t('common.dash')
                )}
              </Descriptions.Item>
              {detailTarget.note && (
                <Descriptions.Item label={t('company.detail.note')} span={2}>
                  {detailTarget.note}
                </Descriptions.Item>
              )}
            </Descriptions>

            <div>
              <Typography.Title level={5}>{t('company.detail.items')}</Typography.Title>
              {detailTarget.items.length > 0 ? (
                <Space size={[8, 8]} wrap>
                  {detailTarget.items.map((item, index) => (
                    <Tag key={`${item.name}-${index}`}>
                      {item.name} × {item.qty}
                    </Tag>
                  ))}
                </Space>
              ) : (
                <Typography.Text type="secondary">{t('common.dash')}</Typography.Text>
              )}
            </div>

            <div>
              <Typography.Title level={5}>{t('company.detail.timeline')}</Typography.Title>
              {timelineItems.length > 0 ? (
                <Timeline items={timelineItems} />
              ) : (
                <Typography.Text type="secondary">
                  {t('company.detail.timelineEmpty')}
                </Typography.Text>
              )}
            </div>
          </Space>
        )}
      </Drawer>
    </Space>
  );
}
