import { getStorage } from 'firebase-admin/storage';

/**
 * Cloud Functions emulator does not always propagate the Storage emulator
 * host to the Admin SDK. Set it before the Storage client is created so label
 * PDFs are uploaded to the local emulator during tests/demo.
 */
function bucketFromFirebaseConfig(): string | undefined {
  try {
    const config = JSON.parse(process.env.FIREBASE_CONFIG ?? '{}') as {
      storageBucket?: string;
    };
    return config.storageBucket;
  } catch {
    return undefined;
  }
}

export function storageBucket() {
  const isEmulator = process.env.FUNCTIONS_EMULATOR === 'true';
  if (isEmulator && !process.env.STORAGE_EMULATOR_HOST) {
    process.env.STORAGE_EMULATOR_HOST = 'localhost:9199';
  }
  const projectId = process.env.GCLOUD_PROJECT ?? 'demo-wms';
  const bucketName =
    process.env.FIREBASE_STORAGE_BUCKET ??
    bucketFromFirebaseConfig() ??
    // New Firebase projects use .firebasestorage.app; emulator uses .appspot.com.
    (isEmulator ? `${projectId}.appspot.com` : `${projectId}.firebasestorage.app`);
  return getStorage().bucket(bucketName);
}
