import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { collection, getDocs, query, where } from 'firebase/firestore';
import { Alert, Button, Card, Space, Table, Tag, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import type { PickListStatus } from '@wms/shared';
import { db } from '../../lib/firebase';
import { callFunction } from '../../lib/functions';
import { useAuth } from '../auth/AuthProvider';
import { useI18n } from '../../i18n/LanguageProvider';
import { statusLabel } from '../../i18n/statusLabels';

interface PickListRow {
  pickListNo: string;
  orderNo: string;
  status: PickListStatus;
  version: number;
}

const statusColor: Record<PickListStatus, string> = {
  ASSIGNED: 'blue',
  IN_PROGRESS: 'orange',
  COMPLETED: 'green',
  CANCELLED: 'default',
};

async function fetchPickLists(uid: string): Promise<PickListRow[]> {
  const snap = await getDocs(
    query(collection(db, 'pickLists'), where('assigneeId', '==', uid)),
  );
  return snap.docs
    .map((doc) => ({
      pickListNo: doc.id,
      orderNo: String(doc.get('orderNo') ?? ''),
      status: doc.get('status') as PickListStatus,
      version: Number(doc.get('version') ?? 1),
    }))
    .sort((a, b) => a.pickListNo.localeCompare(b.pickListNo));
}

export function PickListPage() {
  const { user } = useAuth();
  const { t, language } = useI18n();
  const queryClient = useQueryClient();
  const [actionError, setActionError] = useState<string | null>(null);

  const pickLists = useQuery({
    queryKey: ['pickLists', user?.uid],
    queryFn: () => fetchPickLists(user!.uid),
    enabled: Boolean(user),
  });

  const start = useMutation({
    mutationFn: (row: PickListRow) =>
      callFunction<{ pickListNo: string; version: number }, { pickListNo: string; status: string }>(
        'startPickList',
        { pickListNo: row.pickListNo, version: row.version },
      ),
    onSuccess: () => {
      setActionError(null);
      void queryClient.invalidateQueries({ queryKey: ['pickLists', user?.uid] });
    },
    onError: (error) => {
      setActionError(error instanceof Error ? error.message : t('pick.error.start'));
    },
  });

  const columns: ColumnsType<PickListRow> = [
    { title: t('pick.col.pickListNo'), dataIndex: 'pickListNo', key: 'pickListNo' },
    { title: t('pick.col.orderNo'), dataIndex: 'orderNo', key: 'orderNo' },
    {
      title: t('pick.col.status'),
      dataIndex: 'status',
      key: 'status',
      render: (status: PickListStatus) => (
        <Tag color={statusColor[status]}>{statusLabel(language, status)}</Tag>
      ),
    },
    { title: t('pick.col.version'), dataIndex: 'version', key: 'version', width: 100 },
    {
      title: '',
      key: 'action',
      width: 160,
      render: (_, row) => (
        <Button
          type="primary"
          disabled={row.status !== 'ASSIGNED'}
          loading={start.isPending && start.variables?.pickListNo === row.pickListNo}
          onClick={() => start.mutate(row)}
        >
          {t('pick.action.start')}
        </Button>
      ),
    },
  ];

  return (
    <Space direction="vertical" size="large" style={{ width: '100%' }}>
      <div>
        <Typography.Title level={3}>{t('pick.title')}</Typography.Title>
        <Typography.Text type="secondary">{t('pick.subtitle')}</Typography.Text>
      </div>

      {actionError && <Alert type="error" showIcon message={actionError} />}
      {pickLists.error && (
        <Alert
          type="error"
          showIcon
          message={t('pick.error.load')}
          description={pickLists.error instanceof Error ? pickLists.error.message : undefined}
        />
      )}

      <Card>
        <Table
          rowKey="pickListNo"
          columns={columns}
          dataSource={pickLists.data ?? []}
          loading={pickLists.isLoading}
          pagination={{ pageSize: 10 }}
          locale={{ emptyText: t('pick.empty') }}
        />
      </Card>
    </Space>
  );
}
