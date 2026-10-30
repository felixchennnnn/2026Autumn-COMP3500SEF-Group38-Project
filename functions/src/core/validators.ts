import { DomainError } from './domain-error';

export interface PickLineInput {
  itemId: string;
  pickedQty: number;
  shortQty: number;
  shortageReason?: string;
  shortageNote?: string;
}

export interface PickLineRequirement {
  itemId: string;
  requiredQty: number;
}

/** UC-F1: every pick line must have a result; picked + short = required. */
export function assertPickLines(
  lines: readonly PickLineInput[],
  requirements: readonly PickLineRequirement[],
): void {
  if (lines.length !== requirements.length) {
    throw new DomainError('VALIDATION_ERROR', {
      message: '所有揀貨行都必須有結果',
      expected: requirements.length,
      actual: lines.length,
    });
  }

  const requiredByItem = new Map(requirements.map((line) => [line.itemId, line]));
  const seen = new Set<string>();

  for (const line of lines) {
    if (seen.has(line.itemId)) {
      throw new DomainError('VALIDATION_ERROR', {
        message: '重複的揀貨行',
        itemId: line.itemId,
      });
    }
    seen.add(line.itemId);

    const required = requiredByItem.get(line.itemId);
    if (!required) {
      throw new DomainError('VALIDATION_ERROR', {
        message: '揀貨行不屬於此揀貨單',
        itemId: line.itemId,
      });
    }

    if (
      !Number.isInteger(line.pickedQty) ||
      !Number.isInteger(line.shortQty) ||
      line.pickedQty < 0 ||
      line.shortQty < 0
    ) {
      throw new DomainError('VALIDATION_ERROR', {
        message: '揀貨數量必須是非負整數',
        itemId: line.itemId,
      });
    }

    if (line.pickedQty > required.requiredQty) {
      throw new DomainError('PICK_QTY_EXCEEDED', {
        itemId: line.itemId,
        requiredQty: required.requiredQty,
        pickedQty: line.pickedQty,
      });
    }

    if (line.pickedQty + line.shortQty !== required.requiredQty) {
      throw new DomainError('VALIDATION_ERROR', {
        message: 'pickedQty + shortQty 必須等於 requiredQty',
        itemId: line.itemId,
        requiredQty: required.requiredQty,
      });
    }

    if (line.shortQty > 0 && !line.shortageReason) {
      throw new DomainError('VALIDATION_ERROR', {
        message: '短揀必須提供 shortageReason',
        itemId: line.itemId,
      });
    }
  }
}

/** UC-F2: cumulative packaged quantity cannot exceed picked quantity. */
export function assertPackQty(
  orderItemId: string,
  pickedQty: number,
  packagedQty: number,
  addQty: number,
): void {
  if (!Number.isInteger(addQty) || addQty <= 0) {
    throw new DomainError('VALIDATION_ERROR', {
      message: '包裝數量必須是正整數',
      itemId: orderItemId,
    });
  }
  if (pickedQty < 0 || packagedQty < 0) {
    throw new DomainError('VALIDATION_ERROR', {
      message: '數量不可為負',
      itemId: orderItemId,
    });
  }
  if (packagedQty + addQty > pickedQty) {
    throw new DomainError('PACK_QTY_EXCEEDED', {
      itemId: orderItemId,
      pickedQty,
      packagedQty,
      addQty,
    });
  }
}

/** UC-F4: fleet must belong to the selected carrier. */
export function assertFleetCarrier(
  fleetCarrierId: string,
  carrierId: string,
): void {
  if (fleetCarrierId !== carrierId) {
    throw new DomainError('FLEET_CARRIER_MISMATCH', {
      fleetCarrierId,
      carrierId,
    });
  }
}

/** UC-F5: discrepancy must be explained. */
export function assertHandoverDiscrepancy(
  hasDiscrepancy: boolean | undefined,
  discrepancyNote: string | undefined,
): void {
  if (hasDiscrepancy === true && !discrepancyNote?.trim()) {
    throw new DomainError('VALIDATION_ERROR', {
      message: 'hasDiscrepancy 為 true 時 discrepancyNote 必填',
    });
  }
}

/** UC-F3: one order per dispatch in MVP. */
export function assertSameOrder(orderNos: readonly string[]): void {
  if (new Set(orderNos).size > 1) {
    throw new DomainError('MULTI_ORDER_NOT_SUPPORTED');
  }
}

/** UC-F3: MVP dispatch must contain every LABELED package of the order. */
export function assertSamePackageSet(
  requestedPackageNos: readonly string[],
  labeledPackageNos: readonly string[],
): void {
  const requested = new Set(requestedPackageNos);
  const labeled = new Set(labeledPackageNos);

  if (requested.size !== requestedPackageNos.length) {
    throw new DomainError('VALIDATION_ERROR', {
      message: 'packageNos 不可重複',
    });
  }

  for (const packageNo of requested) {
    if (!labeled.has(packageNo)) {
      throw new DomainError('PACKAGE_NOT_LABELED', { packageNo });
    }
  }

  for (const packageNo of labeled) {
    if (!requested.has(packageNo)) {
      throw new DomainError('PARTIAL_DISPATCH_NOT_SUPPORTED', {
        missingPackageNo: packageNo,
      });
    }
  }
}

export function assertNonEmptyPackageList(packageNos: readonly string[]): void {
  if (packageNos.length === 0) {
    throw new DomainError('VALIDATION_ERROR', {
      message: '至少需要一個 package',
    });
  }
}
