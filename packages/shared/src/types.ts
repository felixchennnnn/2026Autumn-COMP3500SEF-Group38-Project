import type {
  CycleCountStatus,
  DispatchStatus,
  InventoryMovementType,
  OrderStatus,
  PackageStatus,
  PickListStatus,
  StockAdjustmentReason,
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
  /** De-identified destination printed on package labels. */
  destination?: string;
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
  lat?: number;
  lng?: number;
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

export interface InventoryDoc {
  skuId: string;
  onHand: number;
  reserved: number;
  available: number;
  updatedAt?: unknown;
}

export interface InventoryLocationDoc {
  skuId: string;
  locationCode: string;
  qty: number;
  updatedAt?: unknown;
}

export interface ReservationItem {
  skuId: string;
  qty: number;
}

export interface ReservationDoc {
  orderNo: string;
  status: 'ACTIVE' | 'CONSUMED' | 'RELEASED';
  items: ReservationItem[];
  reason?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
  consumedAt?: unknown;
  releasedAt?: unknown;
}

export interface SkuDoc {
  skuId: string;
  name: string;
  barcode?: string;
  uom: string;
  weightKg?: number;
  lengthCm?: number;
  widthCm?: number;
  heightCm?: number;
  reorderPoint?: number;
  active: boolean;
  version: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface LocationDoc {
  locationCode: string;
  zone: string;
  aisle?: string;
  capacity?: number;
  active: boolean;
  version: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ReturnItem {
  skuId: string;
  qty: number;
}

export interface ReturnDoc {
  returnNo: string;
  dispatchNo: string;
  orderNo: string;
  locationCode: string;
  items: ReturnItem[];
  reason: string;
  note?: string;
  fullyReturned?: boolean;
  returnedBy: string;
  returnedAt?: unknown;
}

export interface InboundReceiptDoc {
  receiptNo: string;
  skuId: string;
  qty: number;
  putAwayQty: number;
  supplierName?: string;
  locationCode: string;
  status: 'RECEIVED' | 'PUT_AWAY';
  receivedBy: string;
  receivedAt?: unknown;
}

export interface CycleCountDoc {
  countId: string;
  skuId: string;
  locationCode?: string;
  systemQty: number;
  countedQty: number;
  difference: number;
  status: CycleCountStatus;
  version: number;
  countedBy: string;
  countedAt?: unknown;
  approvedBy?: string;
  approvedAt?: unknown;
  note?: string;
}

export interface StockMovementDoc {
  skuId: string;
  type: InventoryMovementType;
  qty: number;
  reason?: StockAdjustmentReason;
  refType: string;
  refId: string;
  orderNo?: string;
  before?: { onHand?: number; reserved?: number; locationQty?: number };
  after?: { onHand?: number; reserved?: number; locationQty?: number };
  createdAt?: unknown;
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
