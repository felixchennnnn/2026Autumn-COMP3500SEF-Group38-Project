import { useQuery } from '@tanstack/react-query';
import {
  collection,
  getCountFromServer,
  query,
  Timestamp,
  where,
} from 'firebase/firestore';
import { Alert, Button, Card, Space, Statistic, Typography } from 'antd';
import { db } from '../../lib/firebase';
import { useI18n } from '../../i18n/LanguageProvider';

interface OverviewStats {
  toDispatch: number;
  activeDispatch: number;
  handedOverToday: number;
}

async function fetchStats(): Promise<OverviewStats> {
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);

  const [toDispatch, activeDispatch, handedOverToday] = await Promise.all([
    getCountFromServer(
      query(collection(db, 'orders'), where('status', '==', 'READY_TO_DISPATCH')),
    ),
    getCountFromServer(
      query(
        collection(db, 'dispatchOrders'),
        where('status', 'in', [
          'CREATED',
          'ASSIGNED',
          'HANDED_OVER',
          'IN_TRANSIT',
          'AWAITING_PICKUP',
          'EXCEPTION',
        ]),
      ),
    ),
    getCountFromServer(
      query(
        collection(db, 'cargoHandovers'),
        where('handoverAt', '>=', Timestamp.fromDate(startOfToday)),
      ),
    ),
  ]);

  return {
    toDispatch: toDispatch.data().count,
    activeDispatch: activeDispatch.data().count,
    handedOverToday: handedOverToday.data().count,
  };
}

export function ManagerOverviewPage() {
  const { t } = useI18n();
  const stats = useQuery({ queryKey: ['managerStats'], queryFn: fetchStats });

  return (
    <Space direction="vertical" size="large" style={{ width: '100%' }}>
      <div>
        <Typography.Title level={3}>{t('manager.title')}</Typography.Title>
        <Typography.Text type="secondary">{t('manager.subtitle')}</Typography.Text>
      </div>

      {stats.error && (
        <Alert
          type="error"
          showIcon
          message={t('manager.error')}
          description={stats.error instanceof Error ? stats.error.message : undefined}
        />
      )}

      <Space size="large" wrap>
        <Card>
          <Statistic
            title={t('manager.toDispatch')}
            value={stats.data?.toDispatch ?? 0}
            suffix={t('manager.unit.orders')}
            loading={stats.isLoading}
          />
        </Card>
        <Card>
          <Statistic
            title={t('manager.activeDispatch')}
            value={stats.data?.activeDispatch ?? 0}
            suffix={t('manager.unit.orders')}
            loading={stats.isLoading}
          />
        </Card>
        <Card>
          <Statistic
            title={t('manager.handedOverToday')}
            value={stats.data?.handedOverToday ?? 0}
            suffix={t('manager.unit.orders')}
            loading={stats.isLoading}
          />
        </Card>
      </Space>

      <div>
        <Button onClick={() => void stats.refetch()} loading={stats.isFetching}>
          {t('manager.refresh')}
        </Button>
      </div>
    </Space>
  );
}
