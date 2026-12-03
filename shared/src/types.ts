import type {
  CustomerShipmentStage,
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
  /** Active role used by Firestore rules and callables. */
  role: Role;
  /** Every role this account may switch to. Always includes `role`. */
  roles?: Role[];
  /** Company tenant for COMPANY_ADMIN / COMPANY_STAFF accounts. */
  companyId?: string;
  companyName?: string;
  active: boolean;
}

/** Manager view of an allowedUsers document (Google / email sign-in allowlist). */
export interface AllowedUserSummary {
  email: string;
  name: string;
  role: Role | null;
  roles: Role[];
  active: boolean;
  /** True when the account was created by the customer's first sign-in. */
  selfProvisioned: boolean;
  companyId?: string | null;
  companyName?: string | null;
  createdAt: string | null;
  updatedAt: string | null;
}

export interface OrderDoc {
  orderNo: string;
  status: OrderStatus;
  customerName: string;
  /** Email that owns the order; the CUSTOMER portal only shows these orders. */
  customerEmail?: string;
  /** Optional Firebase Auth uid link, preferred over email when present. */
  customerUid?: string;
  /** Company tenant that owns the order (company portal scope). */
  companyId?: string;
  companyName?: string;
  createdBy?: string;
  note?: string;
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
  companyId?: string;
  companyName?: string;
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
  companyId?: string;
  companyName?: string;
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
  companyId?: string;
  companyName?: string;
  status: DispatchStatus;
  carrierId?: string;
  carrierName?: string;
  fleetId?: string;
  plateNo?: string;
  pickupAt?: unknown;
  trackingNo?: string;
  handedOverAt?: unknown;
  /** 6-digit pickup code shown to the customer once the parcel is ready. */
  pickupCode?: string | null;
  pickupLocation?: string | null;
  signedAt?: unknown;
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
  companyId?: string;
  skuId: string;
  onHand: number;
  reserved: number;
  available: number;
  updatedAt?: unknown;
}

export interface InventoryLocationDoc {
  companyId?: string;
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
  companyId?: string;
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
  companyId?: string;
  companyName?: string;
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
  companyId?: string;
  companyName?: string;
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
  companyId?: string;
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

// ---------------------------------------------------------------------------
// Customer portal — read-only view returned by the `listMyShipments` callable.
// ---------------------------------------------------------------------------

export interface CustomerShipmentEvent {
  status: TrackingEventStatus;
  location?: string | null;
  description?: string | null;
  occurredAt?: string | null;
  lat?: number | null;
  lng?: number | null;
}

export interface CustomerShipmentItem {
  name: string;
  qty: number;
}

export interface CustomerShipmentPackage {
  packageNo: string;
  status: PackageStatus;
}

export interface CustomerShipmentSummary {
  orderNo: string;
  customerName: string;
  orderStatus: OrderStatus;
  stage: CustomerShipmentStage;
  dispatchNo: string | null;
  trackingNo: string | null;
  carrierName: string | null;
  plateNo: string | null;
  pickupCode: string | null;
  pickupLocation: string | null;
  destination: string | null;
  signedAt: string | null;
  lastUpdateAt: string | null;
  events: CustomerShipmentEvent[];
  items: CustomerShipmentItem[];
  packages: CustomerShipmentPackage[];
}

// ---------------------------------------------------------------------------
// Company portal — tenant-scoped management of the company's own orders.
// ---------------------------------------------------------------------------

export interface CompanyDoc {
  companyId: string;
  name: string;
  contactEmail?: string;
  active: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CompanyOrderSummary {
  orderNo: string;
  companyId: string;
  companyName: string;
  customerEmail: string | null;
  orderStatus: OrderStatus;
  stage: CustomerShipmentStage;
  destination: string;
  note?: string;
  createdAt: string | null;
  updatedAt: string | null;
  dispatchNo: string | null;
  trackingNo: string | null;
  carrierName: string | null;
  pickupCode: string | null;
  pickupLocation: string | null;
  canCancel: boolean;
  pickListNo: string | null;
  pickListStatus: PickListStatus | null;
  items: CustomerShipmentItem[];
  events: CustomerShipmentEvent[];
  packages: CustomerShipmentPackage[];
}

export interface CompanyUserSummary {
  uid: string;
  email: string;
  name: string;
  role: Role;
  active: boolean;
  createdAt: string | null;
}

export interface CompanyCatalogItem {
  skuId: string;
  name: string;
  barcode?: string;
  uom: string;
  available: number;
}

export interface CompanyInventoryItem {
  skuId: string;
  name: string;
  uom: string;
  onHand: number;
  reserved: number;
  available: number;
}

export interface CompanyInventoryLocation {
  skuId: string;
  name: string;
  locationCode: string;
  qty: number;
}

export interface CompanyInboundReceipt {
  receiptNo: string;
  skuId: string;
  name: string;
  qty: number;
  putAwayQty: number;
  status: 'RECEIVED' | 'PUT_AWAY';
  locationCode: string;
  supplierName?: string;
  receivedAt: string | null;
}

export interface CompanyCycleCount {
  countId: string;
  skuId: string;
  name: string;
  locationCode?: string | null;
  systemQty: number;
  countedQty: number;
  difference: number;
  status: CycleCountStatus;
  countedAt: string | null;
  approvedAt: string | null;
  note?: string | null;
}

export interface CompanyStockMovement {
  id: string;
  skuId: string;
  name: string;
  type: InventoryMovementType;
  qty: number;
  reason?: string | null;
  refType: string;
  refId: string;
  createdAt: string | null;
}

export interface CompanyInventoryActivity {
  items: CompanyInventoryItem[];
  locations: CompanyInventoryLocation[];
  receipts: CompanyInboundReceipt[];
  counts: CompanyCycleCount[];
  movements: CompanyStockMovement[];
  catalog: CompanyCatalogItem[];
  warehouseLocations: { locationCode: string; zone: string }[];
}
