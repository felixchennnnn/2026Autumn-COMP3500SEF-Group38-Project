import { useSearchParams } from 'react-router-dom';
import { Alert, Card, Space, Typography } from 'antd';
import { useI18n } from '../../i18n/LanguageProvider';

export function DispatchCreatePage() {
  const [params] = useSearchParams();
  const { t } = useI18n();
  const orderNo = params.get('orderNo');

  return (
    <Space direction="vertical" size="large" style={{ width: '100%' }}>
      <Typography.Title level={3}>{t('dispatch.createTitle')}</Typography.Title>
      <Card>
        <Typography.Paragraph>
          {orderNo ? (
            <>
              {t('common.order')} <Typography.Text code>{orderNo}</Typography.Text>
            </>
          ) : (
            t('dispatch.createSelectOrder')
          )}
        </Typography.Paragraph>
        <Alert
          type="info"
          showIcon
          message={t('dispatch.createPendingTitle')}
          description={t('dispatch.createPendingDescription')}
        />
      </Card>
    </Space>
  );
}
