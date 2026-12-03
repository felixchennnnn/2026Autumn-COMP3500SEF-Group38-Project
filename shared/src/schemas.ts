import { z } from 'zod';
import { ROLES } from './roles';
import {
  SHORTAGE_REASONS,
  STOCK_ADJUSTMENT_REASONS,
  TRACKING_EVENT_STATUSES,
} from './statuses';

const nonEmpty = z.string().min(1).max(200);
const idempotencyKey = z.string().min(8).max(128);

/** Multi-role account: switch the active role attached to the ID token. */
export const selectRoleInput = z.object({
  role: z.enum(ROLES),
});
export type SelectRoleInput = z.infer<typeof selectRoleInput>;

/**
 * Manager user provisioning: allow a Google / email account to sign in and
 * assign one or more roles. The email is the allowedUsers document id, so it
 * must match the Google account exactly (case-insensitive).
 */
export const upsertAllowedUserInput = z
  .object({
    email: z.string().trim().email().max(200),
    name: nonEmpty,
    roles: z.array(z.enum(ROLES)).min(1).max(ROLES.length),
    active: z.boolean(),
    companyId: z.string().trim().max(100).optional(),
  })
  .superRefine((value, ctx) => {
    if (new Set(value.roles).size !== value.roles.length) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'roles 不可重複',
        path: ['roles'],
      });
    }
    const needsCompany = value.roles.some(
      (role) => role === 'COMPANY_ADMIN' || role === 'COMPANY_STAFF',
    );
    if (needsCompany && !value.companyId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'COMPANY_ADMIN／COMPANY_STAFF 需要 companyId',
        path: ['companyId'],
      });
    }
    if (!needsCompany && value.companyId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: '只有公司角色可以指定 companyId',
        path: ['companyId'],
      });
    }
  });
export type UpsertAllowedUserInput = z.infer<typeof upsertAllowedUserInput>;

// ---------------------------------------------------------------------------
// Company portal
// ---------------------------------------------------------------------------

export const createCompanyOrderInput = z
  .object({
    idempotencyKey,
    items: z
      .array(
        z.object({
          skuId: nonEmpty,
          qty: z.number().int().positive(),
        }),
      )
      .min(1)
      .max(50),
    destination: z.string().min(1).max(200).optional(),
    customerEmail: z.string().trim().email().max(200).optional(),
    note: z.string().max(500).optional(),
  })
  .refine(
    (value) => new Set(value.items.map((item) => item.skuId)).size === value.items.length,
    { message: 'items 不可有重複的 skuId', path: ['items'] },
  );
export type CreateCompanyOrderInput = z.infer<typeof createCompanyOrderInput>;

export const cancelCompanyOrderInput = z.object({
  orderNo: nonEmpty,
  reason: z.string().max(500).optional(),
});
export type CancelCompanyOrderInput = z.infer<typeof cancelCompanyOrderInput>;

export const createCompanyUserInput = z.object({
  email: z.string().email().max(200),
  name: nonEmpty,
  password: z.string().min(8).max(128),
});
export type CreateCompanyUserInput = z.infer<typeof createCompanyUserInput>;

export const setCompanyUserActiveInput = z.object({
  uid: nonEmpty,
  active: z.boolean(),
});
export type SetCompanyUserActiveInput = z.infer<typeof setCompanyUserActiveInput>;

export const startPickListInput = z.object({
  pickListNo: nonEmpty,
  version: z.number().int().positive(),
});
export type StartPickListInput = z.infer<typeof startPickListInput>;

export const completePickListInput = z.object({
  pickListNo: nonEmpty,
  version: z.number().int().positive(),
  items: z
    .array(
      z.object({
        itemId: nonEmpty,
        pickedQty: z.number().int().nonnegative(),
        shortQty: z.number().int().nonnegative(),
        shortageReason: z.enum(SHORTAGE_REASONS).optional(),
        shortageNote: z.string().max(500).optional(),
      }),
    )
    .min(1),
});
export type CompletePickListInput = z.infer<typeof completePickListInput>;

export const createPackageInput = z.object({
  orderNo: nonEmpty,
  note: z.string().max(1000).optional(),
});
export type CreatePackageInput = z.infer<typeof createPackageInput>;

export const addPackageItemsInput = z
  .object({
    packageNo: nonEmpty,
    version: z.number().int().positive(),
    items: z
      .array(
        z.object({
          orderItemId: nonEmpty,
          qty: z.number().int().positive(),
        }),
      )
      .min(1),
  })
  .refine(
    (value) =>
      new Set(value.items.map((item) => item.orderItemId)).size === value.items.length,
    { message: 'items 不可有重複的 orderItemId', path: ['items'] },
  );
export type AddPackageItemsInput = z.infer<typeof addPackageItemsInput>;

export const sealPackageInput = z.object({
  packageNo: nonEmpty,
  version: z.number().int().positive(),
});
export type SealPackageInput = z.infer<typeof sealPackageInput>;

export const generateLabelInput = z.object({
  packageNo: nonEmpty,
});
export type GenerateLabelInput = z.infer<typeof generateLabelInput>;

export const createDispatchInput = z
  .object({
    orderNo: nonEmpty,
    packageNos: z.array(nonEmpty).min(1),
    carrierId: nonEmpty.optional(),
    fleetId: nonEmpty.optional(),
    pickupAt: z.string().datetime({ offset: true }).optional(),
    trackingNo: nonEmpty.optional(),
    idempotencyKey,
  })
  .refine(
    (value) => (value.carrierId == null) === (value.fleetId == null),
    { message: 'carrierId 與 fleetId 必須同時提供或同時省略', path: ['fleetId'] },
  );
export type CreateDispatchInput = z.infer<typeof createDispatchInput>;

export const assignCarrierFleetInput = z.object({
  dispatchNo: nonEmpty,
  carrierId: nonEmpty,
  fleetId: nonEmpty,
  pickupAt: z.string().datetime({ offset: true }).optional(),
  version: z.number().int().positive(),
});
export type AssignCarrierFleetInput = z.infer<typeof assignCarrierFleetInput>;

export const confirmHandoverInput = z
  .object({
    dispatchNo: nonEmpty,
    receiverName: z.string().min(1).max(200),
    note: z.string().max(1000).optional(),
    hasDiscrepancy: z.boolean().optional(),
    discrepancyNote: z.string().max(1000).optional(),
    version: z.number().int().positive(),
    idempotencyKey,
  })
  .refine(
    (value) => value.hasDiscrepancy !== true || Boolean(value.discrepancyNote?.trim()),
    { message: 'hasDiscrepancy 為 true 時 discrepancyNote 必填', path: ['discrepancyNote'] },
  );
export type ConfirmHandoverInput = z.infer<typeof confirmHandoverInput>;

const optionalSearchText = z.preprocess(
  (value) => (value === '' || value === null ? undefined : value),
  nonEmpty.optional(),
);

export const searchDispatchesInput = z
  .object({
    dispatchNo: optionalSearchText,
    orderNo: optionalSearchText,
    trackingNo: optionalSearchText,
    limit: z.number().int().min(1).max(50).optional(),
  })
  .refine(
    (value) => Boolean(value.dispatchNo || value.orderNo || value.trackingNo),
    { message: '至少提供 dispatchNo、orderNo 或 trackingNo', path: ['dispatchNo'] },
  );
export type SearchDispatchesInput = z.infer<typeof searchDispatchesInput>;

export const addTrackingEventInput = z
  .object({
    dispatchNo: nonEmpty,
    status: z.enum(TRACKING_EVENT_STATUSES),
    location: z.string().max(200).optional(),
    lat: z.number().min(-90).max(90).optional(),
    lng: z.number().min(-180).max(180).optional(),
    description: z.string().max(500).optional(),
    occurredAt: z.string().datetime({ offset: true }),
    externalEventId: nonEmpty.optional(),
  })
  .refine((value) => (value.lat == null) === (value.lng == null), {
    message: 'lat 與 lng 必須同時提供或同時省略',
    path: ['lng'],
  });
export type AddTrackingEventInput = z.infer<typeof addTrackingEventInput>;

// ---------------------------------------------------------------------------
// E — inventory operations (receiving, put-away, cycle count, adjustment)
// ---------------------------------------------------------------------------

const locationCode = z.string().min(1).max(64);
const quantity = z.number().int().positive();

export const receiveInboundInput = z.object({
  receiptNo: nonEmpty,
  /** Required for warehouse staff; company roles use their own companyId. */
  companyId: nonEmpty.optional(),
  skuId: nonEmpty,
  qty: quantity,
  supplierName: z.string().max(200).optional(),
  /** Where the goods land on receipt; defaults to RECEIVING. */
  locationCode: locationCode.optional(),
  note: z.string().max(500).optional(),
});
export type ReceiveInboundInput = z.infer<typeof receiveInboundInput>;

export const putAwayInput = z.object({
  receiptNo: nonEmpty,
  skuId: nonEmpty,
  qty: quantity,
  toLocationCode: locationCode,
});
export type PutAwayInput = z.infer<typeof putAwayInput>;

export const submitCycleCountInput = z.object({
  countId: nonEmpty,
  companyId: nonEmpty.optional(),
  skuId: nonEmpty,
  locationCode: locationCode.optional(),
  countedQty: z.number().int().nonnegative(),
  note: z.string().max(500).optional(),
});
export type SubmitCycleCountInput = z.infer<typeof submitCycleCountInput>;

export const approveCycleCountInput = z
  .object({
    countId: nonEmpty,
    version: z.number().int().positive(),
    approve: z.boolean(),
    note: z.string().max(500).optional(),
  })
  .refine((value) => value.approve || Boolean(value.note?.trim()), {
    message: '駁回盤點時必須填寫原因',
    path: ['note'],
  });
export type ApproveCycleCountInput = z.infer<typeof approveCycleCountInput>;

export const adjustStockInput = z.object({
  adjustmentId: nonEmpty,
  companyId: nonEmpty.optional(),
  skuId: nonEmpty,
  qtyDelta: z
    .number()
    .int()
    .refine((value) => value !== 0, { message: 'qtyDelta 不可為 0' }),
  reason: z.enum(STOCK_ADJUSTMENT_REASONS),
  /** Optional bin to keep location balances consistent with onHand. */
  locationCode: locationCode.optional(),
  note: z.string().max(500).optional(),
});
export type AdjustStockInput = z.infer<typeof adjustStockInput>;

// ---------------------------------------------------------------------------
// Master data — SKU and location
// ---------------------------------------------------------------------------

export const upsertSkuInput = z.object({
  skuId: nonEmpty,
  name: nonEmpty,
  barcode: z.string().min(1).max(64).optional(),
  uom: z.string().min(1).max(16).default('EA'),
  weightKg: z.number().positive().optional(),
  lengthCm: z.number().positive().optional(),
  widthCm: z.number().positive().optional(),
  heightCm: z.number().positive().optional(),
  reorderPoint: z.number().int().nonnegative().optional(),
  active: z.boolean().default(true),
  /** Required when updating an existing SKU. */
  version: z.number().int().positive().optional(),
});
export type UpsertSkuInput = z.infer<typeof upsertSkuInput>;

export const upsertLocationInput = z.object({
  locationCode: z.string().min(1).max(64),
  zone: nonEmpty,
  aisle: z.string().max(64).optional(),
  capacity: z.number().int().positive().optional(),
  active: z.boolean().default(true),
  /** Required when updating an existing location. */
  version: z.number().int().positive().optional(),
});
export type UpsertLocationInput = z.infer<typeof upsertLocationInput>;

// ---------------------------------------------------------------------------
// Reservation lifecycle and reconciliation
// ---------------------------------------------------------------------------

export const reserveOrderInput = z.object({
  orderNo: nonEmpty,
});
export type ReserveOrderInput = z.infer<typeof reserveOrderInput>;

export const releaseReservationInput = z.object({
  orderNo: nonEmpty,
  reason: z.string().max(500).optional(),
});
export type ReleaseReservationInput = z.infer<typeof releaseReservationInput>;

export const reconcileInventoryInput = z.object({
  /** Company scope; required for manager reconciliation. */
  companyId: nonEmpty.optional(),
  /** When true, fix reserved/available counters (onHand and bins are report-only). */
  apply: z.boolean().optional().default(false),
});
export type ReconcileInventoryInput = z.infer<typeof reconcileInventoryInput>;

// ---------------------------------------------------------------------------
// Exception / compensation workflows
// ---------------------------------------------------------------------------

const exceptionReason = z.string().min(1).max(500);

export const cancelPickListInput = z.object({
  pickListNo: nonEmpty,
  version: z.number().int().positive(),
  reason: exceptionReason,
});
export type CancelPickListInput = z.infer<typeof cancelPickListInput>;

export const cancelDispatchInput = z.object({
  dispatchNo: nonEmpty,
  version: z.number().int().positive(),
  reason: exceptionReason,
});
export type CancelDispatchInput = z.infer<typeof cancelDispatchInput>;

export const voidPackageInput = z.object({
  packageNo: nonEmpty,
  version: z.number().int().positive(),
  reason: exceptionReason,
});
export type VoidPackageInput = z.infer<typeof voidPackageInput>;

export const createReturnInput = z
  .object({
    returnNo: nonEmpty,
    dispatchNo: nonEmpty,
    locationCode,
    items: z
      .array(
        z.object({
          skuId: nonEmpty,
          qty: quantity,
        }),
      )
      .min(1),
    reason: exceptionReason,
    note: z.string().max(500).optional(),
  })
  .refine(
    (value) =>
      new Set(value.items.map((item) => item.skuId)).size === value.items.length,
    { message: 'items 不可有重複的 skuId', path: ['items'] },
  );
export type CreateReturnInput = z.infer<typeof createReturnInput>;

export const savePickListDraftInput = z.object({
  pickListNo: nonEmpty,
  items: z
    .array(
      z.object({
        itemId: nonEmpty,
        pickedQty: z.number().int().nonnegative(),
        shortageReason: z.enum(SHORTAGE_REASONS).optional(),
        shortageNote: z.string().max(500).optional(),
      }),
    )
    .min(1),
});
export type SavePickListDraftInput = z.infer<typeof savePickListDraftInput>;
