import { Injectable } from '@nestjs/common';
import type { BusinessSettingsDto, PartyDto, SaleDto } from '@jute/contracts';
import PDFDocument from 'pdfkit';
import { formatInr } from '../../common/finance/money';

@Injectable()
export class InvoicePdfService {
  async generateSaleInvoicePdf(
    sale: SaleDto,
    customer: PartyDto,
    settings: BusinessSettingsDto,
  ): Promise<Buffer> {
    return new Promise((resolve, reject) => {
      const doc = new PDFDocument({ size: 'A4', margin: 40 });
      const chunks: Buffer[] = [];

      doc.on('data', (chunk: Buffer) => chunks.push(chunk));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);

      const headerTitle = settings.legalName || settings.tradeName || 'Jute Manufacturing Business';
      let cursorY = 40;

      if (settings.logoDataUrl) {
        const commaIdx = settings.logoDataUrl.indexOf(',');
        if (commaIdx !== -1) {
          try {
            const imgBuffer = Buffer.from(settings.logoDataUrl.slice(commaIdx + 1), 'base64');
            doc.image(imgBuffer, 40, cursorY, { fit: [64, 64] });
          } catch {
            // Skip invalid image gracefully without breaking PDF generation
          }
        }
      }

      const textStartX = settings.logoDataUrl ? 116 : 40;
      doc.fontSize(16).font('Helvetica-Bold').text(headerTitle, textStartX, cursorY);
      doc.fontSize(9).font('Helvetica');
      if (settings.address) doc.text(settings.address);
      if (settings.gstin) doc.text(`GSTIN: ${settings.gstin}`);
      if (settings.registeredState) doc.text(`State: ${settings.registeredState}`);
      if (settings.phone || settings.email) {
        doc.text([settings.phone, settings.email].filter(Boolean).join(' | '));
      }

      doc
        .fontSize(14)
        .font('Helvetica-Bold')
        .text(sale.status === 'CANCELLED' ? 'CANCELLED INVOICE' : 'SALES INVOICE', 380, 40, {
          align: 'right',
        });
      doc.fontSize(9).font('Helvetica');
      doc.text(`Invoice No: ${sale.invoiceNumber ?? 'DRAFT'}`, 380, 62, { align: 'right' });
      doc.text(`Date: ${sale.invoiceDate}`, { align: 'right' });
      if (sale.dueDate) doc.text(`Due Date: ${sale.dueDate}`, { align: 'right' });
      doc.text(`Status: ${sale.status} (${sale.derivedPaymentStatus})`, { align: 'right' });

      cursorY = Math.max(doc.y, 125) + 10;

      if (!settings.gstConfigApproved) {
        doc
          .rect(40, cursorY, 515, 22)
          .fillAndStroke('#FEF3C7', '#F59E0B')
          .fillColor('#78350F')
          .fontSize(8)
          .text(
            'INTERNAL / PROVISIONAL DOCUMENT — Pending Accountant GST & Statutory Invoice Approval',
            48,
            cursorY + 7,
          );
        doc.fillColor('#000000');
        cursorY += 30;
      }

      doc.moveTo(40, cursorY).lineTo(555, cursorY).strokeColor('#D6D3D1').stroke();
      cursorY += 10;

      doc.fontSize(10).font('Helvetica-Bold').text('Bill To:', 40, cursorY);
      doc.fontSize(9).font('Helvetica');
      doc.text(customer.name);
      if (customer.billingAddress) doc.text(customer.billingAddress);
      if (customer.state) doc.text(`State: ${customer.state}`);
      if (customer.gstin) doc.text(`Customer GSTIN: ${customer.gstin}`);
      if (customer.phone) doc.text(`Phone: ${customer.phone}`);

      cursorY = doc.y + 14;

      // Table Header
      doc.rect(40, cursorY, 515, 20).fill('#F5F5F4');
      doc.fillColor('#1C1917').fontSize(8).font('Helvetica-Bold');
      doc.text('#', 44, cursorY + 6, { width: 20 });
      doc.text('Description', 64, cursorY + 6, { width: 155 });
      doc.text('HSN/SAC', 220, cursorY + 6, { width: 52 });
      doc.text('Qty', 274, cursorY + 6, { width: 48, align: 'right' });
      doc.text('Rate', 324, cursorY + 6, { width: 58, align: 'right' });
      doc.text('Taxable', 384, cursorY + 6, { width: 58, align: 'right' });
      doc.text('GST', 444, cursorY + 6, { width: 48, align: 'right' });
      doc.text('Total', 494, cursorY + 6, { width: 56, align: 'right' });

      cursorY += 24;
      doc.font('Helvetica').fontSize(8);

      for (const line of sale.lines) {
        if (cursorY > 700) {
          doc.addPage();
          cursorY = 40;
        }

        const lineGst = (
          Number(line.cgstAmount) +
          Number(line.sgstAmount) +
          Number(line.igstAmount)
        ).toFixed(2);

        doc.text(String(line.lineOrder), 44, cursorY, { width: 20 });
        doc.text(line.description, 64, cursorY, { width: 155 });
        doc.text(line.hsnSacCode ?? '—', 220, cursorY, { width: 52 });
        doc.text(`${Number(line.quantity)} ${line.unitCode}`, 274, cursorY, {
          width: 48,
          align: 'right',
        });
        doc.text(line.unitRate, 324, cursorY, { width: 58, align: 'right' });
        doc.text(line.taxableValue, 384, cursorY, { width: 58, align: 'right' });
        doc.text(`${lineGst} (${line.taxRatePercent}%)`, 444, cursorY, {
          width: 48,
          align: 'right',
        });
        doc.text(line.lineTotal, 494, cursorY, { width: 56, align: 'right' });

        cursorY = Math.max(doc.y, cursorY + 14) + 6;
      }

      doc.moveTo(40, cursorY).lineTo(555, cursorY).strokeColor('#D6D3D1').stroke();
      cursorY += 10;

      // Summary totals block
      const labelX = 360;
      const valX = 460;
      const drawSummaryRow = (label: string, val: string, bold = false) => {
        doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(bold ? 10 : 9);
        doc.text(label, labelX, cursorY, { width: 95, align: 'right' });
        doc.text(val, valX, cursorY, { width: 90, align: 'right' });
        cursorY += 15;
      };

      drawSummaryRow('Taxable Value:', formatInr(sale.taxableSubtotal));
      if (Number(sale.cgstTotal) > 0) drawSummaryRow('CGST:', formatInr(sale.cgstTotal));
      if (Number(sale.sgstTotal) > 0) drawSummaryRow('SGST:', formatInr(sale.sgstTotal));
      if (Number(sale.igstTotal) > 0) drawSummaryRow('IGST:', formatInr(sale.igstTotal));
      if (Number(sale.freightCharges) > 0)
        drawSummaryRow('Freight:', formatInr(sale.freightCharges));
      if (Number(sale.otherCharges) > 0)
        drawSummaryRow('Other Charges:', formatInr(sale.otherCharges));
      if (Number(sale.roundOff) !== 0) drawSummaryRow('Round Off:', formatInr(sale.roundOff));
      drawSummaryRow('Grand Total:', formatInr(sale.totalAmount), true);
      drawSummaryRow('Received (Verified):', formatInr(sale.settledReceivedAmount));
      drawSummaryRow('Balance Due:', formatInr(sale.outstandingAmount), true);

      cursorY += 10;
      doc.font('Helvetica').fontSize(8).fillColor('#44403C');
      if (settings.bankDetailsText) {
        doc.text(`Bank Details: ${settings.bankDetailsText}`, 40, cursorY, { width: 515 });
        cursorY = doc.y + 6;
      }
      if (settings.invoiceTerms) {
        doc.text(`Terms & Conditions: ${settings.invoiceTerms}`, 40, cursorY, { width: 515 });
      }

      doc.end();
    });
  }
}
