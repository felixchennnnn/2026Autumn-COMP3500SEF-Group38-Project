import { Segmented } from 'antd';
import { useI18n, type Language } from './LanguageProvider';

export function LanguageSwitch({ size = 'small' }: { size?: 'small' | 'middle' | 'large' }) {
  const { language, setLanguage, t } = useI18n();

  return (
    <Segmented<Language>
      size={size}
      value={language}
      onChange={(value) => setLanguage(value)}
      options={[
        { label: t('language.zh'), value: 'zh' },
        { label: t('language.en'), value: 'en' },
      ]}
    />
  );
}
