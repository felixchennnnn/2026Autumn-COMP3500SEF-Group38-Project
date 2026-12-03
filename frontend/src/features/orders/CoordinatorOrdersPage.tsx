import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { collection, getDocs, query, where } from 'firebase/firestore';
import { Button, Card, Space, Table, Tag, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import type { OrderStatus } from '@wms/shared';
import { db } from '../../lib/firebase';
import { useI18n } from '../../i18n/LanguageProvider';
import { statusLabel } from '../../i18n/statusLabels';

interface OrderRow {
  orderNo: string;
  customerName: string;
  companyName?: string;
  status: OrderStatus;
  hasShortage: boolean;
}

async function fetchPackedOrders(): Promise<OrderRow[]> {
  const snap = await getDocs(
    query(collection(db, 'orders'), where('status', '==', 'PACKED')),
  );
  return snap.docs.map((doc) => ({
    orderNo: doc.id,
    customerName: String(doc.get('customerName') ?? ''),
    companyName: (doc.get('companyName') as string | null) ?? undefined,
    status: doc.get('status') as OrderStatus,
    hasShortage: Boolean(doc.get('hasShortage')),
  }));
}

export function CoordinatorOrdersPage() {
  const { t, language } = useI18n();
  const navigate = useNavigate();
  const orders = useQuery({ queryKey: ['orders', 'PACKED'], queryFn: fetchPackedOrders });

  const columns: ColumnsType<OrderRow> = [
    { title: t('orders.col.orderNo'), dataIndex: 'orderNo' },
    {
      title: t('orders.col.company'),
      dataIndex: 'companyName',
      render: (value?: string) => value ?? t('common.dash'),
    },
    { title: t('orders.col.customer'), dataIndex: 'customerName' },
    {
      title: t('orders.col.status'),
      dataIndex: 'status',
      render: (status: OrderStatus) => (
        <Tag color="green">{statusLabel(language, status)}</Tag>
      ),
    },
    {
      title: t('orders.col.shortage'),
      dataIndex: 'hasShortage',
      render: (value: boolean) => (value ? <Tag color="red">{t('common.yes')}</Tag> : t('common.dash')),
    },
    {
      title: t('common.actions'),
      key: 'actions',
      width: 160,
      render: (_, row) => (
        <Button
          type="primary"
          onClick={() => navigate(`/coordinator/dispatch-orders/new?orderNo=${encodeURIComponent(row.orderNo)}`)}
        >
          {t('orders.action.createDispatch')}
        </Button>
      ),
    },
  ];

  return (
    <Space direction="vertical" size="large" style={{ width: '100%' }}>
      <div>
        <Typography.Title level={3}>{t('orders.title')}</Typography.Title>
        <Typography.Text type="secondary">{t('orders.subtitle')}</Typography.Text>
      </div>
      <Card>
        <Table
          rowKey="orderNo"
          columns={columns}
          dataSource={orders.data ?? []}
          loading={orders.isLoading}
          pagination={{ pageSize: 10 }}
          locale={{ emptyText: t('orders.empty') }}
        />
      </Card>
    </Space>
  );
}
