import { FirestoreInventoryPort } from './firestore-inventory';
import type { InventoryPort } from './inventory.port';

export type {
  ConsumeInput,
  ConsumeItemPlan,
  ConsumePlan,
  InventoryPort,
} from './inventory.port';
export { FirestoreInventoryPort } from './firestore-inventory';
export { FakeInventoryPort } from './fake-inventory';

/**
 * Production binding. Replace the class here when E ships the real inventory
 * module; the callable code only depends on the InventoryPort interface.
 */
export const inventoryPort: InventoryPort = new FirestoreInventoryPort();
