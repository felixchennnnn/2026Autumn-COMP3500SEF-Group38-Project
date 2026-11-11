import { getStorage } from 'firebase-admin/storage';

/**
 * Cloud Functions emulator does not always propagate the Storage emulator
 * host to the Admin SDK. Set it before the Storage client is created so label
 * PDFs are uploaded to the local emulator during tests/demo.
 */
export function storageBucket() {
  if (process.env.FUNCTIONS_EMULATOR === 'true' && !process.env.STORAGE_EMULATOR_HOST) {
    process.env.STORAGE_EMULATOR_HOST = 'localhost:9199';
  }
  const projectId = process.env.GCLOUD_PROJECT ?? 'demo-wms';
  const bucketName = process.env.FIREBASE_STORAGE_BUCKET ?? `${projectId}.appspot.com`;
  return getStorage().bucket(bucketName);
}
