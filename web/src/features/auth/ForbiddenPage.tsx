import { Button, Result } from 'antd';
import { useNavigate } from 'react-router-dom';
import { useI18n } from '../../i18n/LanguageProvider';

export function ForbiddenPage() {
  const navigate = useNavigate();
  const { t } = useI18n();
  return (
    <Result
      status="403"
      title="403"
      subTitle={t('forbidden.subtitle')}
      extra={
        <Button type="primary" onClick={() => navigate(-1)}>
          {t('forbidden.back')}
        </Button>
      }
    />
  );
}
