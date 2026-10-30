import type {
  DispatchStatus,
  OrderStatus,
  PackageStatus,
  PickListStatus,
  TrackingEventStatus,
} from './statuses';
import type { Role } from './roles';

export interface UserDoc {
  uid: string;
  email: string;
  name: string;
  role: Role;
  active: boolean;
}

export interface OrderDoc {
  orderNo: string;
  status: OrderStatus;
  customerName: string;
  warehouseId: string;
  hasShortage: boolean;
  version: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface OrderItemDoc {
  orderItemId: string;
  skuId: string;
  skuCode: string;
  name: string;
  requiredQty: number;
  pickedQty: number;
  packagedQty: number;
  packedQty: number;
}

export interface PickListDoc {
  pickListNo: string;
  orderNo: string;
  assigneeId: string;
  assigneeName: string;
  status: PickListStatus;
  version: number;
  startedAt?: unknown;
  completedAt?: unknown;
}

export interface PickListItemDoc {
  orderItemId: string;
  skuCode: string;
  name: string;
  locationCode: string;
  requiredQty: number;
  pickedQty: number;
  shortQty: number;
  shortageReason?: string;
  shortageNote?: string;
}

export interface PackageDoc {
  packageNo: string;
  orderNo: string;
  status: PackageStatus;
  note?: string;
  weightKg?: number;
  lengthCm?: number;
  widthCm?: number;
  heightCm?: number;
  sealedAt?: unknown;
  version: number;
}

export interface DispatchDoc {
  dispatchNo: string;
  orderNo: string;
  status: DispatchStatus;
  carrierId?: string;
  carrierName?: string;
  fleetId?: string;
  plateNo?: string;
  pickupAt?: unknown;
  trackingNo?: string;
  handedOverAt?: unknown;
  version: number;
}

export interface TrackingEventDoc {
  status: TrackingEventStatus;
  location?: string;
  description?: string;
  occurredAt: unknown;
  source: 'MANUAL' | 'SEED' | 'CARRIER';
  externalEventId?: string;
}

export interface CargoHandoverDoc {
  dispatchNo: string;
  orderNo: string;
  confirmedBy: string;
  receiverName: string;
  handoverAt: unknown;
  note?: string;
  hasDiscrepancy: boolean;
  discrepancyNote?: string;
  signaturePath?: string;
}

export interface DispatchSummary {
  dispatchNo: string;
  orderNo: string;
  status: DispatchStatus;
  carrierName?: string;
  plateNo?: string;
  trackingNo?: string;
  handedOverAt?: string | null;
  updatedAt?: string | null;
}
