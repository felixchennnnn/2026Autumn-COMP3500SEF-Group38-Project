import { useParams } from 'react-router-dom';
import { Alert, Card, Space, Typography } from 'antd';
import { useI18n } from '../../i18n/LanguageProvider';

export function DispatchDetailPage() {
  const { dispatchNo } = useParams<{ dispatchNo: string }>();
  const { t } = useI18n();

  return (
    <Space direction="vertical" size="large" style={{ width: '100%' }}>
      <Typography.Title level={3}>{t('dispatch.detailTitle')}</Typography.Title>
      <Card>
        <Typography.Paragraph>
          <Typography.Text code>{dispatchNo}</Typography.Text>
        </Typography.Paragraph>
        <Alert
          type="info"
          showIcon
          message={t('dispatch.detailPendingTitle')}
          description={t('dispatch.detailPendingDescription')}
        />
      </Card>
    </Space>
  );
}
