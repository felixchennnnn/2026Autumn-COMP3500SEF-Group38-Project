import { z } from 'zod';
import { SHORTAGE_REASONS, TRACKING_EVENT_STATUSES } from './statuses';

const nonEmpty = z.string().min(1).max(200);
const idempotencyKey = z.string().min(8).max(128);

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

export const searchDispatchesInput = z
  .object({
    dispatchNo: nonEmpty.optional(),
    orderNo: nonEmpty.optional(),
    trackingNo: nonEmpty.optional(),
    limit: z.number().int().min(1).max(50).optional(),
  })
  .refine(
    (value) => Boolean(value.dispatchNo || value.orderNo || value.trackingNo),
    { message: '至少提供 dispatchNo、orderNo 或 trackingNo', path: ['dispatchNo'] },
  );
export type SearchDispatchesInput = z.infer<typeof searchDispatchesInput>;

export const addTrackingEventInput = z.object({
  dispatchNo: nonEmpty,
  status: z.enum(TRACKING_EVENT_STATUSES),
  location: z.string().max(200).optional(),
  description: z.string().max(500).optional(),
  occurredAt: z.string().datetime({ offset: true }),
  externalEventId: nonEmpty.optional(),
});
export type AddTrackingEventInput = z.infer<typeof addTrackingEventInput>;
