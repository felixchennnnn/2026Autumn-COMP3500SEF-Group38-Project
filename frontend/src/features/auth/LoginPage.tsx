import { useState } from 'react';
import { Navigate } from 'react-router-dom';
import {
  Alert,
  Button,
  Card,
  Divider,
  Form,
  Input,
  Space,
  Typography,
} from 'antd';
import { useAuth } from './AuthProvider';
import { roleHome } from '../../lib/roles';
import { useI18n } from '../../i18n/LanguageProvider';
import { LanguageSwitch } from '../../i18n/LanguageSwitch';

const showEmailLogin =
  import.meta.env.DEV || import.meta.env.VITE_ENABLE_EMAIL_LOGIN === 'true';
const useEmulator = import.meta.env.VITE_USE_EMULATOR === 'true';

/** Google "G" mark for the sign-in button (no extra dependency). */
function GoogleIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
      <path
        fill="#FFC107"
        d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.9 1.2 8.1 3.1l5.7-5.7C34.1 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"
      />
      <path
        fill="#FF3D00"
        d="M6.3 14.7l6.6 4.8C14.7 15.1 18.9 12 24 12c3.1 0 5.9 1.2 8.1 3.1l5.7-5.7C34.1 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"
      />
      <path
        fill="#4CAF50"
        d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.1 0-9.5-3.3-11.1-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z"
      />
      <path
        fill="#1976D2"
        d="M43.6 20.5H42V20H24v8h11.3c-.8 2.3-2.2 4.2-4.1 5.6l6.2 5.2C37 41.2 44 36 44 24c0-1.3-.1-2.4-.4-3.5z"
      />
    </svg>
  );
}

export function LoginPage() {
  const {
    user,
    role,
    loading,
    error,
    errorKind,
    signInWithGoogle,
    signInWithEmail,
    signOut,
    refreshRole,
  } = useAuth();
  const { t } = useI18n();
  const [submitting, setSubmitting] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  if (!loading && user && role) return <Navigate to={roleHome(role)} replace />;

  const signedInButBlocked = !!user && !role && !!error;

  function googleErrorMessage(cause: unknown): string {
    const code = (cause as { code?: string } | null)?.code;
    switch (code) {
      case 'auth/operation-not-allowed':
      case 'auth/configuration-not-found':
        return t('login.error.providerDisabled');
      case 'auth/unauthorized-domain':
        return t('login.error.unauthorizedDomain');
      case 'auth/popup-blocked':
        return t('login.error.popupBlocked');
      case 'auth/popup-closed-by-user':
      case 'auth/cancelled-popup-request':
        return t('login.error.popupClosed');
      case 'auth/account-exists-with-different-credential':
        return t('login.error.accountExists');
      case 'auth/user-disabled':
        return t('login.error.userDisabled');
      case 'auth/network-request-failed':
        return t('login.error.network');
      default:
        return cause instanceof Error ? cause.message : t('login.googleFailed');
    }
  }

  function emailErrorMessage(cause: unknown): string {
    const code = (cause as { code?: string } | null)?.code;
    switch (code) {
      case 'auth/invalid-email':
        return t('login.error.invalidEmail');
      case 'auth/invalid-credential':
      case 'auth/wrong-password':
      case 'auth/user-not-found':
        return t('login.error.invalidCredentials');
      case 'auth/too-many-requests':
        return t('login.error.tooManyRequests');
      case 'auth/user-disabled':
        return t('login.error.userDisabled');
      case 'auth/network-request-failed':
        return t('login.error.network');
      default:
        return cause instanceof Error ? cause.message : t('login.emailFailed');
    }
  }

  const handleEmailLogin = async (values: { email: string; password: string }) => {
    setSubmitting(true);
    setLocalError(null);
    try {
      await signInWithEmail(values.email, values.password);
    } catch (cause) {
      setLocalError(emailErrorMessage(cause));
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleLogin = async () => {
    setSubmitting(true);
    setLocalError(null);
    try {
      await signInWithGoogle();
    } catch (cause) {
      setLocalError(googleErrorMessage(cause));
    } finally {
      setSubmitting(false);
    }
  };

  const blockedTitle =
    errorKind === 'EMAIL_NOT_ALLOWED'
      ? t('login.notAllowed.title')
      : errorKind === 'EMAIL_NOT_VERIFIED'
        ? t('login.emailNotVerified.title')
        : errorKind === 'ROLE_NOT_ASSIGNED'
          ? t('login.noRole.title')
          : t('login.roleFailed');
  const blockedBody =
    errorKind === 'EMAIL_NOT_ALLOWED'
      ? t('login.notAllowed.body')
      : errorKind === 'EMAIL_NOT_VERIFIED'
        ? t('login.emailNotVerified.body')
        : errorKind === 'ROLE_NOT_ASSIGNED'
          ? t('login.noRole.body')
          : t('login.roleSyncFailed.body');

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

          {signedInButBlocked ? (
            <Space direction="vertical" size="middle" style={{ width: '100%' }}>
              <Alert
                type={
                  errorKind === 'EMAIL_NOT_ALLOWED' || errorKind === 'EMAIL_NOT_VERIFIED'
                    ? 'warning'
                    : 'error'
                }
                showIcon
                message={blockedTitle}
                description={
                  <Space direction="vertical" size={4}>
                    <span>{blockedBody}</span>
                    {user?.email && (
                      <Typography.Text code copyable>
                        {user.email}
                      </Typography.Text>
                    )}
                    {errorKind === 'ROLE_SYNC_FAILED' && error && (
                      <Typography.Text type="secondary">{error}</Typography.Text>
                    )}
                  </Space>
                }
              />
              <Space>
                <Button type="primary" onClick={() => void refreshRole()}>
                  {t('login.retry')}
                </Button>
                <Button onClick={() => void signOut()}>
                  {t('login.signOutSwitch')}
                </Button>
              </Space>
            </Space>
          ) : (
            <>
              {localError && <Alert type="error" showIcon message={localError} />}

              <Button
                type="primary"
                size="large"
                block
                loading={submitting}
                icon={<GoogleIcon />}
                onClick={() => void handleGoogleLogin()}
              >
                {t('login.google')}
              </Button>

              {useEmulator && (
                <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                  {t('login.emulatorGoogleHint')}
                </Typography.Text>
              )}

              {showEmailLogin && (
                <>
                  <Divider>{t('login.emulatorDivider')}</Divider>
                  <Form
                    layout="vertical"
                    initialValues={{ email: 'packer@wms.local', password: 'Dev@12345' }}
                    onFinish={handleEmailLogin}
                  >
                    <Form.Item
                      name="email"
                      label={t('login.email')}
                      rules={[{ required: true }]}
                    >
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
            </>
          )}
        </Space>
      </Card>
    </div>
  );
}
