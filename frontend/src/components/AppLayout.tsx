import { useMemo, useState } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import { Button, Layout, Menu, Select, Space, Tag, Typography, message } from 'antd';
import type { MenuProps } from 'antd';
import type { Role } from '@wms/shared';
import { useAuth } from '../features/auth/AuthProvider';
import { useI18n } from '../i18n/LanguageProvider';
import { LanguageSwitch } from '../i18n/LanguageSwitch';
import { roleLabel } from '../i18n/statusLabels';
import { roleHome } from '../lib/roles';

const { Header, Content, Sider } = Layout;

export function AppLayout() {
  const { user, role, roles, companyName, signOut, switchRole } = useAuth();
  const { t, language } = useI18n();
  const navigate = useNavigate();
  const location = useLocation();
  const [switchingRole, setSwitchingRole] = useState(false);

  const items = useMemo<MenuProps['items']>(() => {
    const base: MenuProps['items'] = [];
    if (role === 'CUSTOMER') {
      base.push({ key: '/customer/shipments', label: t('nav.myParcels') });
      return base;
    }
    if (role === 'COMPANY_ADMIN' || role === 'COMPANY_STAFF') {
      base.push(
        { key: '/company/orders', label: t('nav.companyOrders') },
        { key: '/company/inventory', label: t('nav.companyInventory') },
      );
      if (role === 'COMPANY_ADMIN') {
        base.push({ key: '/company/users', label: t('nav.companyUsers') });
      }
      return base;
    }
    if (role === 'PACKER') {
      base.push({ key: '/packer/pick-lists', label: t('nav.pickLists') });
    }
    if (role === 'LOGISTICS_COORDINATOR' || role === 'WAREHOUSE_MANAGER') {
      base.push(
        { key: '/coordinator/orders', label: t('nav.orders') },
        { key: '/coordinator/dispatch-orders', label: t('nav.dispatches') },
      );
    }
    if (role === 'WAREHOUSE_STAFF' || role === 'WAREHOUSE_MANAGER') {
      base.push({ key: '/inventory', label: t('nav.inventory') });
    }
    base.push({ key: '/tracking', label: t('nav.tracking') });
    if (role === 'WAREHOUSE_MANAGER') {
      base.push(
        { key: '/manager/overview', label: t('nav.overview') },
        { key: '/manager/master-data', label: t('nav.masterData') },
        { key: '/manager/allowed-users', label: t('nav.allowedUsers') },
        { key: '/manager/labels', label: t('nav.labels') },
        { key: '/admin/data', label: t('nav.dataInspector') },
      );
    }
    return base;
  }, [role, t]);

  const selectedKey =
    items?.find((item) => item && 'key' in item && location.pathname.startsWith(String(item.key)))
      ?.key?.toString() ??
    (role === 'CUSTOMER'
      ? '/customer/shipments'
      : role === 'COMPANY_ADMIN' || role === 'COMPANY_STAFF'
        ? '/company/orders'
        : '/tracking');

  async function handleRoleSwitch(nextRole: Role) {
    if (nextRole === role) return;
    setSwitchingRole(true);
    try {
      await switchRole(nextRole);
      // Full reload: the current page's guards must not render under the new
      // role between the claim refresh and the redirect (which would hit /403).
      window.location.replace(roleHome(nextRole));
    } catch (cause) {
      message.error(
        cause instanceof Error ? cause.message : t('nav.roleSwitchFailed'),
      );
    } finally {
      setSwitchingRole(false);
    }
  }

  return (
    <Layout style={{ minHeight: '100vh' }}>
      <Sider breakpoint="lg" collapsedWidth="0">
        <div className="brand">{t('app.shortTitle')}</div>
        <Menu
          theme="dark"
          mode="inline"
          selectedKeys={[selectedKey]}
          items={items}
          onClick={({ key }) => navigate(key)}
        />
      </Sider>
      <Layout>
        <Header className="app-header">
          <Typography.Text strong>{t('app.title')}</Typography.Text>
          <Space>
            <LanguageSwitch />
            {companyName && <Tag color="geekblue">{companyName}</Tag>}
            <Typography.Text type="secondary">{user?.email}</Typography.Text>
            {roles.length > 1 ? (
              <Select
                size="small"
                value={role ?? undefined}
                aria-label={t('nav.role')}
                loading={switchingRole}
                style={{ minWidth: 170 }}
                options={roles.map((item) => ({
                  value: item,
                  label: roleLabel(language, item),
                }))}
                onChange={(nextRole) => void handleRoleSwitch(nextRole)}
              />
            ) : (
              <Typography.Text code>
                {role ? roleLabel(language, role) : 'NO_ROLE'}
              </Typography.Text>
            )}
            <Button size="small" onClick={() => void signOut()}>
              {t('nav.signOut')}
            </Button>
          </Space>
        </Header>
        <Content style={{ padding: 24 }}>
          <Outlet />
        </Content>
      </Layout>
    </Layout>
  );
}
