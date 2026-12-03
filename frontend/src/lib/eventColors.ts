/**
 * Hex colors for map markers and route details. AntD Tag colors are names
 * (e.g. "green"), which cannot be used directly in SVG or canvas.
 */
export function eventHexColor(status: string): string {
  switch (status) {
    case 'DELIVERED':
    case 'PICKED_UP':
      return '#16a34a';
    case 'EXCEPTION':
    case 'RETURNED':
      return '#dc2626';
    case 'AWAITING_PICKUP':
      return '#f59e0b';
    case 'OUT_FOR_DELIVERY':
      return '#06b6d4';
    case 'IN_TRANSIT':
      return '#2563eb';
    default:
      return '#1677ff';
  }
}
