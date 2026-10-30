import { Alert, Card, Space, Typography } from 'antd';
import { useI18n } from '../../i18n/LanguageProvider';

export function DispatchListPage() {
  const { t } = useI18n();

  return (
    <Space direction="vertical" size="large" style={{ width: '100%' }}>
      <Typography.Title level={3}>{t('dispatch.listTitle')}</Typography.Title>
      <Card>
        <Alert
          type="info"
          showIcon
          message={t('dispatch.listPendingTitle')}
          description={t('dispatch.listPendingDescription')}
        />
      </Card>
    </Space>
  );
}
