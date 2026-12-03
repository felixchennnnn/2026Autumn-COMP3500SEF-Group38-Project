import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import {
  collection,
  getDocs,
  limit,
  orderBy,
  query,
  startAfter,
  Timestamp,
  where,
  type QueryConstraint,
  type QueryDocumentSnapshot,
} from 'firebase/firestore';
import {
  Alert,
  Button,
  Card,
  DatePicker,
  Select,
  Space,
  Table,
  Tag,
  Typography,
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import type { Dayjs } from 'dayjs';
import { DISPATCH_STATUSES, type DispatchStatus } from '@wms/shared';
import { db } from '../../lib/firebase';
import { useAuth } from '../auth/AuthProvider';
import { useI18n } from '../../i18n/LanguageProvider';
import { statusLabel } from '../../i18n/statusLabels';
import { formatDateTime } from '../../lib/format';

const PAGE_SIZE = 20;

interface DispatchRow {
  dispatchNo: string;
  orderNo: string;
  companyName?: string;
  status: DispatchStatus;
  carrierName?: string;
  plateNo?: string;
  fleetId?: string;
  trackingNo?: string;
  pickupAt?: unknown;
  handedOverAt?: unknown;
  createdAt?: unknown;
}

interface DispatchFilters {
  status?: DispatchStatus;
  fleetId?: string;
  start?: string;
  end?: string;
}

interface DispatchPage {
  rows: DispatchRow[];
  lastDoc: QueryDocumentSnapshot | null;
}

interface FleetOption {
  id: string;
  plateNo: string;
  carrierId: string;
}

async function fetchDispatches(
  filters: DispatchFilters,
  cursor: QueryDocumentSnapshot | null,
): Promise<DispatchPage> {
  const constraints: QueryConstraint[] = [];
  if (filters.status) constraints.push(where('status', '==', filters.status));
  if (filters.fleetId) constraints.push(where('fleetId', '==', filters.fleetId));
  if (filters.start) {
    constraints.push(where('createdAt', '>=', Timestamp.fromDate(new Date(filters.start))));
  }
  if (filters.end) {
    constraints.push(where('createdAt', '<=', Timestamp.fromDate(new Date(filters.end))));
  }
  constraints.push(orderBy('createdAt', 'desc'));
  if (cursor) constraints.push(startAfter(cursor));
  constraints.push(limit(PAGE_SIZE));

  const snap = await getDocs(query(collection(db, 'dispatchOrders'), ...constraints));
  const rows = snap.docs.map((doc) => ({
    dispatchNo: doc.id,
    orderNo: String(doc.get('orderNo') ?? ''),
    companyName: (doc.get('companyName') as string | null) ?? undefined,
    status: doc.get('status') as DispatchStatus,
    carrierName: (doc.get('carrierName') as string | null) ?? undefined,
    plateNo: (doc.get('plateNo') as string | null) ?? undefined,
    fleetId: (doc.get('fleetId') as string | null) ?? undefined,
    trackingNo: (doc.get('trackingNo') as string | null) ?? undefined,
    pickupAt: doc.get('pickupAt'),
    handedOverAt: doc.get('handedOverAt'),
    createdAt: doc.get('createdAt'),
  }));

  return {
    rows,
    lastDoc: rows.length === PAGE_SIZE ? snap.docs[snap.docs.length - 1]! : null,
  };
}

async function fetchFleets(): Promise<FleetOption[]> {
  const snap = await getDocs(collection(db, 'fleets'));
  return snap.docs
    .filter((item) => item.get('active') === true)
    .map((item) => ({
      id: item.id,
      plateNo: String(item.get('plateNo') ?? item.id),
      carrierId: String(item.get('carrierId') ?? ''),
    }))
    .sort((a, b) => a.plateNo.localeCompare(b.plateNo));
}

export function DispatchListPage() {
  const { t, language } = useI18n();
  const { role } = useAuth();
  const navigate = useNavigate();
  const [status, setStatus] = useState<DispatchStatus | undefined>();
  const [fleetId, setFleetId] = useState<string | undefined>();
  const [range, setRange] = useState<[Dayjs, Dayjs] | null>(null);

  const filters = useMemo<DispatchFilters>(
    () => ({
      status,
      fleetId,
      start: range?.[0]?.startOf('day').toISOString(),
      end: range?.[1]?.endOf('day').toISOString(),
    }),
    [status, fleetId, range],
  );

  const fleets = useQuery({ queryKey: ['fleets'], queryFn: fetchFleets });
  const dispatches = useInfiniteQuery({
    queryKey: ['dispatches', filters],
    queryFn: ({ pageParam }) => fetchDispatches(filters, pageParam),
    initialPageParam: null as QueryDocumentSnapshot | null,
    getNextPageParam: (lastPage) => lastPage.lastDoc ?? undefined,
  });

  const rows = dispatches.data?.pages.flatMap((page) => page.rows) ?? [];
  const hasFilters = Boolean(status || fleetId || range);

  function clearFilters() {
    setStatus(undefined);
    setFleetId(undefined);
    setRange(null);
  }

  const columns: ColumnsType<DispatchRow> = [
    { title: t('dispatch.col.dispatchNo'), dataIndex: 'dispatchNo', key: 'dispatchNo' },
    { title: t('dispatch.col.orderNo'), dataIndex: 'orderNo', key: 'orderNo' },
    {
      title: t('dispatch.col.company'),
      dataIndex: 'companyName',
      key: 'companyName',
      render: (value?: string) => value ?? t('common.dash'),
    },
    {
      title: t('dispatch.col.status'),
      dataIndex: 'status',
      key: 'status',
      render: (value: DispatchStatus) => <Tag>{statusLabel(language, value)}</Tag>,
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
      title: t('dispatch.col.createdAt'),
      dataIndex: 'createdAt',
      render: (value: unknown) => formatDateTime(value, language),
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

  const statusOptions = DISPATCH_STATUSES.map((value) => ({
    value,
    label: statusLabel(language, value),
  }));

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
        <Space wrap size="middle">
          <Select
            allowClear
            style={{ width: 200 }}
            placeholder={t('dispatch.filter.status')}
            value={status}
            onChange={setStatus}
            options={statusOptions}
          />
          <Select
            allowClear
            showSearch
            optionFilterProp="label"
            style={{ width: 220 }}
            placeholder={t('dispatch.filter.fleet')}
            value={fleetId}
            onChange={setFleetId}
            options={(fleets.data ?? []).map((fleet) => ({
              value: fleet.id,
              label: `${fleet.plateNo} · ${fleet.carrierId}`,
            }))}
          />
          <DatePicker.RangePicker
            value={range}
            onChange={(values) => {
              if (!values?.[0] || !values?.[1]) setRange(null);
              else setRange([values[0], values[1]]);
            }}
          />
          <Button disabled={!hasFilters} onClick={clearFilters}>
            {t('dispatch.filter.clear')}
          </Button>
          <Typography.Text type="secondary">
            {t('dispatch.filter.loaded')}: {rows.length}
          </Typography.Text>
        </Space>
      </Card>

      {dispatches.error && (
        <Alert
          type="error"
          showIcon
          message={t('dispatch.loadError')}
          description={
            dispatches.error instanceof Error ? dispatches.error.message : undefined
          }
        />
      )}

      <Card>
        <Table
          rowKey="dispatchNo"
          size="small"
          columns={columns}
          dataSource={rows}
          loading={dispatches.isLoading}
          pagination={false}
          locale={{ emptyText: hasFilters ? t('dispatch.emptyFiltered') : t('dispatch.empty') }}
        />
        <Space style={{ marginTop: 16 }}>
          {dispatches.hasNextPage ? (
            <Button
              loading={dispatches.isFetchingNextPage}
              onClick={() => void dispatches.fetchNextPage()}
            >
              {t('dispatch.filter.more')}
            </Button>
          ) : (
            <Typography.Text type="secondary">{t('dispatch.filter.end')}</Typography.Text>
          )}
        </Space>
      </Card>
    </Space>
  );
}
