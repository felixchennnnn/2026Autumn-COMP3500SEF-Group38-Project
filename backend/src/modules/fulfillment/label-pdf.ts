import PDFDocument from 'pdfkit';
import bwipjs from 'bwip-js';

export interface LabelPdfInput {
  packageNo: string;
  orderNo: string;
  customerName: string;
  dispatchNo?: string | null;
  destination?: string | null;
  itemCount: number;
  totalQty: number;
  reprintCount: number;
  generatedAt?: Date;
}

/**
 * Render an A6 package label with a Code128 barcode and a QR code.
 *
 * The default PDFKit font covers Latin text only. Set LABEL_FONT_PATH to a
 * TTF/OTF with CJK glyphs (for example Noto Sans TC) when labels must show
 * Chinese customer names.
 */
export async function renderLabelPdf(input: LabelPdfInput): Promise<Buffer> {
  const [barcodePng, qrPng] = await Promise.all([
    bwipjs.toBuffer({
      bcid: 'code128',
      text: input.packageNo,
      scale: 3,
      height: 12,
      includetext: false,
      paddingwidth: 2,
      paddingheight: 2,
    }),
    bwipjs.toBuffer({
      bcid: 'qrcode',
      text: input.packageNo,
      scale: 4,
      paddingwidth: 2,
      paddingheight: 2,
    }),
  ]);

  const doc = new PDFDocument({
    size: 'A6',
    margin: 0,
    info: {
      Title: `Label ${input.packageNo}`,
      Author: 'WMS',
      Subject: `Package label for ${input.orderNo}`,
      CreationDate: input.generatedAt ?? new Date(),
    },
  });
  const chunks: Buffer[] = [];
  const finished = new Promise<Buffer>((resolve, reject) => {
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
  });

  const width = doc.page.width; // 298 pt for A6
  const margin = 20;

  doc
    .font('Helvetica-Bold')
    .fontSize(9)
    .fillColor('#444444')
    .text('WAREHOUSE MANAGEMENT SYSTEM', margin, 18, { width: width - margin * 2 })
    .moveDown(0.2)
    .fontSize(8)
    .fillColor('#777777')
    .text('PACKAGE LABEL', { width: width - margin * 2 });

  doc
    .moveDown(0.8)
    .font('Helvetica-Bold')
    .fontSize(22)
    .fillColor('#000000')
    .text(input.packageNo, margin, doc.y, { width: width - margin * 2, align: 'center' });

  doc.moveDown(0.6);
  const infoY = doc.y;
  const rowH = 14;
  const leftValueX = margin + 52;
  const rightLabelX = width / 2;
  const rightValueX = width / 2 + 58;
  const leftValueWidth = width / 2 - leftValueX - 8;
  const rightValueWidth = width - margin - rightValueX;

  const infoRow = (
    y: number,
    leftLabel: string,
    leftValue: string,
    rightLabel?: string,
    rightValue?: string,
  ) => {
    doc.font('Helvetica').fontSize(8).fillColor('#333333');
    doc.text(leftLabel, margin, y, { width: 48, lineBreak: false });
    doc
      .font('Helvetica-Bold')
      .text(leftValue || '-', leftValueX, y, {
        width: leftValueWidth,
        ellipsis: true,
        lineBreak: false,
      });
    if (rightLabel) {
      doc.font('Helvetica').text(rightLabel, rightLabelX, y, { width: 54, lineBreak: false });
      doc
        .font('Helvetica-Bold')
        .text(rightValue || '-', rightValueX, y, {
          width: rightValueWidth,
          ellipsis: true,
          lineBreak: false,
        });
    }
  };

  infoRow(infoY, 'Order', input.orderNo, 'Dispatch', input.dispatchNo ?? '-');
  infoRow(
    infoY + rowH,
    'Customer',
    input.customerName,
    'Destination',
    input.destination ?? '-',
  );
  infoRow(
    infoY + rowH * 2,
    'Contents',
    `${input.itemCount} line(s) / ${input.totalQty} unit(s)`,
  );

  const barcodeY = infoY + rowH * 3 + 8;
  doc.image(barcodePng, margin, barcodeY, { width: 168, height: 62 });
  doc.image(qrPng, width - margin - 78, barcodeY - 2, { width: 78, height: 78 });

  const footerY = doc.page.height - 46;
  doc
    .font('Helvetica')
    .fontSize(7)
    .fillColor('#666666')
    .text(
      `Reprint: ${input.reprintCount}  ·  Generated: ${(input.generatedAt ?? new Date()).toISOString()}`,
      margin,
      footerY,
      { width: width - margin * 2 },
    );
  doc.text('Scan the Code128 barcode at handover.', margin, footerY + 10, {
    width: width - margin * 2,
  });

  doc.end();
  return finished;
}
