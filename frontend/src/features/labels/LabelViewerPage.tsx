import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
} from 'firebase/firestore';
import { getDownloadURL, ref } from 'firebase/storage';
import {
  Alert,
  Button,
  Card,
  Input,
  Space,
  Table,
  Tag,
  Typography,
  message,
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import type { PackageStatus } from '@wms/shared';
import { db, storage } from '../../lib/firebase';
import { useI18n } from '../../i18n/LanguageProvider';
import { statusLabel } from '../../i18n/statusLabels';
import { formatDateTime, toDate } from '../../lib/format';

interface LabelRow {
  packageNo: string;
  orderNo: string;
  packageStatus: PackageStatus | string;
  barcode: string;
  pdfPath?: string;
  pdfPending: boolean;
  reprintCount: number;
  printedAt: unknown;
  dispatchNo?: string;
}

async function fetchLabels(): Promise<LabelRow[]> {
  const snap = await getDocs(query(collection(db, 'labels'), limit(300)));
  const rows = await Promise.all(
    snap.docs.map(async (label) => {
      const packageNo = label.id;
      const packageSnap = await getDoc(doc(db, 'packages', packageNo));
      return {
        packageNo,
        orderNo: packageSnap.exists() ? String(packageSnap.get('orderNo') ?? '') : '',
        packageStatus: packageSnap.exists()
          ? (packageSnap.get('status') as PackageStatus)
          : '—',
        barcode: String(label.get('barcode') ?? packageNo),
        pdfPath: (label.get('pdfPath') as string | null) ?? undefined,
        pdfPending: Boolean(label.get('pdfPending')),
        reprintCount: Number(label.get('reprintCount') ?? 0),
        printedAt: label.get('printedAt') ?? label.get('updatedAt'),
        dispatchNo: (label.get('dispatchNo') as string | null) ?? undefined,
      } satisfies LabelRow;
    }),
  );
  return rows.sort(
    (a, b) =>
      (toDate(b.printedAt)?.getTime() ?? 0) - (toDate(a.printedAt)?.getTime() ?? 0) ||
      a.packageNo.localeCompare(b.packageNo),
  );
}

const zh = {
  title: '標籤檢視',
  subtitle: 'Manager 可檢視所有 package 標籤、重印次數與 PDF。',
  search: '搜尋 package／訂單／barcode',
  packageNo: '包裝編號',
  orderNo: '訂單編號',
  barcode: '條碼',
  status: '包裝狀態',
  reprint: '重印次數',
  printedAt: '列印時間',
  dispatchNo: '派送單',
  action: '操作',
  viewPdf: '開啟 PDF',
  noPdf: '尚未產生 PDF',
  downloadError: 'PDF 不存在或無法下載',
  empty: '沒有標籤資料',
  total: '標籤數',
  loadError: '讀取標籤失敗',
};

const en: typeof zh = {
  title: 'Package Labels',
  subtitle: 'Managers can inspect every package label, reprint count and PDF.',
  search: 'Search package / order / barcode',
  packageNo: 'Package No.',
  orderNo: 'Order No.',
  barcode: 'Barcode',
  status: 'Package Status',
  reprint: 'Reprints',
  printedAt: 'Printed At',
  dispatchNo: 'Dispatch No.',
  action: 'Actions',
  viewPdf: 'Open PDF',
  noPdf: 'No PDF generated',
  downloadError: 'PDF is missing or could not be downloaded',
  empty: 'No labels',
  total: 'Labels',
  loadError: 'Failed to load labels',
};

export function LabelViewerPage() {
  const { language } = useI18n();
  const labels = language === 'zh' ? zh : en;
  const [search, setSearch] = useState('');
  const [downloading, setDownloading] = useState<string | null>(null);

  const labelsQuery = useQuery({ queryKey: ['labels'], queryFn: fetchLabels });

  const rows = useMemo(() => {
    const text = search.trim().toLowerCase();
    if (!text) return labelsQuery.data ?? [];
    return (labelsQuery.data ?? []).filter((row) =>
      `${row.packageNo} ${row.orderNo} ${row.barcode} ${row.dispatchNo ?? ''}`
        .toLowerCase()
        .includes(text),
    );
  }, [labelsQuery.data, search]);

  async function openPdf(row: LabelRow) {
    if (!row.pdfPath) {
      message.warning(labels.noPdf);
      return;
    }
    setDownloading(row.packageNo);
    try {
      const url = await getDownloadURL(ref(storage, row.pdfPath));
      window.open(url, '_blank', 'noopener,noreferrer');
    } catch {
      message.error(labels.downloadError);
    } finally {
      setDownloading(null);
    }
  }

  const columns: ColumnsType<LabelRow> = [
    { title: labels.packageNo, dataIndex: 'packageNo', width: 190 },
    {
      title: labels.orderNo,
      dataIndex: 'orderNo',
      width: 190,
      render: (value?: string) => value ?? '—',
    },
    { title: labels.barcode, dataIndex: 'barcode', width: 190 },
    {
      title: labels.status,
      dataIndex: 'packageStatus',
      width: 140,
      render: (status: string) => <Tag>{statusLabel(language, status)}</Tag>,
    },
    { title: labels.reprint, dataIndex: 'reprintCount', width: 100 },
    {
      title: labels.printedAt,
      dataIndex: 'printedAt',
      width: 190,
      render: (value: unknown) => formatDateTime(value, language),
    },
    {
      title: labels.dispatchNo,
      dataIndex: 'dispatchNo',
      width: 180,
      render: (value?: string) => value ?? '—',
    },
    {
      title: labels.action,
      key: 'actions',
      width: 150,
      render: (_, row) => (
        <Button
          size="small"
          type={row.pdfPath && !row.pdfPending ? 'primary' : 'default'}
          disabled={!row.pdfPath || row.pdfPending}
          loading={downloading === row.packageNo}
          onClick={() => void openPdf(row)}
        >
          {row.pdfPath && !row.pdfPending ? labels.viewPdf : labels.noPdf}
        </Button>
      ),
    },
  ];

  return (
    <Space direction="vertical" size="large" style={{ width: '100%' }}>
      <div>
        <Typography.Title level={3}>{labels.title}</Typography.Title>
        <Typography.Text type="secondary">{labels.subtitle}</Typography.Text>
      </div>

      {labelsQuery.error && (
        <Alert
          type="error"
          showIcon
          message={labels.loadError}
          description={
            labelsQuery.error instanceof Error ? labelsQuery.error.message : undefined
          }
        />
      )}

      <Card
        title={`${labels.total}: ${labelsQuery.data?.length ?? 0}`}
        extra={
          <Input.Search
            allowClear
            placeholder={labels.search}
            style={{ width: 320 }}
            onChange={(event) => setSearch(event.target.value)}
          />
        }
      >
        <Table
          rowKey="packageNo"
          size="small"
          columns={columns}
          dataSource={rows}
          loading={labelsQuery.isLoading}
          pagination={{ pageSize: 20 }}
          locale={{ emptyText: labels.empty }}
        />
      </Card>
    </Space>
  );
}
