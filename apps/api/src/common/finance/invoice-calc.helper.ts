import { BadRequestException } from '@nestjs/common';
import type { InvoiceTotalsPreviewDto, PricingMode, SupplyType } from '@jute/contracts';
import type { Prisma, PrismaClient } from '@prisma/client';
import { computeDocumentTotals, type LineCalcOutput } from './money';

export interface InvoiceLineInput {
  catalogItemId?: string;
  description: string;
  hsnSacCode?: string;
  unitCode: string;
  quantity: string;
  unitRate: string;
  discountAmount?: string;
  taxRateId?: string;
  taxRatePercent?: string;
}

export type ResolvedInvoiceLine = LineCalcOutput & {
  lineOrder: number;
  catalogItemId: string | null;
  description: string;
  hsnSacCode: string | null;
  unitCode: string;
  taxRateId: string | null;
};

export async function resolveAndCalculateInvoice(
  db: PrismaClient | Prisma.TransactionClient,
  params: {
    pricingMode?: PricingMode;
    supplyType: SupplyType;
    freightCharges?: string;
    otherCharges?: string;
    roundOff?: string;
    lines: InvoiceLineInput[];
  },
): Promise<InvoiceTotalsPreviewDto> {
  const settings = await db.businessSettings.findUnique({ where: { singletonKey: 'DEFAULT' } });
  const pricingMode: PricingMode =
    params.pricingMode ?? settings?.defaultPricingMode ?? 'EXCLUSIVE';

  const taxRateIds = params.lines.map((l) => l.taxRateId).filter((id): id is string => Boolean(id));

  const taxRates =
    taxRateIds.length > 0
      ? await db.taxRate.findMany({ where: { id: { in: taxRateIds }, isActive: true } })
      : [];
  const taxRateMap = new Map(taxRates.map((t) => [t.id, t]));

  const calcInputs = params.lines.map((line) => {
    let ratePercent = line.taxRatePercent ?? '0';
    if (line.taxRateId) {
      const rateRow = taxRateMap.get(line.taxRateId);
      if (!rateRow) {
        throw new BadRequestException({
          code: 'INVALID_TAX_RATE_ID',
          message: 'Selected tax rate does not exist or is inactive.',
        });
      }
      ratePercent = rateRow.ratePercent.toFixed(2);
    }

    return {
      quantity: line.quantity,
      unitRate: line.unitRate,
      discountAmount: line.discountAmount,
      taxRatePercent: ratePercent,
    };
  });

  const docCalc = computeDocumentTotals({
    lines: calcInputs,
    pricingMode,
    supplyType: params.supplyType,
    freightCharges: params.freightCharges,
    otherCharges: params.otherCharges,
    roundOff: params.roundOff,
  });

  const resolvedLines: ResolvedInvoiceLine[] = params.lines.map((line, idx) => ({
    lineOrder: idx + 1,
    catalogItemId: line.catalogItemId ?? null,
    description: line.description.trim(),
    hsnSacCode: line.hsnSacCode?.trim() || null,
    unitCode: line.unitCode.trim().toLowerCase(),
    taxRateId: line.taxRateId ?? null,
    ...docCalc.lines[idx],
  }));

  return {
    pricingMode,
    supplyType: params.supplyType,
    taxableSubtotal: docCalc.taxableSubtotal,
    cgstTotal: docCalc.cgstTotal,
    sgstTotal: docCalc.sgstTotal,
    igstTotal: docCalc.igstTotal,
    freightCharges: docCalc.freightCharges,
    otherCharges: docCalc.otherCharges,
    roundOff: docCalc.roundOff,
    totalAmount: docCalc.totalAmount,
    lines: resolvedLines,
  };
}
