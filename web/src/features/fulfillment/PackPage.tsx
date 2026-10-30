import { useParams } from 'react-router-dom';
import { Alert, Card, Space, Typography } from 'antd';
import { useI18n } from '../../i18n/LanguageProvider';

export function PackPage() {
  const { orderNo } = useParams<{ orderNo: string }>();
  const { t } = useI18n();

  return (
    <Space direction="vertical" size="large" style={{ width: '100%' }}>
      <Typography.Title level={3}>{t('pack.title')}</Typography.Title>
      <Card>
        <Typography.Paragraph>
          {t('pack.order')} <Typography.Text code>{orderNo}</Typography.Text>
        </Typography.Paragraph>
        <Alert
          type="info"
          showIcon
          message={t('pack.pendingTitle')}
          description={t('pack.pendingDescription')}
        />
      </Card>
    </Space>
  );
}
