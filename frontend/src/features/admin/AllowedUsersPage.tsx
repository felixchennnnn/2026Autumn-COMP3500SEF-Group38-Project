import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Alert,
  Button,
  Card,
  Form,
  Input,
  Modal,
  Select,
  Space,
  Switch,
  Table,
  Tag,
  Typography,
  message,
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { ROLES, type AllowedUserSummary, type Role } from '@wms/shared';
import { callFunction } from '../../lib/functions';
import { functionErrorMessage } from '../../lib/function-errors';
import { useAuth } from '../auth/AuthProvider';
import { useI18n } from '../../i18n/LanguageProvider';
import { roleLabel } from '../../i18n/statusLabels';
import { formatDateTime } from '../../lib/format';

interface AllowedUserFormValues {
  email: string;
  name: string;
  roles: Role[];
  active: boolean;
  companyId?: string;
}

const COMPANY_ROLES: Role[] = ['COMPANY_ADMIN', 'COMPANY_STAFF'];
const isCompanyRole = (role: Role) => COMPANY_ROLES.includes(role);

export function AllowedUsersPage() {
  const { t, language } = useI18n();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<AllowedUserSummary | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [form] = Form.useForm<AllowedUserFormValues>();
  const watchedRoles = Form.useWatch('roles', form) ?? [];
  const needsCompany = watchedRoles.some((role: Role) => isCompanyRole(role));
  const editingSelf =
    !!editing && !!user?.email && editing.email.toLowerCase() === user.email.toLowerCase();

  const usersQuery = useQuery({
    queryKey: ['allowedUsers'],
    queryFn: () =>
      callFunction<Record<string, never>, { users: AllowedUserSummary[] }>(
        'listAllowedUsers',
        {},
      ),
  });

  const allUsers = usersQuery.data?.users ?? [];
  const hasActivePacker = allUsers.some(
    (row) => row.active && row.roles.includes('PACKER'),
  );
  const query = search.trim().toLowerCase();
  const users = allUsers.filter(
    (row) =>
      !query ||
      row.email.toLowerCase().includes(query) ||
      row.name.toLowerCase().includes(query),
  );

  const upsert = useMutation({
    mutationFn: (values: AllowedUserFormValues) => {
      const roles = values.roles ?? [];
      const companyRole = roles.some(isCompanyRole);
      return callFunction<Record<string, unknown>, { user: AllowedUserSummary }>(
        'upsertAllowedUser',
        {
          email: values.email.trim(),
          name: values.name.trim(),
          roles,
          active: values.active,
          ...(companyRole && values.companyId?.trim()
            ? { companyId: values.companyId.trim() }
            : {}),
        },
      );
    },
    onSuccess: () => {
      setFormError(null);
      setActionError(null);
      message.success(t('allowedUsers.saveSuccess'));
      setModalOpen(false);
      setEditing(null);
      form.resetFields();
      void queryClient.invalidateQueries({ queryKey: ['allowedUsers'] });
    },
    onError: (error) => {
      setFormError(functionErrorMessage(error, t));
    },
  });

  function openCreate() {
    setEditing(null);
    setFormError(null);
    setModalOpen(true);
    form.resetFields();
    form.setFieldsValue({ roles: ['WAREHOUSE_STAFF'], active: true });
  }

  function openEdit(row: AllowedUserSummary) {
    setEditing(row);
    setFormError(null);
    setModalOpen(true);
    form.resetFields();
    form.setFieldsValue({
      email: row.email,
      name: row.name,
      roles: row.roles,
      active: row.active,
      companyId: row.companyId ?? undefined,
    });
  }

  const columns: ColumnsType<AllowedUserSummary> = [
    {
      title: t('allowedUsers.col.email'),
      dataIndex: 'email',
      width: 260,
      render: (email: string) => (
        <Typography.Text copyable style={{ whiteSpace: 'nowrap' }}>
          {email}
        </Typography.Text>
      ),
    },
    {
      title: t('allowedUsers.col.name'),
      dataIndex: 'name',
      render: (name: string, row) => (
        <Space size={4} wrap>
          <span>{name}</span>
          {row.selfProvisioned && (
            <Tag color="cyan">{t('allowedUsers.selfProvisioned')}</Tag>
          )}
        </Space>
      ),
    },
    {
      title: t('allowedUsers.col.roles'),
      dataIndex: 'roles',
      render: (roles: Role[]) => (
        <Space size={[0, 4]} wrap>
          {roles.length > 0 ? (
            roles.map((role) => (
              <Tag key={role} color={role === 'WAREHOUSE_MANAGER' ? 'gold' : 'blue'}>
                {roleLabel(language, role)}
              </Tag>
            ))
          ) : (
            <Tag color="red">{t('allowedUsers.noRoles')}</Tag>
          )}
        </Space>
      ),
    },
    {
      title: t('allowedUsers.col.company'),
      dataIndex: 'companyName',
      render: (companyName: string | null | undefined, row) =>
        companyName ?? row.companyId ?? t('common.dash'),
    },
    {
      title: t('allowedUsers.col.active'),
      dataIndex: 'active',
      width: 100,
      render: (active: boolean) => (
        <Tag color={active ? 'green' : 'default'}>
          {active ? t('allowedUsers.active') : t('allowedUsers.inactive')}
        </Tag>
      ),
    },
    {
      title: t('allowedUsers.col.updatedAt'),
      dataIndex: 'updatedAt',
      width: 190,
      render: (value: string | null) => formatDateTime(value, language),
    },
    {
      title: t('common.actions'),
      key: 'actions',
      width: 100,
      render: (_, row) => (
        <Button size="small" onClick={() => openEdit(row)}>
          {t('common.edit')}
        </Button>
      ),
    },
  ];

  return (
    <Space direction="vertical" size="large" style={{ width: '100%' }}>
      <div>
        <Space align="center" wrap>
          <Typography.Title level={3} style={{ marginBottom: 0 }}>
            {t('allowedUsers.title')}
          </Typography.Title>
          <Button type="primary" size="small" onClick={openCreate}>
            {t('allowedUsers.create')}
          </Button>
        </Space>
        <Typography.Paragraph type="secondary" style={{ marginBottom: 0 }}>
          {t('allowedUsers.subtitle')}
        </Typography.Paragraph>
      </div>

      <Alert
        type="info"
        showIcon
        message={t('allowedUsers.hintTitle')}
        description={t('allowedUsers.hintBody')}
      />

      {usersQuery.data && !hasActivePacker && (
        <Alert
          type="warning"
          showIcon
          message={t('allowedUsers.noPackerTitle')}
          description={t('allowedUsers.noPackerBody')}
        />
      )}

      {(actionError || usersQuery.error) && (
        <Alert
          type="error"
          showIcon
          closable
          message={actionError ?? t('allowedUsers.loadError')}
          description={
            !actionError && usersQuery.error
              ? functionErrorMessage(usersQuery.error, t)
              : undefined
          }
          onClose={() => setActionError(null)}
        />
      )}

      <Card>
        <Space direction="vertical" size="middle" style={{ width: '100%' }}>
          <Input.Search
            allowClear
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder={t('allowedUsers.search')}
            style={{ maxWidth: 360 }}
          />
          <Table
            rowKey="email"
            columns={columns}
            dataSource={users}
            loading={usersQuery.isLoading}
            pagination={{ pageSize: 20, hideOnSinglePage: true }}
            scroll={{ x: 'max-content' }}
            locale={{ emptyText: t('allowedUsers.empty') }}
          />
        </Space>
      </Card>

      <Modal
        title={editing ? t('allowedUsers.editTitle') : t('allowedUsers.createTitle')}
        open={modalOpen}
        confirmLoading={upsert.isPending}
        okText={t('allowedUsers.save')}
        cancelText={t('common.cancel')}
        onCancel={() => {
          setModalOpen(false);
          setEditing(null);
          setFormError(null);
          form.resetFields();
        }}
        onOk={() => form.submit()}
      >
        {formError && (
          <Alert
            type="error"
            showIcon
            message={formError}
            style={{ marginBottom: 16 }}
          />
        )}
        <Form
          form={form}
          layout="vertical"
          onFinish={(values) => upsert.mutate(values)}
        >
          <Form.Item
            name="email"
            label={t('allowedUsers.email')}
            extra={t('allowedUsers.emailHint')}
            rules={[{ required: true, type: 'email' }]}
          >
            <Input autoComplete="off" disabled={!!editing} />
          </Form.Item>
          <Form.Item
            name="name"
            label={t('allowedUsers.name')}
            rules={[{ required: true }]}
          >
            <Input maxLength={200} />
          </Form.Item>
          <Form.Item
            name="roles"
            label={t('allowedUsers.roles')}
            extra={
              editingSelf
                ? t('allowedUsers.selfHint')
                : t('allowedUsers.rolesHint')
            }
            rules={[{ required: true, message: t('allowedUsers.rolesRequired') }]}
          >
            <Select
              mode="multiple"
              allowClear
              options={ROLES.map((role) => ({
                value: role,
                label: roleLabel(language, role),
              }))}
            />
          </Form.Item>
          {needsCompany && (
            <Form.Item
              name="companyId"
              label={t('allowedUsers.companyId')}
              extra={t('allowedUsers.companyIdHint')}
              rules={[{ required: true }]}
            >
              <Input autoComplete="off" placeholder="MU_CLOTHING" />
            </Form.Item>
          )}
          <Form.Item
            name="active"
            label={t('allowedUsers.activeLabel')}
            valuePropName="checked"
            extra={
              editingSelf ? t('allowedUsers.selfActiveHint') : t('allowedUsers.activeHint')
            }
          >
            <Switch disabled={editingSelf} />
          </Form.Item>
        </Form>
      </Modal>
    </Space>
  );
}
