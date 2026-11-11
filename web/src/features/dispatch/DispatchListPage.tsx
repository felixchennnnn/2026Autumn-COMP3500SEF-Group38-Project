import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { collection, getDocs } from 'firebase/firestore';
import { Button, Card, Space, Table, Tag, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import type { DispatchStatus } from '@wms/shared';
import { db } from '../../lib/firebase';
import { useAuth } from '../auth/AuthProvider';
import { useI18n } from '../../i18n/LanguageProvider';
import { statusLabel } from '../../i18n/statusLabels';
import { formatDateTime } from '../../lib/format';

interface DispatchRow {
  dispatchNo: string;
  orderNo: string;
  status: DispatchStatus;
  carrierName?: string;
  plateNo?: string;
  trackingNo?: string;
  pickupAt?: unknown;
  handedOverAt?: unknown;
}

async function fetchDispatches(): Promise<DispatchRow[]> {
  const snap = await getDocs(collection(db, 'dispatchOrders'));
  return snap.docs
    .map((doc) => ({
      dispatchNo: doc.id,
      orderNo: String(doc.get('orderNo') ?? ''),
      status: doc.get('status') as DispatchStatus,
      carrierName: (doc.get('carrierName') as string | null) ?? undefined,
      plateNo: (doc.get('plateNo') as string | null) ?? undefined,
      trackingNo: (doc.get('trackingNo') as string | null) ?? undefined,
      pickupAt: doc.get('pickupAt'),
      handedOverAt: doc.get('handedOverAt'),
    }))
    .sort((a, b) => b.dispatchNo.localeCompare(a.dispatchNo));
}

export function DispatchListPage() {
  const { t, language } = useI18n();
  const { role } = useAuth();
  const navigate = useNavigate();
  const dispatches = useQuery({ queryKey: ['dispatches'], queryFn: fetchDispatches });

  const columns: ColumnsType<DispatchRow> = [
    { title: t('dispatch.col.dispatchNo'), dataIndex: 'dispatchNo', key: 'dispatchNo' },
    { title: t('dispatch.col.orderNo'), dataIndex: 'orderNo', key: 'orderNo' },
    {
      title: t('dispatch.col.status'),
      dataIndex: 'status',
      key: 'status',
      render: (status: DispatchStatus) => <Tag>{statusLabel(language, status)}</Tag>,
    },
    {
      title: t('dispatch.col.carrier'),
      dataIndex: 'carrierName',
      render: (value?: string) => value ?? t('common.dash'),
    },
    {
      title: t('dispatch.col.plate'),
      dataIndex: 'plateNo',
      render: (value?: string) => value ?? t('common.dash'),
    },
    {
      title: t('dispatch.col.trackingNo'),
      dataIndex: 'trackingNo',
      render: (value?: string) => value ?? t('common.dash'),
    },
    {
      title: t('dispatch.col.pickupAt'),
      dataIndex: 'pickupAt',
      render: (value: unknown) => formatDateTime(value, language),
    },
    {
      title: t('dispatch.col.handedOverAt'),
      dataIndex: 'handedOverAt',
      render: (value: unknown) => formatDateTime(value, language),
    },
    {
      title: t('common.actions'),
      key: 'actions',
      width: 110,
      render: (_, row) => (
        <Button onClick={() => navigate(`/coordinator/dispatch-orders/${row.dispatchNo}`)}>
          {t('dispatch.action.detail')}
        </Button>
      ),
    },
  ];

  return (
    <Space direction="vertical" size="large" style={{ width: '100%' }}>
      <div>
        <Typography.Title level={3}>{t('dispatch.listTitle')}</Typography.Title>
        <Typography.Text type="secondary">{t('dispatch.subtitle')}</Typography.Text>
      </div>

      {role === 'LOGISTICS_COORDINATOR' && (
        <div>
          <Button type="primary" onClick={() => navigate('/coordinator/dispatch-orders/new')}>
            {t('dispatch.action.create')}
          </Button>
        </div>
      )}

      <Card>
        <Table
          rowKey="dispatchNo"
          size="small"
          columns={columns}
          dataSource={dispatches.data ?? []}
          loading={dispatches.isLoading}
          pagination={{ pageSize: 10 }}
          locale={{ emptyText: t('dispatch.empty') }}
        />
      </Card>
    </Space>
  );
}
