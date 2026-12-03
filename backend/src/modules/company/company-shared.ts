import type { QueryDocumentSnapshot, DocumentData } from 'firebase-admin/firestore';

export interface LocationBalance {
  locationCode: string;
  qty: number;
}

export interface LocationAllocation {
  locationCode: string;
  qty: number;
}

/**
 * Split a required quantity across physical bins in deterministic
 * locationCode order. Returns null when the bins cannot cover the quantity.
 */
export function allocateLocations(
  locations: LocationBalance[],
  required: number,
): LocationAllocation[] | null {
  if (!Number.isInteger(required) || required <= 0) return null;
  const sorted = [...locations].sort((a, b) =>
    a.locationCode.localeCompare(b.locationCode),
  );
  const total = sorted.reduce((sum, location) => sum + location.qty, 0);
  if (total < required) return null;

  const allocations: LocationAllocation[] = [];
  let remaining = required;
  for (const location of sorted) {
    if (remaining === 0) break;
    if (location.qty <= 0) continue;
    const take = Math.min(remaining, location.qty);
    allocations.push({ locationCode: location.locationCode, qty: take });
    remaining -= take;
  }
  return allocations;
}

export function timestampMs(value: unknown): number {
  if (!value) return 0;
  if (typeof value === 'object' && value !== null && 'toDate' in value) {
    return (value as { toDate: () => Date }).toDate().getTime();
  }
  if (value instanceof Date) return value.getTime();
  return 0;
}

export function toIso(value: unknown): string | null {
  if (!value) return null;
  if (typeof value === 'string') return value;
  if (typeof value === 'object' && value !== null && 'toDate' in value) {
    return (value as { toDate: () => Date }).toDate().toISOString();
  }
  if (value instanceof Date) return value.toISOString();
  return null;
}

export function latestDispatch(
  docs: QueryDocumentSnapshot<DocumentData>[],
  activeDispatchNo: string | null,
): QueryDocumentSnapshot<DocumentData> | null {
  if (activeDispatchNo) {
    const active = docs.find((doc) => doc.id === activeDispatchNo);
    if (active) return active;
  }
  const sorted = [...docs].sort(
    (a, b) => timestampMs(b.get('updatedAt')) - timestampMs(a.get('updatedAt')),
  );
  return sorted.find((doc) => doc.get('status') !== 'CANCELLED') ?? sorted[0] ?? null;
}
