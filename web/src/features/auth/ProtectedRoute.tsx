import type { ReactNode } from 'react';
import { Navigate } from 'react-router-dom';
import { Alert, Spin } from 'antd';
import type { Role } from '@wms/shared';
import { useAuth } from './AuthProvider';
import { useI18n } from '../../i18n/LanguageProvider';

export function ProtectedRoute({
  roles,
  children,
}: {
  roles?: Role[];
  children: ReactNode;
}) {
  const { user, role, loading, error } = useAuth();
  const { t } = useI18n();

  if (loading) {
    return (
      <div style={{ display: 'grid', placeItems: 'center', minHeight: 240 }}>
        <Spin />
      </div>
    );
  }
  if (!user) return <Navigate to="/login" replace />;
  if (error) {
    return <Alert type="error" showIcon message={t('auth.permissionError')} description={error} />;
  }
  if (!role) return <Alert type="warning" showIcon message={t('auth.noRole')} />;
  if (roles && !roles.includes(role)) {
    return <Navigate to="/403" replace />;
  }
  return <>{children}</>;
}
