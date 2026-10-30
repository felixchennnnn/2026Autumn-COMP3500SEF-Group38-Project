import { Card, Space, Statistic, Typography } from 'antd';
import { useI18n } from '../../i18n/LanguageProvider';

export function ManagerOverviewPage() {
  const { t } = useI18n();

  return (
    <Space direction="vertical" size="large" style={{ width: '100%' }}>
      <Typography.Title level={3}>{t('manager.title')}</Typography.Title>
      <Space size="large" wrap>
        <Card>
          <Statistic title={t('manager.toDispatch')} value={0} suffix={t('manager.unit.orders')} />
        </Card>
        <Card>
          <Statistic
            title={t('manager.activeDispatch')}
            value={0}
            suffix={t('manager.unit.orders')}
          />
        </Card>
        <Card>
          <Statistic
            title={t('manager.handedOverToday')}
            value={0}
            suffix={t('manager.unit.orders')}
          />
        </Card>
      </Space>
    </Space>
  );
}
