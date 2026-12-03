import { FieldValue } from 'firebase-admin/firestore';
import type { Role } from './domain';

export interface AuditInput {
  actorUid: string;
  actorRole: Role;
  action: string;
  entityType: string;
  entityId: string;
  before?: unknown;
  after?: unknown;
  requestId?: string | null;
}

export function auditData(input: AuditInput) {
  return {
    actorUid: input.actorUid,
    actorRole: input.actorRole,
    action: input.action,
    entityType: input.entityType,
    entityId: input.entityId,
    before: input.before ?? null,
    after: input.after ?? null,
    requestId: input.requestId ?? null,
    createdAt: FieldValue.serverTimestamp(),
  };
}
