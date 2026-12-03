import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Alert,
  Button,
  Card,
  Col,
  Empty,
  Input,
  Row,
  Segmented,
  Skeleton,
  Space,
  Statistic,
  Typography,
} from 'antd';
import type { CustomerShipmentSummary } from '@wms/shared';
import { callFunction } from '../../lib/functions';
import { useI18n } from '../../i18n/LanguageProvider';
import { ShipmentCard } from './ShipmentCard';
import { ShipmentDrawer } from './ShipmentDrawer';

type CustomerFilter = 'ALL' | 'ACTIVE' | 'AWAITING_PICKUP' | 'DELIVERED';

export function CustomerShipmentsPage() {
  const { t } = useI18n();
  const [filter, setFilter] = useState<CustomerFilter>('ALL');
  const [search, setSearch] = useState('');
  const [selectedOrderNo, setSelectedOrderNo] = useState<string | null>(null);

  const shipmentsQuery = useQuery({
    queryKey: ['myShipments'],
    queryFn: () =>
      callFunction<Record<string, never>, { shipments: CustomerShipmentSummary[] }>(
        'listMyShipments',
        {},
      ),
    refetchInterval: 30_000,
  });

  const shipments = shipmentsQuery.data?.shipments ?? [];

  const stats = useMemo(
    () => ({
      total: shipments.length,
      active: shipments.filter(
        (shipment) =>
          shipment.stage !== 'DELIVERED' &&
          shipment.stage !== 'RETURNED' &&
          shipment.stage !== 'CANCELLED',
      ).length,
      awaiting: shipments.filter((shipment) => shipment.stage === 'AWAITING_PICKUP').length,
      outForDelivery: shipments.filter(
        (shipment) => shipment.stage === 'OUT_FOR_DELIVERY',
      ).length,
      inTransit: shipments.filter((shipment) => shipment.stage === 'IN_TRANSIT').length,
      delivered: shipments.filter((shipment) => shipment.stage === 'DELIVERED').length,
    }),
    [shipments],
  );

  const searched = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return shipments;
    return shipments.filter((shipment) => {
      const haystack = [
        shipment.orderNo,
        shipment.trackingNo,
        shipment.pickupCode,
        shipment.carrierName,
        shipment.destination,
        ...shipment.items.map((item) => item.name),
        ...shipment.events.map((event) => event.location ?? ''),
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return haystack.includes(query);
    });
  }, [search, shipments]);

  const visible = useMemo(() => {
    if (filter === 'ALL') return searched;
    if (filter === 'ACTIVE') {
      return searched.filter(
        (shipment) =>
          shipment.stage !== 'DELIVERED' &&
          shipment.stage !== 'RETURNED' &&
          shipment.stage !== 'CANCELLED',
      );
    }
    return searched.filter((shipment) => shipment.stage === filter);
  }, [filter, searched]);

  const selectedShipment =
    (selectedOrderNo
      ? shipments.find((shipment) => shipment.orderNo === selectedOrderNo)
      : null) ?? null;

  const filterOptions = [
    { value: 'ALL', label: `${t('customer.filter.all')} (${stats.total})` },
    { value: 'ACTIVE', label: `${t('customer.filter.active')} (${stats.active})` },
    {
      value: 'AWAITING_PICKUP',
      label: `${t('customer.filter.pickup')} (${stats.awaiting})`,
    },
    { value: 'DELIVERED', label: `${t('customer.filter.delivered')} (${stats.delivered})` },
  ];

  return (
    <Space direction="vertical" size="large" style={{ width: '100%' }}>
      <div>
        <Space align="center" wrap>
          <Typography.Title level={3} style={{ marginBottom: 0 }}>
            {t('customer.title')}
          </Typography.Title>
          <Button size="small" onClick={() => void shipmentsQuery.refetch()}>
            {t('customer.refresh')}
          </Button>
        </Space>
        <Typography.Paragraph type="secondary" style={{ marginBottom: 0 }}>
          {t('customer.subtitle')}
        </Typography.Paragraph>
      </div>

      {shipmentsQuery.error && (
        <Alert
          type="error"
          showIcon
          message={t('customer.loadError')}
          description={
            shipmentsQuery.error instanceof Error
              ? shipmentsQuery.error.message
              : undefined
          }
          action={
            <Button size="small" onClick={() => void shipmentsQuery.refetch()}>
              {t('customer.retry')}
            </Button>
          }
        />
      )}

      <Row gutter={16}>
        <Col xs={12} md={6}>
          <Card>
            <Statistic
              title={t('customer.stat.awaitingPickup')}
              value={stats.awaiting}
              valueStyle={{ color: '#fa8c16' }}
            />
          </Card>
        </Col>
        <Col xs={12} md={6}>
          <Card>
            <Statistic
              title={t('customer.stat.outForDelivery')}
              value={stats.outForDelivery}
              valueStyle={{ color: '#13c2c2' }}
            />
          </Card>
        </Col>
        <Col xs={12} md={6}>
          <Card>
            <Statistic
              title={t('customer.stat.inTransit')}
              value={stats.inTransit}
              valueStyle={{ color: '#1677ff' }}
            />
          </Card>
        </Col>
        <Col xs={12} md={6}>
          <Card>
            <Statistic
              title={t('customer.stat.delivered')}
              value={stats.delivered}
              valueStyle={{ color: '#52c41a' }}
            />
          </Card>
        </Col>
      </Row>

      <Card>
        <Space direction="vertical" size="middle" style={{ width: '100%' }}>
          <Input.Search
            allowClear
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder={t('customer.searchPlaceholder')}
            style={{ maxWidth: 460 }}
          />
          <Segmented
            value={filter}
            onChange={(value) => setFilter(value as CustomerFilter)}
            options={filterOptions}
          />
        </Space>
      </Card>

      {shipmentsQuery.isLoading ? (
        <Row gutter={[16, 16]}>
          {[0, 1].map((index) => (
            <Col key={index} xs={24} xl={12}>
              <Card>
                <Skeleton active paragraph={{ rows: 8 }} />
              </Card>
            </Col>
          ))}
        </Row>
      ) : visible.length > 0 ? (
        <Row gutter={[16, 16]}>
          {visible.map((shipment) => (
            <Col key={shipment.orderNo} xs={24} xl={12}>
              <ShipmentCard shipment={shipment} onOpen={setSelectedOrderNo} />
            </Col>
          ))}
        </Row>
      ) : shipments.length === 0 ? (
        <Card>
          <Empty description={t('customer.empty')}>
            <Typography.Text type="secondary">{t('customer.emptyHint')}</Typography.Text>
          </Empty>
        </Card>
      ) : (
        <Card>
          <Empty
            description={
              search.trim() ? t('customer.searchEmpty') : t('customer.filter.empty')
            }
          />
        </Card>
      )}

      {shipments.length > 0 && (
        <Typography.Text type="secondary" style={{ display: 'block', textAlign: 'center' }}>
          {t('customer.supportHint')}
        </Typography.Text>
      )}

      <ShipmentDrawer
        shipment={selectedShipment}
        open={Boolean(selectedShipment)}
        onClose={() => setSelectedOrderNo(null)}
      />
    </Space>
  );
}
