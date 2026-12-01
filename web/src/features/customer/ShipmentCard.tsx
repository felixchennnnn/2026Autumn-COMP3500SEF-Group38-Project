import { Alert, Button, Card, Space, Steps, Tag, Typography, message } from 'antd';
import type { CustomerShipmentSummary } from '@wms/shared';
import { useI18n } from '../../i18n/LanguageProvider';
import { customerStatusLabel } from '../../i18n/statusLabels';
import { formatDateTime } from '../../lib/format';
import {
  ABNORMAL_STAGES,
  STAGE_COLOR,
  STAGE_INDEX,
  copyToClipboard,
  customerStepItems,
} from './customerUi';

interface ShipmentCardProps {
  shipment: CustomerShipmentSummary;
  onOpen: (orderNo: string) => void;
}

export function ShipmentCard({ shipment, onOpen }: ShipmentCardProps) {
  const { t, language } = useI18n();
  const latestEvent = shipment.events[shipment.events.length - 1];
  const abnormal = ABNORMAL_STAGES.has(shipment.stage);
  const stepCurrent =
    shipment.stage === 'DELIVERED' ? 5 : (STAGE_INDEX[shipment.stage] ?? 1);
  const showPickupInfo =
    Boolean(shipment.pickupCode) || shipment.stage === 'AWAITING_PICKUP';

  async function copy(text: string, successMessage: string) {
    try {
      await copyToClipboard(text);
      message.success(successMessage);
    } catch {
      message.error(t('customer.copyFailed'));
    }
  }

  return (
    <Card
      style={{ height: '100%' }}
      title={
        <Space wrap>
          <Typography.Text strong>{shipment.orderNo}</Typography.Text>
          <Tag color={STAGE_COLOR[shipment.stage]}>
            {customerStatusLabel(language, shipment.stage)}
          </Tag>
        </Space>
      }
      extra={
        <Typography.Text type="secondary" style={{ fontSize: 12 }}>
          {formatDateTime(shipment.lastUpdateAt, language)}
        </Typography.Text>
      }
    >
      <Space direction="vertical" size="middle" style={{ width: '100%' }}>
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

        {latestEvent ? (
          <div
            style={{
              background: '#fafafa',
              borderRadius: 8,
              padding: '12px 14px',
            }}
          >
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>
              {t('customer.latest')}
            </Typography.Text>
            <div>
              <Typography.Text strong>
                {customerStatusLabel(language, latestEvent.status)}
                {latestEvent.location ? ` · ${latestEvent.location}` : ''}
              </Typography.Text>
            </div>
            {latestEvent.description && (
              <Typography.Text>{latestEvent.description}</Typography.Text>
            )}
            <div>
              <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                {formatDateTime(latestEvent.occurredAt, language)}
              </Typography.Text>
            </div>
          </div>
        ) : (
          <Typography.Text type="secondary">{t('customer.timelineEmpty')}</Typography.Text>
        )}

        {showPickupInfo ? (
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
            <Space direction="vertical" size={4} style={{ width: '100%' }}>
              <Button
                size="small"
                onClick={() =>
                  void copy(shipment.pickupCode ?? '', t('customer.copied'))
                }
                disabled={!shipment.pickupCode}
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
        ) : shipment.stage === 'DELIVERED' ? (
          <Alert
            type="success"
            showIcon
            message={t('customer.deliveredNote')}
            description={
              shipment.signedAt
                ? `${t('customer.signedAt')}: ${formatDateTime(shipment.signedAt, language)}`
                : undefined
            }
          />
        ) : shipment.stage === 'PREPARING' ? (
          <Typography.Text type="secondary">{t('customer.preparingNote')}</Typography.Text>
        ) : shipment.stage === 'IN_TRANSIT' ? (
          <Typography.Text type="secondary">{t('customer.inTransitNote')}</Typography.Text>
        ) : shipment.stage === 'OUT_FOR_DELIVERY' ? (
          <Typography.Text type="secondary">{t('customer.pickupCodePending')}</Typography.Text>
        ) : null}

        <Space size={[16, 8]} wrap>
          {shipment.carrierName && (
            <Typography.Text type="secondary">
              {t('customer.carrier')}: {shipment.carrierName}
            </Typography.Text>
          )}
          {shipment.trackingNo && (
            <Space size={4}>
              <Typography.Text type="secondary">{t('customer.trackingNo')}:</Typography.Text>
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
          )}
          <Typography.Text type="secondary">
            {t('customer.packages')}: {shipment.packages.length}
          </Typography.Text>
          {shipment.destination && (
            <Typography.Text type="secondary">
              {t('customer.destination')}: {shipment.destination}
            </Typography.Text>
          )}
        </Space>

        <Button
          type="link"
          style={{ paddingLeft: 0, alignSelf: 'flex-start' }}
          onClick={() => onOpen(shipment.orderNo)}
        >
          {t('customer.viewDetails')}
        </Button>
      </Space>
    </Card>
  );
}
