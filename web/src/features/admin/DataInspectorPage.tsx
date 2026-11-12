import { useQuery } from '@tanstack/react-query';
import {
  Alert,
  Button,
  Card,
  Space,
  Table,
  Tabs,
  Tag,
  Typography,
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { collection, getDocs, limit, query } from 'firebase/firestore';
import type { ReactNode } from 'react';
import { db } from '../../lib/firebase';
import { useI18n, type Language } from '../../i18n/LanguageProvider';
import { statusLabel } from '../../i18n/statusLabels';
import type { TranslationKey } from '../../i18n/translations';

interface DocRow {
  id: string;
  data: Record<string, unknown>;
}

interface SubCollectionSpec {
  titleKey: TranslationKey;
  path: (row: DocRow) => string;
}

function formatValue(value: unknown, language: Language): string {
  if (value == null) return '—';
  if (typeof value === 'object' && 'toDate' in value) {
    const date = (value as { toDate: () => Date }).toDate();
    return Number.isNaN(date.getTime())
      ? '—'
      : date.toLocaleString(language === 'zh' ? 'zh-TW' : 'en-US');
  }
  if (typeof value === 'boolean') {
    return value ? (language === 'zh' ? '是' : 'Yes') : (language === 'zh' ? '否' : 'No');
  }
  if (Array.isArray(value)) return value.join(', ');
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}

function fetchCollection(path: string): Promise<DocRow[]> {
  return getDocs(query(collection(db, path), limit(100))).then((snap) =>
    snap.docs.map((doc) => ({
      id: doc.id,
      data: doc.data() as Record<string, unknown>,
    })),
  );
}

async function fetchTrackingEvents(): Promise<DocRow[]> {
  const dispatches = await getDocs(
    query(collection(db, 'dispatchOrders'), limit(100)),
  );
  const rows: DocRow[] = [];
  for (const dispatch of dispatches.docs) {
    const events = await getDocs(
      collection(db, 'dispatchOrders', dispatch.id, 'trackingEvents'),
    );
    for (const event of events.docs) {
      rows.push({
        id: `${dispatch.id}/${event.id}`,
        data: { dispatchNo: dispatch.id, ...(event.data() as Record<string, unknown>) },
      });
    }
  }
  return rows;
}

function useInspectorDocs(path?: string, fetcher?: () => Promise<DocRow[]>) {
  return useQuery({
    queryKey: ['data-inspector', path ?? 'tracking-events'],
    queryFn: fetcher ?? (() => fetchCollection(path!)),
  });
}

function JsonBlock({ value }: { value: unknown }) {
  return <pre className="json-block">{JSON.stringify(value, null, 2)}</pre>;
}

function SubcollectionTable({ path }: { path: string }) {
  const { t } = useI18n();
  const docs = useInspectorDocs(path);
  const columns: ColumnsType<DocRow> = [
    { title: 'ID', dataIndex: 'id', width: 220 },
    {
      title: t('data.raw'),
      render: (_, row) => <JsonBlock value={row.data} />,
    },
  ];

  if (docs.error) {
    return <Alert type="error" showIcon message={t('data.error')} />;
  }

  return (
    <Table
      rowKey="id"
      size="small"
      columns={columns}
      dataSource={docs.data ?? []}
      loading={docs.isLoading}
      pagination={false}
      locale={{ emptyText: t('data.empty') }}
    />
  );
}

function ExpandedDoc({
  row,
  subcollections,
}: {
  row: DocRow;
  subcollections?: SubCollectionSpec[];
}) {
  const { t } = useI18n();
  return (
    <Space direction="vertical" size="middle" style={{ width: '100%' }}>
      {subcollections?.map((sub) => (
        <div key={sub.titleKey}>
          <Typography.Text strong>{t(sub.titleKey)}</Typography.Text>
          <SubcollectionTable path={sub.path(row)} />
        </div>
      ))}
      <div>
        <Typography.Text strong>{t('data.raw')}</Typography.Text>
        <JsonBlock value={row.data} />
      </div>
    </Space>
  );
}

function CollectionTab({
  path,
  fetcher,
  columns,
  subcollections,
}: {
  path?: string;
  fetcher?: () => Promise<DocRow[]>;
  columns: ColumnsType<DocRow>;
  subcollections?: SubCollectionSpec[];
}) {
  const { t } = useI18n();
  const docs = useInspectorDocs(path, fetcher);

  return (
    <Card
      extra={
        <Button onClick={() => void docs.refetch()} loading={docs.isFetching}>
          {t('data.refresh')}
        </Button>
      }
    >
      {docs.error && (
        <Alert
          type="error"
          showIcon
          message={t('data.error')}
          description={docs.error instanceof Error ? docs.error.message : undefined}
          style={{ marginBottom: 16 }}
        />
      )}
      <Table
        rowKey="id"
        columns={columns}
        dataSource={docs.data ?? []}
        loading={docs.isLoading}
        pagination={{ pageSize: 20 }}
        expandable={{
          expandedRowRender: (row) => (
            <ExpandedDoc row={row} subcollections={subcollections} />
          ),
        }}
        locale={{ emptyText: t('data.empty') }}
      />
    </Card>
  );
}

export function DataInspectorPage() {
  const { t, language } = useI18n();

  const statusTag = (value: unknown): ReactNode => (
    <Tag>{statusLabel(language, String(value ?? ''))}</Tag>
  );
  const text = (key: string) => (_: unknown, row: DocRow) =>
    formatValue(row.data[key], language);
  const boolean = (key: string) => (_: unknown, row: DocRow) =>
    formatValue(row.data[key], language);

  const orderColumns: ColumnsType<DocRow> = [
    { title: t('data.col.orderNo'), render: (_, row) => row.id, width: 190 },
    { title: t('data.col.status'), render: (_, row) => statusTag(row.data.status), width: 150 },
    { title: t('data.col.customer'), render: text('customerName') },
    { title: t('data.col.shortage'), render: boolean('hasShortage'), width: 100 },
    { title: t('data.col.version'), render: text('version'), width: 90 },
    { title: t('data.col.updatedAt'), render: text('updatedAt'), width: 190 },
  ];

  const pickListColumns: ColumnsType<DocRow> = [
    { title: t('data.col.pickListNo'), render: (_, row) => row.id, width: 190 },
    { title: t('data.col.orderNo'), render: text('orderNo'), width: 190 },
    { title: t('data.col.assignee'), render: (_, row) =>
        formatValue(row.data.assigneeName ?? row.data.assigneeId, language) },
    { title: t('data.col.status'), render: (_, row) => statusTag(row.data.status), width: 150 },
    { title: t('data.col.version'), render: text('version'), width: 90 },
  ];

  const packageColumns: ColumnsType<DocRow> = [
    { title: t('data.col.packageNo'), render: (_, row) => row.id, width: 190 },
    { title: t('data.col.orderNo'), render: text('orderNo'), width: 190 },
    { title: t('data.col.status'), render: (_, row) => statusTag(row.data.status), width: 150 },
    { title: t('data.col.note'), render: text('note') },
    { title: t('data.col.sealedAt'), render: text('sealedAt'), width: 190 },
  ];

  const dispatchColumns: ColumnsType<DocRow> = [
    { title: t('data.col.dispatchNo'), render: (_, row) => row.id, width: 190 },
    { title: t('data.col.orderNo'), render: text('orderNo'), width: 190 },
    { title: t('data.col.status'), render: (_, row) => statusTag(row.data.status), width: 150 },
    { title: t('data.col.carrier'), render: text('carrierName') },
    { title: t('data.col.plateNo'), render: text('plateNo') },
    { title: t('data.col.trackingNo'), render: text('trackingNo'), width: 140 },
    { title: t('data.col.version'), render: text('version'), width: 90 },
    { title: t('data.col.handedOverAt'), render: text('handedOverAt'), width: 190 },
  ];

  const trackingColumns: ColumnsType<DocRow> = [
    { title: t('data.col.dispatchNo'), render: text('dispatchNo'), width: 190 },
    { title: t('data.col.status'), render: (_, row) => statusTag(row.data.status), width: 160 },
    { title: t('data.col.location'), render: text('location') },
    { title: t('data.col.occurredAt'), render: text('occurredAt'), width: 190 },
    { title: t('data.col.source'), render: text('source'), width: 110 },
  ];

  const carrierColumns: ColumnsType<DocRow> = [
    { title: t('data.col.code'), render: text('code'), width: 130 },
    { title: t('data.col.name'), render: text('name') },
    { title: t('data.col.active'), render: boolean('active'), width: 100 },
  ];

  const fleetColumns: ColumnsType<DocRow> = [
    { title: t('data.col.plateNo'), render: text('plateNo'), width: 140 },
    { title: t('data.col.carrier'), render: text('carrierId'), width: 140 },
    { title: t('data.col.driver'), render: text('driverName') },
    { title: t('data.col.active'), render: boolean('active'), width: 100 },
  ];

  const handoverColumns: ColumnsType<DocRow> = [
    { title: t('data.col.dispatchNo'), render: (_, row) => row.id, width: 190 },
    { title: t('data.col.receiver'), render: text('receiverName') },
    { title: t('data.col.handedOverAt'), render: text('handoverAt'), width: 190 },
    { title: t('data.col.discrepancy'), render: boolean('hasDiscrepancy'), width: 110 },
    { title: t('data.col.confirmedBy'), render: text('confirmedBy'), width: 220 },
  ];

  const skuColumns: ColumnsType<DocRow> = [
    { title: 'SKU', render: (_, row) => row.id, width: 140 },
    { title: t('data.col.name'), render: text('name') },
    { title: t('data.col.barcode'), render: text('barcode'), width: 150 },
    { title: t('data.col.active'), render: boolean('active'), width: 100 },
    { title: t('data.col.version'), render: text('version'), width: 90 },
  ];

  const locationColumns: ColumnsType<DocRow> = [
    { title: t('data.col.code'), render: (_, row) => row.id, width: 140 },
    { title: t('data.col.zone'), render: text('zone'), width: 110 },
    { title: t('data.col.aisle'), render: text('aisle'), width: 100 },
    { title: t('data.col.capacity'), render: text('capacity'), width: 110 },
    { title: t('data.col.active'), render: boolean('active'), width: 100 },
    { title: t('data.col.version'), render: text('version'), width: 90 },
  ];

  const returnColumns: ColumnsType<DocRow> = [
    { title: t('data.col.dispatchNo'), render: (_, row) => row.id, width: 190 },
    { title: t('data.col.orderNo'), render: text('orderNo'), width: 190 },
    { title: t('data.col.location'), render: text('locationCode'), width: 140 },
    { title: t('data.col.reason'), render: text('reason') },
    { title: t('data.col.returnedAt'), render: text('returnedAt'), width: 190 },
  ];

  const auditColumns: ColumnsType<DocRow> = [
    { title: t('data.col.action'), render: text('action'), width: 200 },
    { title: t('data.col.entityType'), render: text('entityType'), width: 150 },
    { title: t('data.col.entityId'), render: text('entityId'), width: 190 },
    { title: t('data.col.actorRole'), render: text('actorRole'), width: 190 },
    { title: t('data.col.createdAt'), render: text('createdAt'), width: 190 },
  ];

  return (
    <Space direction="vertical" size="large" style={{ width: '100%' }}>
      <div>
        <Typography.Title level={3}>{t('data.title')}</Typography.Title>
        <Typography.Text type="secondary">{t('data.subtitle')}</Typography.Text>
      </div>

      <Space wrap>
        <Button href="http://localhost:4000" target="_blank">
          {t('data.officialUi')}
        </Button>
        <Typography.Text type="secondary">{t('data.limit')}</Typography.Text>
      </Space>

      <Tabs
        items={[
          {
            key: 'orders',
            label: t('data.tab.orders'),
            children: (
              <CollectionTab
                path="orders"
                columns={orderColumns}
                subcollections={[
                  { titleKey: 'data.items', path: (row) => `orders/${row.id}/items` },
                ]}
              />
            ),
          },
          {
            key: 'pickLists',
            label: t('data.tab.pickLists'),
            children: (
              <CollectionTab
                path="pickLists"
                columns={pickListColumns}
                subcollections={[
                  {
                    titleKey: 'data.items',
                    path: (row) => `pickLists/${row.id}/items`,
                  },
                ]}
              />
            ),
          },
          {
            key: 'packages',
            label: t('data.tab.packages'),
            children: (
              <CollectionTab
                path="packages"
                columns={packageColumns}
                subcollections={[
                  {
                    titleKey: 'data.items',
                    path: (row) => `packages/${row.id}/items`,
                  },
                ]}
              />
            ),
          },
          {
            key: 'dispatchOrders',
            label: t('data.tab.dispatchOrders'),
            children: (
              <CollectionTab
                path="dispatchOrders"
                columns={dispatchColumns}
                subcollections={[
                  {
                    titleKey: 'data.packages',
                    path: (row) => `dispatchOrders/${row.id}/packages`,
                  },
                  {
                    titleKey: 'data.trackingEvents',
                    path: (row) => `dispatchOrders/${row.id}/trackingEvents`,
                  },
                ]}
              />
            ),
          },
          {
            key: 'trackingEvents',
            label: t('data.tab.trackingEvents'),
            children: (
              <CollectionTab
                fetcher={fetchTrackingEvents}
                columns={trackingColumns}
              />
            ),
          },
          {
            key: 'carriers',
            label: t('data.tab.carriers'),
            children: <CollectionTab path="carriers" columns={carrierColumns} />,
          },
          {
            key: 'fleets',
            label: t('data.tab.fleets'),
            children: <CollectionTab path="fleets" columns={fleetColumns} />,
          },
          {
            key: 'handovers',
            label: t('data.tab.handovers'),
            children: <CollectionTab path="cargoHandovers" columns={handoverColumns} />,
          },
          {
            key: 'skus',
            label: t('data.tab.skus'),
            children: <CollectionTab path="skus" columns={skuColumns} />,
          },
          {
            key: 'locations',
            label: t('data.tab.locations'),
            children: <CollectionTab path="locations" columns={locationColumns} />,
          },
          {
            key: 'returns',
            label: t('data.tab.returns'),
            children: <CollectionTab path="returns" columns={returnColumns} />,
          },
          {
            key: 'auditLogs',
            label: t('data.tab.auditLogs'),
            children: <CollectionTab path="auditLogs" columns={auditColumns} />,
          },
        ]}
      />
    </Space>
  );
}
