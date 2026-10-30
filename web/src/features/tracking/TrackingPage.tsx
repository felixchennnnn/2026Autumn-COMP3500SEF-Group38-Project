import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Alert, Button, Card, Form, Input, Space, Table, Tag, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import type { DispatchSummary } from '@wms/shared';
import { callFunction } from '../../lib/functions';
import { useI18n } from '../../i18n/LanguageProvider';
import { statusLabel } from '../../i18n/statusLabels';

interface SearchValues {
  dispatchNo?: string;
  orderNo?: string;
  trackingNo?: string;
}

export function TrackingPage() {
  const { t, language } = useI18n();
  const [form] = Form.useForm<SearchValues>();
  const [error, setError] = useState<string | null>(null);

  const search = useMutation({
    mutationFn: (values: SearchValues) =>
      callFunction<SearchValues, DispatchSummary[]>('searchDispatches', values),
    onError: (cause) => {
      setError(cause instanceof Error ? cause.message : t('tracking.error'));
    },
    onSuccess: () => setError(null),
  });

  const columns: ColumnsType<DispatchSummary> = [
    { title: t('tracking.col.dispatch'), dataIndex: 'dispatchNo' },
    { title: t('tracking.col.order'), dataIndex: 'orderNo' },
    {
      title: t('tracking.col.status'),
      dataIndex: 'status',
      render: (status: string) => <Tag>{statusLabel(language, status)}</Tag>,
    },
    { title: t('tracking.col.carrier'), dataIndex: 'carrierName', render: (value) => value ?? t('common.dash') },
    { title: t('tracking.col.plate'), dataIndex: 'plateNo', render: (value) => value ?? t('common.dash') },
    { title: t('tracking.col.tracking'), dataIndex: 'trackingNo', render: (value) => value ?? t('common.dash') },
    { title: t('tracking.col.handedOverAt'), dataIndex: 'handedOverAt', render: (value) => value ?? t('common.dash') },
  ];

  return (
    <Space direction="vertical" size="large" style={{ width: '100%' }}>
      <div>
        <Typography.Title level={3}>{t('tracking.title')}</Typography.Title>
        <Typography.Text type="secondary">{t('tracking.subtitle')}</Typography.Text>
      </div>

      <Card>
        <Form
          form={form}
          layout="inline"
          onFinish={(values) => search.mutate(values)}
          style={{ gap: 12, flexWrap: 'wrap' }}
        >
          <Form.Item name="dispatchNo">
            <Input placeholder={t('tracking.placeholder.dispatch')} allowClear />
          </Form.Item>
          <Form.Item name="orderNo">
            <Input placeholder={t('tracking.placeholder.order')} allowClear />
          </Form.Item>
          <Form.Item name="trackingNo">
            <Input placeholder={t('tracking.placeholder.tracking')} allowClear />
          </Form.Item>
          <Button type="primary" htmlType="submit" loading={search.isPending}>
            {t('tracking.search')}
          </Button>
        </Form>
      </Card>

      {error && <Alert type="error" showIcon message={error} />}

      <Card>
        <Table
          rowKey="dispatchNo"
          columns={columns}
          dataSource={search.data ?? []}
          pagination={false}
          locale={{
            emptyText: search.isSuccess ? t('tracking.empty.none') : t('tracking.empty.initial'),
          }}
        />
      </Card>
    </Space>
  );
}
