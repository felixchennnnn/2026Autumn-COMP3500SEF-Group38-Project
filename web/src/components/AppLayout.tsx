import { useMemo } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import { Button, Layout, Menu, Space, Typography } from 'antd';
import type { MenuProps } from 'antd';
import { useAuth } from '../features/auth/AuthProvider';
import { useI18n } from '../i18n/LanguageProvider';
import { LanguageSwitch } from '../i18n/LanguageSwitch';

const { Header, Content, Sider } = Layout;

export function AppLayout() {
  const { user, role, signOut } = useAuth();
  const { t } = useI18n();
  const navigate = useNavigate();
  const location = useLocation();

  const items = useMemo<MenuProps['items']>(() => {
    const base: MenuProps['items'] = [];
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
        { key: '/manager/labels', label: t('nav.labels') },
        { key: '/admin/data', label: t('nav.dataInspector') },
      );
    }
    return base;
  }, [role, t]);

  const selectedKey =
    items?.find((item) => item && 'key' in item && location.pathname.startsWith(String(item.key)))
      ?.key?.toString() ?? '/tracking';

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
            <Typography.Text type="secondary">{user?.email}</Typography.Text>
            <Typography.Text code>{role ?? 'NO_ROLE'}</Typography.Text>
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
