import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { collection, doc, getDoc, getDocs, query, where } from 'firebase/firestore';
import {
  Alert,
  Button,
  Card,
  Drawer,
  Form,
  Input,
  InputNumber,
  Modal,
  Select,
  Space,
  Table,
  Tag,
  Typography,
  message,
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import {
  SHORTAGE_REASONS,
  type PickListStatus,
  type ShortageReason,
} from '@wms/shared';
import { db } from '../../lib/firebase';
import { callFunction } from '../../lib/functions';
import { useAuth } from '../auth/AuthProvider';
import { useI18n } from '../../i18n/LanguageProvider';
import { shortageReasonLabel, statusLabel } from '../../i18n/statusLabels';

interface PickListRow {
  pickListNo: string;
  orderNo: string;
  companyName?: string;
  status: PickListStatus;
  version: number;
}

interface PickListItem {
  id: string;
  orderItemId: string;
  skuCode: string;
  name: string;
  locationCode: string;
  requiredQty: number;
}

interface LineState {
  pickedQty: number;
  reason?: ShortageReason;
  note?: string;
}

interface PickDraftItem {
  itemId: string;
  pickedQty: number;
  shortageReason?: ShortageReason;
  shortageNote?: string;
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
      companyName: (doc.get('companyName') as string | null) ?? undefined,
      status: doc.get('status') as PickListStatus,
      version: Number(doc.get('version') ?? 1),
    }))
    .sort((a, b) => a.pickListNo.localeCompare(b.pickListNo));
}

async function fetchPickItems(pickListNo: string): Promise<PickListItem[]> {
  const snap = await getDocs(collection(db, 'pickLists', pickListNo, 'items'));
  return snap.docs
    .map((doc) => ({
      id: doc.id,
      orderItemId: String(doc.get('orderItemId') ?? ''),
      skuCode: String(doc.get('skuCode') ?? ''),
      name: String(doc.get('name') ?? ''),
      locationCode: String(doc.get('locationCode') ?? ''),
      requiredQty: Number(doc.get('requiredQty') ?? 0),
    }))
    .sort((a, b) => a.locationCode.localeCompare(b.locationCode));
}

async function fetchPickDraft(
  pickListNo: string,
  uid: string,
): Promise<PickDraftItem[]> {
  const snap = await getDoc(doc(db, 'pickLists', pickListNo, 'drafts', uid));
  if (!snap.exists()) return [];
  const items = snap.get('items');
  if (!Array.isArray(items)) return [];
  return items as PickDraftItem[];
}

export function PickListPage() {
  const { user } = useAuth();
  const { t, language } = useI18n();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [actionError, setActionError] = useState<string | null>(null);
  const [active, setActive] = useState<PickListRow | null>(null);
  const [cancelTarget, setCancelTarget] = useState<PickListRow | null>(null);
  const [cancelForm] = Form.useForm<{ reason: string }>();
  const [lines, setLines] = useState<Record<string, LineState>>({});

  const pickLists = useQuery({
    queryKey: ['pickLists', user?.uid],
    queryFn: () => fetchPickLists(user!.uid),
    enabled: Boolean(user),
  });

  const items = useQuery({
    queryKey: ['pickListItems', active?.pickListNo],
    queryFn: () => fetchPickItems(active!.pickListNo),
    enabled: Boolean(active),
  });

  const draft = useQuery({
    queryKey: ['pickDraft', active?.pickListNo, user?.uid],
    queryFn: () => fetchPickDraft(active!.pickListNo, user!.uid),
    enabled: Boolean(active && user),
  });

  useEffect(() => {
    if (!active || !items.data) return;
    const draftById = new Map((draft.data ?? []).map((item) => [item.itemId, item]));
    setLines(
      Object.fromEntries(
        items.data.map((item) => {
          const saved = draftById.get(item.id);
          return [
            item.id,
            saved
              ? {
                  pickedQty: saved.pickedQty,
                  reason: saved.shortageReason,
                  note: saved.shortageNote,
                }
              : { pickedQty: item.requiredQty },
          ];
        }),
      ),
    );
  }, [active, items.data, draft.data]);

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

  const complete = useMutation({
    mutationFn: (input: {
      pickListNo: string;
      version: number;
      items: {
        itemId: string;
        pickedQty: number;
        shortQty: number;
        shortageReason?: ShortageReason;
        shortageNote?: string;
      }[];
    }) =>
      callFunction<typeof input, { pickListNo: string; status: string }>(
        'completePickList',
        input,
      ),
    onSuccess: () => {
      setActionError(null);
      setActive(null);
      message.success(t('pick.complete.success'));
      void queryClient.invalidateQueries({ queryKey: ['pickLists', user?.uid] });
      void queryClient.invalidateQueries({ queryKey: ['pickListItems'] });
      void queryClient.invalidateQueries({ queryKey: ['pickDraft'] });
    },
    onError: (error) => {
      setActionError(
        error instanceof Error ? error.message : t('pick.error.complete'),
      );
    },
  });

  const cancel = useMutation({
    mutationFn: (input: { pickListNo: string; version: number; reason: string }) =>
      callFunction<typeof input, { pickListNo: string; status: string }>(
        'cancelPickList',
        input,
      ),
    onSuccess: () => {
      setActionError(null);
      setCancelTarget(null);
      cancelForm.resetFields();
      message.success(t('pick.cancel.success'));
      void queryClient.invalidateQueries({ queryKey: ['pickLists', user?.uid] });
    },
    onError: (error) =>
      setActionError(error instanceof Error ? error.message : t('pick.error.cancel')),
  });

  const saveDraft = useMutation({
    mutationFn: (input: {
      pickListNo: string;
      items: {
        itemId: string;
        pickedQty: number;
        shortageReason?: ShortageReason;
        shortageNote?: string;
      }[];
    }) => callFunction<typeof input, { pickListNo: string; saved: number }>(
      'savePickListDraft',
      input,
    ),
    onSuccess: () => {
      setActionError(null);
      message.success(t('pick.draft.saved'));
      void queryClient.invalidateQueries({ queryKey: ['pickDraft'] });
    },
    onError: (error) =>
      setActionError(error instanceof Error ? error.message : t('pick.error.draft')),
  });

  function buildDraftItems() {
    if (!items.data) return [];
    return items.data.map((item) => {
      const line = lines[item.id] ?? { pickedQty: item.requiredQty };
      const pickedQty = Math.max(0, Math.min(item.requiredQty, Math.trunc(line.pickedQty)));
      return {
        itemId: item.id,
        pickedQty,
        ...(line.reason ? { shortageReason: line.reason } : {}),
        ...(line.note?.trim() ? { shortageNote: line.note.trim() } : {}),
      };
    });
  }

  function submitComplete() {
    if (!active || !items.data) return;
    const payload: Parameters<typeof complete.mutate>[0]['items'] = [];
    for (const item of items.data) {
      const line = lines[item.id] ?? { pickedQty: item.requiredQty };
      const pickedQty = Math.max(0, Math.min(item.requiredQty, Math.trunc(line.pickedQty)));
      const shortQty = item.requiredQty - pickedQty;
      if (shortQty > 0 && !line.reason) {
        setActionError(`${item.skuCode}: ${t('pick.validation.reason')}`);
        return;
      }
      payload.push({
        itemId: item.id,
        pickedQty,
        shortQty,
        ...(shortQty > 0 && line.reason ? { shortageReason: line.reason } : {}),
        ...(line.note?.trim() ? { shortageNote: line.note.trim() } : {}),
      });
    }
    setActionError(null);
    complete.mutate({
      pickListNo: active.pickListNo,
      version: active.version,
      items: payload,
    });
  }

  const columns: ColumnsType<PickListRow> = [
    { title: t('pick.col.pickListNo'), dataIndex: 'pickListNo', key: 'pickListNo' },
    { title: t('pick.col.orderNo'), dataIndex: 'orderNo', key: 'orderNo' },
    {
      title: t('pick.col.company'),
      dataIndex: 'companyName',
      key: 'companyName',
      render: (value?: string) => value ?? t('common.dash'),
    },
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
      title: t('common.actions'),
      key: 'action',
      width: 200,
      render: (_, row) => {
        if (row.status === 'ASSIGNED') {
          return (
            <Space>
              <Button
                type="primary"
                loading={start.isPending && start.variables?.pickListNo === row.pickListNo}
                onClick={() => start.mutate(row)}
              >
                {t('pick.action.start')}
              </Button>
              <Button danger onClick={() => setCancelTarget(row)}>
                {t('pick.action.cancel')}
              </Button>
            </Space>
          );
        }
        if (row.status === 'IN_PROGRESS') {
          return (
            <Space>
              <Button type="primary" onClick={() => setActive(row)}>
                {t('pick.action.complete')}
              </Button>
              <Button danger onClick={() => setCancelTarget(row)}>
                {t('pick.action.cancel')}
              </Button>
            </Space>
          );
        }
        if (row.status === 'COMPLETED') {
          return (
            <Button onClick={() => navigate(`/packer/orders/${row.orderNo}/pack`)}>
              {t('pick.action.pack')}
            </Button>
          );
        }
        return <Typography.Text type="secondary">{t('common.dash')}</Typography.Text>;
      },
    },
  ];

  const itemColumns: ColumnsType<PickListItem> = [
    {
      title: t('pick.col.item'),
      key: 'item',
      render: (_, item) => (
        <Space direction="vertical" size={0}>
          <Typography.Text strong>{item.skuCode}</Typography.Text>
          <Typography.Text type="secondary">{item.name}</Typography.Text>
        </Space>
      ),
    },
    { title: t('pick.col.location'), dataIndex: 'locationCode', width: 110 },
    {
      title: t('pick.col.requiredQty'),
      dataIndex: 'requiredQty',
      width: 90,
    },
    {
      title: t('pick.col.pickedQty'),
      key: 'pickedQty',
      width: 130,
      render: (_, item) => {
        const line = lines[item.id] ?? { pickedQty: item.requiredQty };
        return (
          <InputNumber
            min={0}
            max={item.requiredQty}
            precision={0}
            value={line.pickedQty}
            onChange={(value) =>
              setLines((prev) => ({
                ...prev,
                [item.id]: {
                  ...(prev[item.id] ?? {}),
                  pickedQty: typeof value === 'number' ? value : 0,
                },
              }))
            }
            style={{ width: '100%' }}
          />
        );
      },
    },
    {
      title: t('pick.col.shortQty'),
      key: 'shortQty',
      width: 90,
      render: (_, item) => {
        const line = lines[item.id] ?? { pickedQty: item.requiredQty };
        const shortQty = Math.max(0, item.requiredQty - (line.pickedQty ?? 0));
        return <Tag color={shortQty > 0 ? 'red' : 'default'}>{shortQty}</Tag>;
      },
    },
    {
      title: t('pick.col.reason'),
      key: 'reason',
      width: 170,
      render: (_, item) => {
        const line = lines[item.id] ?? { pickedQty: item.requiredQty };
        const shortQty = Math.max(0, item.requiredQty - (line.pickedQty ?? 0));
        return (
          <Select
            allowClear
            disabled={shortQty <= 0}
            placeholder={shortQty > 0 ? t('pick.col.reason') : t('common.dash')}
            value={line.reason}
            onChange={(reason?: ShortageReason) =>
              setLines((prev) => ({
                ...prev,
                [item.id]: { ...(prev[item.id] ?? { pickedQty: 0 }), reason },
              }))
            }
            options={SHORTAGE_REASONS.map((reason) => ({
              value: reason,
              label: shortageReasonLabel(language, reason),
            }))}
            style={{ width: '100%' }}
          />
        );
      },
    },
    {
      title: t('pick.col.note'),
      key: 'note',
      render: (_, item) => {
        const line = lines[item.id] ?? { pickedQty: item.requiredQty };
        return (
          <Input
            value={line.note}
            onChange={(event) =>
              setLines((prev) => ({
                ...prev,
                [item.id]: {
                  ...(prev[item.id] ?? { pickedQty: item.requiredQty }),
                  note: event.target.value,
                },
              }))
            }
          />
        );
      },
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

      <Drawer
        title={t('pick.complete.title')}
        width={900}
        open={Boolean(active)}
        onClose={() => setActive(null)}
        destroyOnClose
        extra={
          <Space>
            <Button onClick={() => setActive(null)}>{t('common.cancel')}</Button>
            <Button
              loading={saveDraft.isPending}
              onClick={() => {
                if (!active) return;
                saveDraft.mutate({
                  pickListNo: active.pickListNo,
                  items: buildDraftItems(),
                });
              }}
              disabled={items.isLoading || !items.data?.length}
            >
              {t('pick.draft.save')}
            </Button>
            <Button
              type="primary"
              loading={complete.isPending}
              onClick={submitComplete}
              disabled={items.isLoading || !items.data?.length}
            >
              {t('pick.complete.submit')}
            </Button>
          </Space>
        }
      >
        <Space direction="vertical" size="middle" style={{ width: '100%' }}>
          <Typography.Paragraph>
            {active ? (
              <>
                {t('pick.col.pickListNo')}{' '}
                <Typography.Text code>{active.pickListNo}</Typography.Text>
                {' · '}
                {t('pick.col.orderNo')}{' '}
                <Typography.Text code>{active.orderNo}</Typography.Text>
              </>
            ) : null}
          </Typography.Paragraph>
          <Typography.Text type="secondary">{t('pick.complete.intro')}</Typography.Text>
          {actionError && <Alert type="error" showIcon message={actionError} />}
          {items.error && (
            <Alert
              type="error"
              showIcon
              message={t('pick.error.load')}
              description={items.error instanceof Error ? items.error.message : undefined}
            />
          )}
          <Table
            rowKey="id"
            size="small"
            columns={itemColumns}
            dataSource={items.data ?? []}
            loading={items.isLoading}
            pagination={false}
            locale={{ emptyText: t('data.empty') }}
          />
        </Space>
      </Drawer>

      <Modal
        title={`${t('pick.action.cancel')} · ${cancelTarget?.pickListNo ?? ''}`}
        open={Boolean(cancelTarget)}
        onCancel={() => {
          setCancelTarget(null);
          cancelForm.resetFields();
        }}
        onOk={() => cancelForm.submit()}
        okText={t('pick.action.cancel')}
        cancelText={t('common.cancel')}
        confirmLoading={cancel.isPending}
        okButtonProps={{ danger: true }}
      >
        <Form
          form={cancelForm}
          layout="vertical"
          onFinish={(values) => {
            if (!cancelTarget) return;
            cancel.mutate({
              pickListNo: cancelTarget.pickListNo,
              version: cancelTarget.version,
              reason: values.reason.trim(),
            });
          }}
        >
          <Form.Item
            name="reason"
            label={t('pick.cancel.reason')}
            rules={[{ required: true }]}
          >
            <Input.TextArea rows={3} maxLength={500} showCount />
          </Form.Item>
        </Form>
      </Modal>
    </Space>
  );
}
