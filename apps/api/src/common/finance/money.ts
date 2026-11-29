import { BadRequestException } from '@nestjs/common';
import type { PricingMode, SupplyType } from '@jute/contracts';
import Decimal from 'decimal.js';

Decimal.set({
  precision: 28,
  rounding: Decimal.ROUND_HALF_UP,
});

export interface LineCalcInput {
  quantity: string;
  unitRate: string;
  discountAmount?: string;
  taxRatePercent: string;
  pricingMode: PricingMode;
  supplyType: SupplyType;
}

export interface LineCalcOutput {
  quantity: string;
  unitRate: string;
  discountAmount: string;
  taxRatePercent: string;
  taxableValue: string;
  cgstAmount: string;
  sgstAmount: string;
  igstAmount: string;
  lineTotal: string;
}

export interface DocCalcInput {
  lines: Array<{
    quantity: string;
    unitRate: string;
    discountAmount?: string;
    taxRatePercent: string;
  }>;
  pricingMode: PricingMode;
  supplyType: SupplyType;
  freightCharges?: string;
  otherCharges?: string;
  roundOff?: string;
}

export interface DocCalcOutput {
  taxableSubtotal: string;
  cgstTotal: string;
  sgstTotal: string;
  igstTotal: string;
  freightCharges: string;
  otherCharges: string;
  roundOff: string;
  totalAmount: string;
  lines: LineCalcOutput[];
}

export function toDecimal(raw: string, fieldName: string, allowNegative = false): Decimal {
  try {
    const d = new Decimal(raw.trim());
    if (!d.isFinite()) {
      throw new Error('Not finite');
    }
    if (!allowNegative && d.isNegative()) {
      throw new BadRequestException({
        code: 'NEGATIVE_VALUE_NOT_ALLOWED',
        message: `${fieldName} cannot be negative.`,
      });
    }
    return d;
  } catch (err) {
    if (err instanceof BadRequestException) throw err;
    throw new BadRequestException({
      code: 'INVALID_DECIMAL',
      message: `${fieldName} must be a valid decimal number.`,
    });
  }
}

export function roundMoney(d: Decimal): Decimal {
  return d.toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
}

export function splitCgstSgst(totalTax: Decimal): { cgst: Decimal; sgst: Decimal } {
  const paise = totalTax.times(100).toDecimalPlaces(0, Decimal.ROUND_HALF_UP);
  const halfDown = paise.div(2).floor();
  const remainder = paise.minus(halfDown.times(2));
  // Deterministic: assign odd 1 paisa (if any) to CGST so cgst + sgst === totalTax exactly
  const cgst = halfDown.plus(remainder).div(100);
  const sgst = halfDown.div(100);
  return { cgst, sgst };
}

export function computeLineTotals(input: LineCalcInput): LineCalcOutput {
  const qty = toDecimal(input.quantity, 'quantity').toDecimalPlaces(4, Decimal.ROUND_HALF_UP);
  if (qty.lte(0)) {
    throw new BadRequestException({
      code: 'INVALID_QUANTITY',
      message: 'Line quantity must be greater than zero.',
    });
  }
  const rate = roundMoney(toDecimal(input.unitRate, 'unitRate'));
  const discount = roundMoney(toDecimal(input.discountAmount ?? '0', 'discountAmount'));
  const rawTaxRate = toDecimal(input.taxRatePercent, 'taxRatePercent').toDecimalPlaces(
    2,
    Decimal.ROUND_HALF_UP,
  );
  const effectiveRate = input.supplyType === 'NO_GST' ? new Decimal(0) : rawTaxRate;

  const grossBeforeDiscount = roundMoney(qty.times(rate));
  if (discount.gt(grossBeforeDiscount)) {
    throw new BadRequestException({
      code: 'DISCOUNT_EXCEEDS_LINE',
      message: 'Line discount cannot exceed line amount.',
    });
  }

  const netAmount = grossBeforeDiscount.minus(discount);
  let taxableValue: Decimal;
  let taxAmount: Decimal;

  if (input.pricingMode === 'INCLUSIVE' && effectiveRate.gt(0)) {
    const divisor = new Decimal(1).plus(effectiveRate.div(100));
    taxableValue = roundMoney(netAmount.div(divisor));
    taxAmount = roundMoney(netAmount.minus(taxableValue));
  } else {
    taxableValue = netAmount;
    taxAmount = roundMoney(taxableValue.times(effectiveRate).div(100));
  }

  let cgst = new Decimal(0);
  let sgst = new Decimal(0);
  let igst = new Decimal(0);

  if (input.supplyType === 'INTRA_STATE' && taxAmount.gt(0)) {
    const split = splitCgstSgst(taxAmount);
    cgst = split.cgst;
    sgst = split.sgst;
  } else if (input.supplyType === 'INTER_STATE' && taxAmount.gt(0)) {
    igst = taxAmount;
  }

  const lineTotal = roundMoney(taxableValue.plus(cgst).plus(sgst).plus(igst));

  return {
    quantity: qty.toFixed(4),
    unitRate: rate.toFixed(2),
    discountAmount: discount.toFixed(2),
    taxRatePercent: effectiveRate.toFixed(2),
    taxableValue: taxableValue.toFixed(2),
    cgstAmount: cgst.toFixed(2),
    sgstAmount: sgst.toFixed(2),
    igstAmount: igst.toFixed(2),
    lineTotal: lineTotal.toFixed(2),
  };
}

export function computeDocumentTotals(input: DocCalcInput): DocCalcOutput {
  if (input.lines.length === 0) {
    throw new BadRequestException({
      code: 'LINES_REQUIRED',
      message: 'At least one line item is required.',
    });
  }

  const lines = input.lines.map((line) =>
    computeLineTotals({
      ...line,
      pricingMode: input.pricingMode,
      supplyType: input.supplyType,
    }),
  );

  let taxableSubtotal = new Decimal(0);
  let cgstTotal = new Decimal(0);
  let sgstTotal = new Decimal(0);
  let igstTotal = new Decimal(0);

  for (const line of lines) {
    taxableSubtotal = taxableSubtotal.plus(line.taxableValue);
    cgstTotal = cgstTotal.plus(line.cgstAmount);
    sgstTotal = sgstTotal.plus(line.sgstAmount);
    igstTotal = igstTotal.plus(line.igstAmount);
  }

  const freight = roundMoney(toDecimal(input.freightCharges ?? '0', 'freightCharges'));
  const other = roundMoney(toDecimal(input.otherCharges ?? '0', 'otherCharges'));
  const roundOff = roundMoney(toDecimal(input.roundOff ?? '0', 'roundOff', true));

  const totalAmount = roundMoney(
    taxableSubtotal
      .plus(cgstTotal)
      .plus(sgstTotal)
      .plus(igstTotal)
      .plus(freight)
      .plus(other)
      .plus(roundOff),
  );

  if (totalAmount.lte(0)) {
    throw new BadRequestException({
      code: 'INVALID_DOCUMENT_TOTAL',
      message: 'Document total amount must be greater than zero.',
    });
  }

  return {
    taxableSubtotal: taxableSubtotal.toFixed(2),
    cgstTotal: cgstTotal.toFixed(2),
    sgstTotal: sgstTotal.toFixed(2),
    igstTotal: igstTotal.toFixed(2),
    freightCharges: freight.toFixed(2),
    otherCharges: other.toFixed(2),
    roundOff: roundOff.toFixed(2),
    totalAmount: totalAmount.toFixed(2),
    lines,
  };
}

export function computeIndianFinancialYear(date: Date, startMonth = 4): string {
  // Use Asia/Kolkata calendar date so midnight UTC boundaries match Indian business day
  const istParts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
  }).formatToParts(date);

  const year = Number(istParts.find((p) => p.type === 'year')?.value ?? date.getUTCFullYear());
  const month = Number(istParts.find((p) => p.type === 'month')?.value ?? date.getUTCMonth() + 1);

  const fyStartYear = month >= startMonth ? year : year - 1;
  const fyEndShort = String((fyStartYear + 1) % 100).padStart(2, '0');
  return `${fyStartYear}-${fyEndShort}`;
}

export function formatInr(decimalStr: string): string {
  const num = new Decimal(decimalStr);
  const negative = num.isNegative();
  const absFixed = num.abs().toFixed(2);
  const [intPart, decPart] = absFixed.split('.');
  const lastThree = intPart.slice(-3);
  const rest = intPart.slice(0, -3);
  const formattedInt =
    rest.length > 0 ? `${rest.replace(/\B(?=(\d{2})+(?!\d))/g, ',')},${lastThree}` : lastThree;
  return `${negative ? '-' : ''}₹${formattedInt}.${decPart}`;
}
