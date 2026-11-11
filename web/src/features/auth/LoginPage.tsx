import { useState } from 'react';
import { Navigate } from 'react-router-dom';
import { Alert, Button, Card, Divider, Form, Input, Space, Typography } from 'antd';
import { useAuth } from './AuthProvider';
import { roleHome } from '../../lib/roles';
import { useI18n } from '../../i18n/LanguageProvider';
import { LanguageSwitch } from '../../i18n/LanguageSwitch';

const showEmailLogin =
  import.meta.env.DEV || import.meta.env.VITE_ENABLE_EMAIL_LOGIN === 'true';

export function LoginPage() {
  const { user, role, loading, error, signInWithGoogle, signInWithEmail } = useAuth();
  const { t } = useI18n();
  const [submitting, setSubmitting] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  if (!loading && user && role) return <Navigate to={roleHome(role)} replace />;

  const handleEmailLogin = async (values: { email: string; password: string }) => {
    setSubmitting(true);
    setLocalError(null);
    try {
      await signInWithEmail(values.email, values.password);
    } catch (cause) {
      setLocalError(cause instanceof Error ? cause.message : t('login.emailFailed'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="login-shell">
      <div className="login-lang">
        <LanguageSwitch size="middle" />
      </div>
      <Card style={{ width: 420 }}>
        <Space direction="vertical" size="large" style={{ width: '100%' }}>
          <div>
            <Typography.Title level={3} style={{ marginBottom: 0 }}>
              {t('app.shortTitle')}
            </Typography.Title>
            <Typography.Text type="secondary">{t('app.subtitle')}</Typography.Text>
          </div>

          {(error || localError) && (
            <Alert type="error" showIcon message={error ?? localError} />
          )}

          <Button
            type="primary"
            size="large"
            block
            loading={submitting}
            onClick={async () => {
              setSubmitting(true);
              setLocalError(null);
              try {
                await signInWithGoogle();
              } catch (cause) {
                setLocalError(cause instanceof Error ? cause.message : t('login.googleFailed'));
              } finally {
                setSubmitting(false);
              }
            }}
          >
            {t('login.google')}
          </Button>

          {showEmailLogin && (
            <>
              <Divider>{t('login.emulatorDivider')}</Divider>
              <Form
                layout="vertical"
                initialValues={{ email: 'packer@wms.local', password: 'Dev@12345' }}
                onFinish={handleEmailLogin}
              >
                <Form.Item name="email" label={t('login.email')} rules={[{ required: true }]}>
                  <Input autoComplete="username" />
                </Form.Item>
                <Form.Item
                  name="password"
                  label={t('login.password')}
                  rules={[{ required: true }]}
                >
                  <Input.Password autoComplete="current-password" />
                </Form.Item>
                <Button htmlType="submit" block loading={submitting}>
                  {t('login.testAccount')}
                </Button>
              </Form>
            </>
          )}
        </Space>
      </Card>
    </div>
  );
}
