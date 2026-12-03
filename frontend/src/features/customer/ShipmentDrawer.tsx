import { useMemo } from 'react';
import {
  Alert,
  Button,
  Descriptions,
  Drawer,
  Space,
  Steps,
  Tag,
  Timeline,
  Typography,
  message,
} from 'antd';
import type { CustomerShipmentSummary } from '@wms/shared';
import { TrackingMap } from '../../components/TrackingMap';
import { useI18n } from '../../i18n/LanguageProvider';
import { customerStatusLabel, statusLabel } from '../../i18n/statusLabels';
import { formatDateTime } from '../../lib/format';
import {
  ABNORMAL_STAGES,
  STAGE_COLOR,
  STAGE_INDEX,
  copyToClipboard,
  customerStepItems,
  eventColor,
  shipmentMapPoints,
} from './customerUi';

interface ShipmentDrawerProps {
  shipment: CustomerShipmentSummary | null;
  open: boolean;
  onClose: () => void;
}

export function ShipmentDrawer({ shipment, open, onClose }: ShipmentDrawerProps) {
  const { t, language } = useI18n();
  const points = useMemo(
    () => (shipment ? shipmentMapPoints(shipment.events, language) : []),
    [shipment, language],
  );
  if (!shipment) {
    return (
      <Drawer
        title={t('customer.detail.title')}
        width={720}
        open={open}
        onClose={onClose}
        destroyOnClose
      />
    );
  }

  const abnormal = ABNORMAL_STAGES.has(shipment.stage);
  const stepCurrent =
    shipment.stage === 'DELIVERED' ? 5 : (STAGE_INDEX[shipment.stage] ?? 1);
  const showPickupInfo =
    Boolean(shipment.pickupCode) || shipment.stage === 'AWAITING_PICKUP';
  const timelineItems = [...shipment.events].reverse().map((event) => ({
    color: eventColor(event.status),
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

  async function copy(text: string, successMessage: string) {
    try {
      await copyToClipboard(text);
      message.success(successMessage);
    } catch {
      message.error(t('customer.copyFailed'));
    }
  }

  return (
    <Drawer
      title={`${t('customer.detail.title')} · ${shipment.orderNo}`}
      width={720}
      open={open}
      onClose={onClose}
      destroyOnClose
    >
      <Space direction="vertical" size="large" style={{ width: '100%' }}>
        {shipment.stage === 'RETURNED' && (
          <Alert type="warning" showIcon message={t('customer.alert.returned')} />
        )}
        {shipment.stage === 'CANCELLED' && (
          <Alert type="info" showIcon message={t('customer.alert.cancelled')} />
        )}
        {shipment.stage === 'EXCEPTION' && (
          <Alert type="error" showIcon message={t('customer.alert.exception')} />
        )}

        <Steps
          size="small"
          responsive={false}
          labelPlacement="vertical"
          current={stepCurrent}
          status={abnormal ? 'error' : undefined}
          items={customerStepItems(language)}
        />

        <div>
          <Typography.Title level={5}>{t('customer.detail.overview')}</Typography.Title>
          <Descriptions column={2} size="small" bordered>
            <Descriptions.Item label={t('customer.orderNo')}>
              <Space size={4}>
                <Typography.Text code>{shipment.orderNo}</Typography.Text>
                <Button
                  size="small"
                  type="link"
                  style={{ padding: 0, height: 'auto' }}
                  onClick={() => void copy(shipment.orderNo, t('customer.copiedOrder'))}
                >
                  {t('customer.copyOrder')}
                </Button>
              </Space>
            </Descriptions.Item>
            <Descriptions.Item label={t('common.status')}>
              <Tag color={STAGE_COLOR[shipment.stage]}>
                {customerStatusLabel(language, shipment.stage)}
              </Tag>
            </Descriptions.Item>
            <Descriptions.Item label={t('customer.destination')}>
              {shipment.destination ?? t('common.dash')}
            </Descriptions.Item>
            <Descriptions.Item label={t('customer.carrier')}>
              {shipment.carrierName ?? t('common.dash')}
            </Descriptions.Item>
            <Descriptions.Item label={t('customer.trackingNo')}>
              {shipment.trackingNo ? (
                <Space size={4}>
                  <Typography.Text code>{shipment.trackingNo}</Typography.Text>
                  <Button
                    size="small"
                    type="link"
                    style={{ padding: 0, height: 'auto' }}
                    onClick={() =>
                      void copy(shipment.trackingNo!, t('customer.copiedTracking'))
                    }
                  >
                    {t('customer.copyTracking')}
                  </Button>
                </Space>
              ) : (
                t('common.dash')
              )}
            </Descriptions.Item>
            <Descriptions.Item label={t('customer.packages')}>
              {shipment.packages.length}
            </Descriptions.Item>
            <Descriptions.Item label={t('customer.pickupCode')}>
              {shipment.pickupCode ?? t('common.dash')}
            </Descriptions.Item>
            <Descriptions.Item label={t('customer.pickupLocation')}>
              {shipment.pickupLocation ?? t('common.dash')}
            </Descriptions.Item>
            <Descriptions.Item label={t('customer.signedAt')}>
              {formatDateTime(shipment.signedAt, language)}
            </Descriptions.Item>
            <Descriptions.Item label={t('customer.updatedAt')}>
              {formatDateTime(shipment.lastUpdateAt, language)}
            </Descriptions.Item>
          </Descriptions>
        </div>

        {showPickupInfo && (
          <div
            style={{
              borderRadius: 12,
              padding: '18px 20px',
              background: 'linear-gradient(135deg, #fff7e6 0%, #ffe7ba 100%)',
              border: '1px solid #ffd591',
            }}
          >
            <Typography.Text type="secondary">{t('customer.pickupCode')}</Typography.Text>
            <div
              style={{
                fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
                fontSize: 40,
                fontWeight: 700,
                letterSpacing: 10,
                lineHeight: 1.2,
                userSelect: 'all',
              }}
            >
              {shipment.pickupCode ?? '------'}
            </div>
            <Space direction="vertical" size={4}>
              <Button
                size="small"
                disabled={!shipment.pickupCode}
                onClick={() =>
                  void copy(shipment.pickupCode ?? '', t('customer.copied'))
                }
              >
                {t('customer.copyCode')}
              </Button>
              <Typography.Text>{t('customer.pickupCodeHint')}</Typography.Text>
              {shipment.pickupLocation && (
                <Typography.Text type="secondary">
                  {t('customer.pickupLocation')}: {shipment.pickupLocation}
                </Typography.Text>
              )}
            </Space>
          </div>
        )}

        {points.length > 0 && (
          <div>
            <Typography.Title level={5}>{t('customer.detail.mapTitle')}</Typography.Title>
            <TrackingMap points={points} />
          </div>
        )}

        <div>
          <Typography.Title level={5}>{t('customer.timeline')}</Typography.Title>
          {timelineItems.length > 0 ? (
            <Timeline items={timelineItems} />
          ) : (
            <Typography.Text type="secondary">{t('customer.timelineEmpty')}</Typography.Text>
          )}
        </div>

        <div>
          <Typography.Title level={5}>{t('customer.items')}</Typography.Title>
          {shipment.items.length > 0 ? (
            <Space size={[8, 8]} wrap>
              {shipment.items.map((item, index) => (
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
          <Typography.Title level={5}>{t('customer.packages')}</Typography.Title>
          {shipment.packages.length > 0 ? (
            <Space size={[8, 8]} wrap>
              {shipment.packages.map((pkg) => (
                <Tag key={pkg.packageNo}>
                  {pkg.packageNo} · {statusLabel(language, pkg.status)}
                </Tag>
              ))}
            </Space>
          ) : (
            <Typography.Text type="secondary">{t('common.dash')}</Typography.Text>
          )}
        </div>

        <Typography.Text type="secondary">{t('customer.supportHint')}</Typography.Text>
      </Space>
    </Drawer>
  );
}
