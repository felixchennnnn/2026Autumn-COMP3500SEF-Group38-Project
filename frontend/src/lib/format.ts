import type { Language } from '../i18n/LanguageProvider';

type DateLike = { toDate: () => Date };

function isDateLike(value: unknown): value is DateLike {
  return (
    typeof value === 'object' &&
    value !== null &&
    'toDate' in value &&
    typeof (value as DateLike).toDate === 'function'
  );
}

export function toDate(value: unknown): Date | null {
  if (value == null) return null;
  if (value instanceof Date) return value;
  if (isDateLike(value)) {
    const date = value.toDate();
    return Number.isNaN(date.getTime()) ? null : date;
  }
  if (typeof value === 'string' || typeof value === 'number') {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? null : date;
  }
  return null;
}

export function formatDateTime(value: unknown, language: Language): string {
  const date = toDate(value);
  if (!date) return '—';
  return date.toLocaleString(language === 'zh' ? 'zh-TW' : 'en-US');
}

export function formatDate(value: unknown, language: Language): string {
  const date = toDate(value);
  if (!date) return '—';
  return date.toLocaleDateString(language === 'zh' ? 'zh-TW' : 'en-US');
}

export function newIdempotencyKey(prefix: string): string {
  return `${prefix}-${crypto.randomUUID()}`;
}
