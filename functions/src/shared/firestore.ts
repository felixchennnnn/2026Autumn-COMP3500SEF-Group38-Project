import { initializeApp, getApps } from 'firebase-admin/app';
import {
  getFirestore,
  FieldValue,
  Timestamp,
} from 'firebase-admin/firestore';

if (!getApps().length) {
  initializeApp({ projectId: process.env.GCLOUD_PROJECT ?? 'demo-wms' });
}

export const db = getFirestore();
export { FieldValue, Timestamp };

/** YYYYMMDD in UTC; used for human-readable sequence numbers. */
export function dateKey(date = new Date()): string {
  return date.toISOString().slice(0, 10).replace(/-/g, '');
}
