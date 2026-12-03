import type { TranslationKey } from '../i18n/translations';

type Translate = (key: TranslationKey) => string;

/**
 * User-facing messages for callable failures. Domain errors carry
 * `details.code` and often `details.reason`; map the reason first because it
 * is more specific (e.g. INVALID_STATE + NO_PACKER_AVAILABLE).
 */
const REASON_KEYS: Record<string, TranslationKey> = {
  NO_PACKER_AVAILABLE: 'error.noPackerAvailable',
  COMPANY_INACTIVE: 'error.companyInactive',
  LAST_PACKER_ROLE: 'error.lastPackerRole',
  CANNOT_DEMOTE_SELF: 'error.cannotDemoteSelf',
  ORDER_IN_PROGRESS: 'error.orderInProgress',
  SKU_INACTIVE: 'error.skuInactive',
  SKU_NOT_FOUND: 'error.skuNotFound',
  INVENTORY_NOT_FOUND: 'error.inventoryNotFound',
  EMAIL_NOT_ALLOWED: 'error.emailNotAllowed',
  ROLE_NOT_ASSIGNED: 'error.roleNotAssigned',
};

const CODE_KEYS: Record<string, TranslationKey> = {
  INSUFFICIENT_AVAILABLE_STOCK: 'error.insufficientStock',
  IDEMPOTENCY_KEY_REUSED: 'error.idempotencyKeyReused',
  VERSION_CONFLICT: 'error.versionConflict',
  INVALID_STATE: 'error.invalidState',
  FORBIDDEN: 'error.forbidden',
  UNAUTHORIZED: 'error.unauthorized',
  NOT_FOUND: 'error.notFound',
  VALIDATION_ERROR: 'error.validation',
};

interface ErrorDetails {
  code?: unknown;
  reason?: unknown;
  message?: unknown;
  shortages?: unknown;
}

function detailsOf(error: unknown): ErrorDetails | null {
  const raw = (error as { details?: unknown } | null | undefined)?.details;
  const candidates = Array.isArray(raw) ? raw : [raw];
  for (const candidate of candidates) {
    if (candidate && typeof candidate === 'object') {
      return candidate as ErrorDetails;
    }
  }
  return null;
}

function shortageText(raw: unknown): string {
  if (!Array.isArray(raw)) return '';
  return raw
    .map((item) => {
      const shortage = item as { skuId?: unknown; required?: unknown; available?: unknown };
      return typeof shortage?.skuId === 'string'
        ? `${shortage.skuId} (${String(shortage.available ?? '?')}/${String(
            shortage.required ?? '?',
          )})`
        : null;
    })
    .filter((item): item is string => Boolean(item))
    .join(', ');
}

export function functionErrorMessage(error: unknown, t: Translate): string {
  const details = detailsOf(error);
  const reason = typeof details?.reason === 'string' ? details.reason : null;
  const code = typeof details?.code === 'string' ? details.code : null;

  if (reason && REASON_KEYS[reason]) return t(REASON_KEYS[reason]!);
  if (typeof details?.message === 'string' && details.message.trim()) {
    return details.message;
  }

  const key = code ? CODE_KEYS[code] : undefined;
  if (key) {
    if (code === 'INSUFFICIENT_AVAILABLE_STOCK') {
      const shortages = shortageText(details?.shortages);
      if (shortages) return `${t(key)} (${shortages})`;
    }
    return t(key);
  }

  return error instanceof Error && error.message
    ? error.message
    : t('error.generic');
}
