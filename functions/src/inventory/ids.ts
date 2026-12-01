/** Company-scoped inventory document IDs. */
export function inventoryDocId(companyId: string, skuId: string): string {
  return `${companyId}__${skuId}`;
}

export function inventoryLocationDocId(
  companyId: string,
  skuId: string,
  locationCode: string,
): string {
  return `${companyId}__${skuId}__${locationCode}`;
}
