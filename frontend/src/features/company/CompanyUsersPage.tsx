import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Alert,
  Button,
  Card,
  Form,
  Input,
  Modal,
  Popconfirm,
  Space,
  Table,
  Tag,
  Typography,
  message,
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import type { CompanyUserSummary } from '@wms/shared';
import { callFunction } from '../../lib/functions';
import { useAuth } from '../auth/AuthProvider';
import { useI18n } from '../../i18n/LanguageProvider';
import { roleLabel } from '../../i18n/statusLabels';
import { formatDateTime } from '../../lib/format';

interface CreateUserValues {
  name: string;
  email: string;
  password: string;
}

export function CompanyUsersPage() {
  const { t, language } = useI18n();
  const { companyName } = useAuth();
  const queryClient = useQueryClient();
  const [createOpen, setCreateOpen] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [createError, setCreateError] = useState<string | null>(null);
  const [form] = Form.useForm<CreateUserValues>();

  const usersQuery = useQuery({
    queryKey: ['companyUsers'],
    queryFn: () =>
      callFunction<Record<string, never>, { users: CompanyUserSummary[] }>(
        'listCompanyUsers',
        {},
      ),
  });

  const users = usersQuery.data?.users ?? [];

  function invalidate() {
    void queryClient.invalidateQueries({ queryKey: ['companyUsers'] });
  }

  const createUser = useMutation({
    mutationFn: (values: CreateUserValues) =>
      callFunction<
        CreateUserValues,
        { uid: string; email: string; name: string; role: string; active: boolean }
      >('createCompanyUser', {
        email: values.email.trim(),
        name: values.name.trim(),
        password: values.password,
      }),
    onSuccess: () => {
      setCreateError(null);
      setActionError(null);
      message.success(t('company.users.createSuccess'));
      setCreateOpen(false);
      form.resetFields();
      invalidate();
    },
    onError: (error) => {
      setCreateError(error instanceof Error ? error.message : t('company.users.createError'));
    },
  });

  const setActive = useMutation({
    mutationFn: (input: { uid: string; active: boolean }) =>
      callFunction<{ uid: string; active: boolean }, { uid: string; active: boolean }>(
        'setCompanyUserActive',
        input,
      ),
    onSuccess: (_result, variables) => {
      setActionError(null);
      message.success(
        variables.active
          ? t('company.users.enableSuccess')
          : t('company.users.disableSuccess'),
      );
      invalidate();
    },
    onError: (error) => {
      setActionError(error instanceof Error ? error.message : t('company.users.updateError'));
    },
  });

  const columns: ColumnsType<CompanyUserSummary> = [
    { title: t('company.users.col.email'), dataIndex: 'email' },
    { title: t('company.users.col.name'), dataIndex: 'name' },
    {
      title: t('company.users.col.role'),
      dataIndex: 'role',
      width: 180,
      render: (role: CompanyUserSummary['role']) => (
        <Tag color={role === 'COMPANY_ADMIN' ? 'geekblue' : 'blue'}>
          {roleLabel(language, role)}
        </Tag>
      ),
    },
    {
      title: t('company.users.col.active'),
      dataIndex: 'active',
      width: 100,
      render: (active: boolean) => (
        <Tag color={active ? 'green' : 'default'}>
          {active ? t('common.yes') : t('common.no')}
        </Tag>
      ),
    },
    {
      title: t('company.users.col.createdAt'),
      dataIndex: 'createdAt',
      width: 190,
      render: (value: string | null) => formatDateTime(value, language),
    },
    {
      title: t('company.users.col.actions'),
      key: 'actions',
      width: 120,
      render: (_, row) => {
        if (row.role !== 'COMPANY_STAFF') return t('common.dash');
        const nextActive = !row.active;
        return (
          <Popconfirm
            title={
              nextActive
                ? t('company.users.enable')
                : t('company.users.deactivateConfirm')
            }
            okText={t('common.confirm')}
            cancelText={t('common.cancel')}
            onConfirm={() => setActive.mutate({ uid: row.uid, active: nextActive })}
          >
            <Button size="small" danger={!nextActive}>
              {nextActive ? t('company.users.enable') : t('company.users.disable')}
            </Button>
          </Popconfirm>
        );
      },
    },
  ];

  return (
    <Space direction="vertical" size="large" style={{ width: '100%' }}>
      <div>
        <Space align="center" wrap>
          <Typography.Title level={3} style={{ marginBottom: 0 }}>
            {t('company.users.title')}
          </Typography.Title>
          {companyName && <Tag color="geekblue">{companyName}</Tag>}
          <Button type="primary" size="small" onClick={() => setCreateOpen(true)}>
            {t('company.users.create')}
          </Button>
        </Space>
        <Typography.Paragraph type="secondary" style={{ marginBottom: 0 }}>
          {t('company.users.subtitle')}
        </Typography.Paragraph>
      </div>

      {(actionError || usersQuery.error) && (
        <Alert
          type="error"
          showIcon
          closable
          message={actionError ?? t('company.users.loadError')}
          description={
            !actionError && usersQuery.error instanceof Error
              ? usersQuery.error.message
              : undefined
          }
          onClose={() => setActionError(null)}
        />
      )}

      <Card>
        <Table
          rowKey="uid"
          columns={columns}
          dataSource={users}
          loading={usersQuery.isLoading}
          pagination={false}
          locale={{ emptyText: t('company.users.empty') }}
        />
      </Card>

      <Modal
        title={t('company.users.createTitle')}
        open={createOpen}
        destroyOnClose
        confirmLoading={createUser.isPending}
        okText={t('company.users.submit')}
        cancelText={t('common.cancel')}
        onCancel={() => {
          setCreateOpen(false);
          setCreateError(null);
          form.resetFields();
        }}
        onOk={() => form.submit()}
      >
        <Typography.Paragraph type="secondary">
          {t('company.users.createIntro')}
        </Typography.Paragraph>
        {createError && <Alert type="error" showIcon message={createError} />}
        <Form form={form} layout="vertical" onFinish={(values) => createUser.mutate(values)}>
          <Form.Item
            name="name"
            label={t('company.users.name')}
            rules={[{ required: true }]}
          >
            <Input maxLength={200} />
          </Form.Item>
          <Form.Item
            name="email"
            label={t('company.users.email')}
            rules={[{ required: true, type: 'email' }]}
          >
            <Input autoComplete="off" />
          </Form.Item>
          <Form.Item
            name="password"
            label={t('company.users.password')}
            extra={t('company.users.passwordHint')}
            rules={[
              { required: true, min: 8, message: t('company.users.passwordHint') },
            ]}
          >
            <Input.Password autoComplete="new-password" />
          </Form.Item>
        </Form>
      </Modal>
    </Space>
  );
}
