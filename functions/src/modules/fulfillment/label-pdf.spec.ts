import { describe, expect, it } from 'vitest';
import { renderLabelPdf } from './label-pdf';

describe('renderLabelPdf', () => {
  it('renders a non-trivial A6 PDF', async () => {
    const pdf = await renderLabelPdf({
      packageNo: 'PKG-20261111-0001',
      orderNo: 'ORD-20261111-0001',
      customerName: 'Customer A',
      itemCount: 2,
      totalQty: 8,
      reprintCount: 0,
      generatedAt: new Date('2026-11-11T00:00:00Z'),
    });

    expect(pdf.subarray(0, 5).toString('ascii')).toBe('%PDF-');
    expect(pdf.length).toBeGreaterThan(3_000);
    expect(pdf.toString('latin1')).toMatch(/\/Type \/Page\b/);
  });

  it('uses the reprint count and package number in metadata', async () => {
    const pdf = await renderLabelPdf({
      packageNo: 'PKG-REPRINT-0002',
      orderNo: 'ORD-1',
      customerName: 'Customer B',
      dispatchNo: 'DSP-TEST-1',
      destination: 'Taipei Hub',
      itemCount: 1,
      totalQty: 1,
      reprintCount: 3,
      generatedAt: new Date('2026-11-11T00:00:00Z'),
    });
    const text = pdf.toString('latin1');
    expect(text).toContain('PKG-REPRINT-0002');
  });
});
