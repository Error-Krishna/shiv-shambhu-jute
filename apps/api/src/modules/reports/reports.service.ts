import { BadRequestException, Injectable } from '@nestjs/common';
import { PAYMENT_MODES, type DashboardReportDto, type PaymentMode } from '@jute/contracts';
import type { Prisma } from '@prisma/client';
import Decimal from 'decimal.js';
import {
  deriveInvoicePaymentSummary,
  formatDateOnly,
  getTodayIstDateString,
  parseDateOnly,
} from '../../common/finance/payment-status';
import { PrismaService } from '../../database/prisma.service';
import { buildCsv } from './csv-export.helper';
import type { ReportExportType } from './dto/reports.dto';

export interface ReportTrendPointDto {
  period: string;
  salesTotal: string;
  purchasesTotal: string;
  expensesTotal: string;
  inboundVerified: string;
  outboundVerified: string;
}

export interface OutstandingDocumentItemDto {
  id: string;
  documentNo: string;
  partyId: string;
  partyName: string;
  invoiceDate: string;
  dueDate: string | null;
  totalAmount: string;
  settledAmount: string;
  pendingClearingAmount: string;
  outstandingAmount: string;
  derivedPaymentStatus: string;
  isOverdue: boolean;
}

interface InvoiceWithPaymentAllocations {
  status: 'DRAFT' | 'POSTED' | 'CANCELLED';
  totalAmount: Prisma.Decimal;
  dueDate: Date | null;
  allocations: Array<{
    status: 'ACTIVE' | 'REVERSED';
    allocatedAmount: Prisma.Decimal;
    payment: { verificationStatus: string };
  }>;
}

@Injectable()
export class ReportsService {
  constructor(private readonly prisma: PrismaService) {}

  resolveDateRange(
    fromDate?: string,
    toDate?: string,
  ): {
    fromStr: string;
    toStr: string;
    from: Date;
    to: Date;
  } {
    const today = getTodayIstDateString();
    const defaultFrom = `${today.slice(0, 7)}-01`;
    const fromStr = fromDate ?? defaultFrom;
    const toStr = toDate ?? today;

    if (fromStr > toStr) {
      throw new BadRequestException({
        code: 'INVALID_DATE_RANGE',
        message: 'fromDate must be on or before toDate',
      });
    }

    return {
      fromStr,
      toStr,
      from: parseDateOnly(fromStr),
      to: parseDateOnly(toStr),
    };
  }

  async getDashboard(fromDate?: string, toDate?: string): Promise<DashboardReportDto> {
    const { fromStr, toStr, from, to } = this.resolveDateRange(fromDate, toDate);
    const todayIst = getTodayIstDateString();

    const salesRows = await this.prisma.sale.findMany({
      where: { status: 'POSTED', invoiceDate: { gte: from, lte: to } },
      include: { allocations: { include: { payment: true } } },
    });
    const purchaseRows = await this.prisma.purchase.findMany({
      where: { status: 'POSTED', invoiceDate: { gte: from, lte: to } },
      include: { allocations: { include: { payment: true } } },
    });
    const paymentsRows = await this.prisma.payment.findMany({
      where: { paymentDate: { gte: from, lte: to } },
      include: { allocations: true },
    });
    const expenseRows = await this.prisma.expense.findMany({
      where: { status: 'POSTED', expenseDate: { gte: from, lte: to } },
      include: { category: true, payments: true },
    });
    const bankGrouped = await this.prisma.bankTransaction.groupBy({
      by: ['importState'],
      where: { transactionDate: { gte: from, lte: to } },
      _count: { _all: true },
    });

    const salesSummary = this.summarizeInvoices(salesRows, todayIst);
    const purchaseSummary = this.summarizeInvoices(purchaseRows, todayIst);

    let inboundVerifiedTotal = new Decimal(0);
    let outboundVerifiedTotal = new Decimal(0);
    let pendingChequeTotal = new Decimal(0);
    let unallocatedCustomerCredits = new Decimal(0);
    let unallocatedSupplierAdvances = new Decimal(0);

    const byModeMap = new Map<PaymentMode, { inbound: Decimal; outbound: Decimal }>();
    for (const mode of PAYMENT_MODES) {
      byModeMap.set(mode, { inbound: new Decimal(0), outbound: new Decimal(0) });
    }

    for (const payment of paymentsRows) {
      const amt = new Decimal(payment.amount.toString());
      if (payment.verificationStatus === 'PENDING_CLEARING') {
        pendingChequeTotal = pendingChequeTotal.plus(amt);
        continue;
      }
      if (payment.verificationStatus !== 'VERIFIED') {
        continue;
      }

      const refunded = new Decimal(payment.refundedAmount.toString());
      const netAmt = Decimal.max(0, amt.minus(refunded));
      const mode: PaymentMode = payment.mode;
      const bucket = byModeMap.get(mode) ?? { inbound: new Decimal(0), outbound: new Decimal(0) };
      const allocatedSum = payment.allocations
        .filter((alloc) => alloc.status === 'ACTIVE')
        .reduce((sum, alloc) => sum.plus(alloc.allocatedAmount.toString()), new Decimal(0));
      const unallocated = Decimal.max(0, netAmt.minus(allocatedSum));

      if (payment.direction === 'INBOUND') {
        inboundVerifiedTotal = inboundVerifiedTotal.plus(netAmt);
        bucket.inbound = bucket.inbound.plus(netAmt);
        unallocatedCustomerCredits = unallocatedCustomerCredits.plus(unallocated);
      } else {
        outboundVerifiedTotal = outboundVerifiedTotal.plus(netAmt);
        bucket.outbound = bucket.outbound.plus(netAmt);
        unallocatedSupplierAdvances = unallocatedSupplierAdvances.plus(unallocated);
      }
      byModeMap.set(mode, bucket);
    }

    let expensePostedTotal = new Decimal(0);
    let expensePaidTotal = new Decimal(0);
    let expenseOutstandingTotal = new Decimal(0);
    const expenseByCat = new Map<
      string,
      { categoryId: string; categoryName: string; total: Decimal }
    >();

    for (const expense of expenseRows) {
      const total = new Decimal(expense.amount.toString());
      const paid = expense.payments.reduce(
        (sum, p) => sum.plus(p.amount.toString()),
        new Decimal(0),
      );
      const outstanding = Decimal.max(0, total.minus(paid));
      expensePostedTotal = expensePostedTotal.plus(total);
      expensePaidTotal = expensePaidTotal.plus(paid);
      expenseOutstandingTotal = expenseOutstandingTotal.plus(outstanding);

      const currentCat = expenseByCat.get(expense.categoryId) ?? {
        categoryId: expense.categoryId,
        categoryName: expense.category.name,
        total: new Decimal(0),
      };
      currentCat.total = currentCat.total.plus(total);
      expenseByCat.set(expense.categoryId, currentCat);
    }

    const bankStateCounts = new Map<string, number>();
    for (const entry of bankGrouped) {
      bankStateCounts.set(entry.importState, entry._count._all);
    }

    return {
      fromDate: fromStr,
      toDate: toStr,
      sales: {
        postedTotal: salesSummary.postedTotal.toFixed(2),
        invoiceCount: salesRows.length,
        settledCollected: salesSummary.settledTotal.toFixed(2),
        outstandingReceivables: salesSummary.outstandingTotal.toFixed(2),
        overdueCount: salesSummary.overdueCount,
      },
      purchases: {
        postedTotal: purchaseSummary.postedTotal.toFixed(2),
        invoiceCount: purchaseRows.length,
        settledPaid: purchaseSummary.settledTotal.toFixed(2),
        outstandingPayables: purchaseSummary.outstandingTotal.toFixed(2),
        overdueCount: purchaseSummary.overdueCount,
      },
      cashAndBankMovement: {
        inboundVerifiedTotal: inboundVerifiedTotal.toFixed(2),
        outboundVerifiedTotal: outboundVerifiedTotal.toFixed(2),
        pendingChequeTotal: pendingChequeTotal.toFixed(2),
        unallocatedCustomerCredits: unallocatedCustomerCredits.toFixed(2),
        unallocatedSupplierAdvances: unallocatedSupplierAdvances.toFixed(2),
        byMode: PAYMENT_MODES.map((mode) => {
          const item = byModeMap.get(mode)!;
          return {
            mode,
            inbound: item.inbound.toFixed(2),
            outbound: item.outbound.toFixed(2),
          };
        }).filter((entry) => entry.inbound !== '0.00' || entry.outbound !== '0.00'),
      },
      expenses: {
        postedTotal: expensePostedTotal.toFixed(2),
        paidTotal: expensePaidTotal.toFixed(2),
        outstandingTotal: expenseOutstandingTotal.toFixed(2),
        byCategory: Array.from(expenseByCat.values())
          .sort((a, b) => a.categoryName.localeCompare(b.categoryName))
          .map((cat) => ({
            categoryId: cat.categoryId,
            categoryName: cat.categoryName,
            total: cat.total.toFixed(2),
          })),
      },
      bankReconciliation: {
        importedCount: bankStateCounts.get('IMPORTED') ?? 0,
        suggestedCount: bankStateCounts.get('MATCH_SUGGESTED') ?? 0,
        confirmedCount: bankStateCounts.get('CONFIRMED') ?? 0,
        needsReviewCount: bankStateCounts.get('NEEDS_REVIEW') ?? 0,
      },
      netProfit: {
        status: 'UNAVAILABLE',
        reason:
          'Opening/closing inventory valuation, raw material yield, and cost of goods sold are outside MVP scope; net profit cannot be accurately derived from cash-flow and purchases alone.',
      },
    };
  }

  async getTrends(fromDate?: string, toDate?: string): Promise<ReportTrendPointDto[]> {
    const { from, to } = this.resolveDateRange(fromDate, toDate);
    const diffDays = Math.ceil((to.getTime() - from.getTime()) / (1000 * 60 * 60 * 24));
    const bucketKey = (date: Date): string =>
      diffDays > 45 ? formatDateOnly(date).slice(0, 7) : formatDateOnly(date);

    const sales = await this.prisma.sale.findMany({
      where: { status: 'POSTED', invoiceDate: { gte: from, lte: to } },
      select: { invoiceDate: true, totalAmount: true },
    });
    const purchases = await this.prisma.purchase.findMany({
      where: { status: 'POSTED', invoiceDate: { gte: from, lte: to } },
      select: { invoiceDate: true, totalAmount: true },
    });
    const expenses = await this.prisma.expense.findMany({
      where: { status: 'POSTED', expenseDate: { gte: from, lte: to } },
      select: { expenseDate: true, amount: true },
    });
    const payments = await this.prisma.payment.findMany({
      where: { verificationStatus: 'VERIFIED', paymentDate: { gte: from, lte: to } },
      select: { paymentDate: true, direction: true, amount: true, refundedAmount: true },
    });

    const map = new Map<
      string,
      {
        sales: Decimal;
        purchases: Decimal;
        expenses: Decimal;
        inbound: Decimal;
        outbound: Decimal;
      }
    >();

    const ensure = (period: string) => {
      let item = map.get(period);
      if (!item) {
        item = {
          sales: new Decimal(0),
          purchases: new Decimal(0),
          expenses: new Decimal(0),
          inbound: new Decimal(0),
          outbound: new Decimal(0),
        };
        map.set(period, item);
      }
      return item;
    };

    for (const s of sales) {
      const b = ensure(bucketKey(s.invoiceDate));
      b.sales = b.sales.plus(s.totalAmount.toString());
    }
    for (const p of purchases) {
      const b = ensure(bucketKey(p.invoiceDate));
      b.purchases = b.purchases.plus(p.totalAmount.toString());
    }
    for (const e of expenses) {
      const b = ensure(bucketKey(e.expenseDate));
      b.expenses = b.expenses.plus(e.amount.toString());
    }
    for (const pay of payments) {
      const b = ensure(bucketKey(pay.paymentDate));
      const net = Decimal.max(
        0,
        new Decimal(pay.amount.toString()).minus(pay.refundedAmount.toString()),
      );
      if (pay.direction === 'INBOUND') {
        b.inbound = b.inbound.plus(net);
      } else {
        b.outbound = b.outbound.plus(net);
      }
    }

    return Array.from(map.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([period, val]) => ({
        period,
        salesTotal: val.sales.toFixed(2),
        purchasesTotal: val.purchases.toFixed(2),
        expensesTotal: val.expenses.toFixed(2),
        inboundVerified: val.inbound.toFixed(2),
        outboundVerified: val.outbound.toFixed(2),
      }));
  }

  async getReceivables(): Promise<OutstandingDocumentItemDto[]> {
    const todayIst = getTodayIstDateString();
    const rows = await this.prisma.sale.findMany({
      where: { status: 'POSTED' },
      include: {
        customer: true,
        allocations: { include: { payment: true } },
      },
      orderBy: [{ dueDate: 'asc' }, { invoiceDate: 'asc' }],
    });

    return rows
      .map((row) => {
        const summary = this.summarizeSingleInvoice(row, todayIst);
        return {
          id: row.id,
          documentNo: row.invoiceNumber ?? row.externalReference ?? 'UNNUMBERED',
          partyId: row.customerId,
          partyName: row.customer.name,
          invoiceDate: formatDateOnly(row.invoiceDate),
          dueDate: row.dueDate ? formatDateOnly(row.dueDate) : null,
          totalAmount: new Decimal(row.totalAmount.toString()).toFixed(2),
          settledAmount: summary.settledAmount,
          pendingClearingAmount: summary.pendingClearingAmount,
          outstandingAmount: summary.outstandingAmount,
          derivedPaymentStatus: summary.derivedPaymentStatus,
          isOverdue: summary.isOverdue,
        };
      })
      .filter((item) => new Decimal(item.outstandingAmount).gt(0));
  }

  async getPayables(): Promise<OutstandingDocumentItemDto[]> {
    const todayIst = getTodayIstDateString();
    const rows = await this.prisma.purchase.findMany({
      where: { status: 'POSTED' },
      include: {
        supplier: true,
        allocations: { include: { payment: true } },
      },
      orderBy: [{ dueDate: 'asc' }, { invoiceDate: 'asc' }],
    });

    return rows
      .map((row) => {
        const summary = this.summarizeSingleInvoice(row, todayIst);
        return {
          id: row.id,
          documentNo: row.supplierInvoiceNo,
          partyId: row.supplierId,
          partyName: row.supplier.name,
          invoiceDate: formatDateOnly(row.invoiceDate),
          dueDate: row.dueDate ? formatDateOnly(row.dueDate) : null,
          totalAmount: new Decimal(row.totalAmount.toString()).toFixed(2),
          settledAmount: summary.settledAmount,
          pendingClearingAmount: summary.pendingClearingAmount,
          outstandingAmount: summary.outstandingAmount,
          derivedPaymentStatus: summary.derivedPaymentStatus,
          isOverdue: summary.isOverdue,
        };
      })
      .filter((item) => new Decimal(item.outstandingAmount).gt(0));
  }

  async exportCsv(
    type: ReportExportType,
    fromDate?: string,
    toDate?: string,
  ): Promise<{ filename: string; csv: string }> {
    const { fromStr, toStr, from, to } = this.resolveDateRange(fromDate, toDate);
    const todayIst = getTodayIstDateString();

    if (type === 'sales') {
      const rows = await this.prisma.sale.findMany({
        where: { invoiceDate: { gte: from, lte: to } },
        include: { customer: true, allocations: { include: { payment: true } } },
        orderBy: { invoiceDate: 'asc' },
      });
      const csv = buildCsv(
        [
          'Invoice Date',
          'Invoice Number',
          'Customer',
          'Status',
          'Taxable Subtotal (INR)',
          'GST Total (INR)',
          'Grand Total (INR)',
          'Settled (INR)',
          'Outstanding (INR)',
          'Payment Status',
        ],
        rows.map((r) => {
          const sum = this.summarizeSingleInvoice(r, todayIst);
          const totalTax = new Decimal(r.cgstTotal.toString())
            .plus(r.sgstTotal.toString())
            .plus(r.igstTotal.toString());
          return [
            formatDateOnly(r.invoiceDate),
            r.invoiceNumber ?? r.externalReference ?? '',
            r.customer.name,
            r.status,
            new Decimal(r.taxableSubtotal.toString()).toFixed(2),
            totalTax.toFixed(2),
            new Decimal(r.totalAmount.toString()).toFixed(2),
            sum.settledAmount,
            sum.outstandingAmount,
            sum.derivedPaymentStatus,
          ];
        }),
      );
      return { filename: `sales-${fromStr}-to-${toStr}.csv`, csv };
    }

    if (type === 'purchases') {
      const rows = await this.prisma.purchase.findMany({
        where: { invoiceDate: { gte: from, lte: to } },
        include: { supplier: true, allocations: { include: { payment: true } } },
        orderBy: { invoiceDate: 'asc' },
      });
      const csv = buildCsv(
        [
          'Invoice Date',
          'Supplier Invoice No',
          'Supplier',
          'Status',
          'Taxable Subtotal (INR)',
          'GST Total (INR)',
          'Grand Total (INR)',
          'Settled (INR)',
          'Outstanding (INR)',
          'Payment Status',
        ],
        rows.map((r) => {
          const sum = this.summarizeSingleInvoice(r, todayIst);
          const totalTax = new Decimal(r.cgstTotal.toString())
            .plus(r.sgstTotal.toString())
            .plus(r.igstTotal.toString());
          return [
            formatDateOnly(r.invoiceDate),
            r.supplierInvoiceNo,
            r.supplier.name,
            r.status,
            new Decimal(r.taxableSubtotal.toString()).toFixed(2),
            totalTax.toFixed(2),
            new Decimal(r.totalAmount.toString()).toFixed(2),
            sum.settledAmount,
            sum.outstandingAmount,
            sum.derivedPaymentStatus,
          ];
        }),
      );
      return { filename: `purchases-${fromStr}-to-${toStr}.csv`, csv };
    }

    if (type === 'expenses') {
      const rows = await this.prisma.expense.findMany({
        where: { expenseDate: { gte: from, lte: to } },
        include: { category: true, payments: true },
        orderBy: { expenseDate: 'asc' },
      });
      const csv = buildCsv(
        [
          'Expense Date',
          'Category',
          'Payee',
          'Description',
          'Status',
          'Mode',
          'Amount (INR)',
          'Paid (INR)',
          'Outstanding (INR)',
        ],
        rows.map((e) => {
          const paid = e.payments.reduce((sum, p) => sum.plus(p.amount.toString()), new Decimal(0));
          const outstanding = Decimal.max(0, new Decimal(e.amount.toString()).minus(paid));
          return [
            formatDateOnly(e.expenseDate),
            e.category.name,
            e.payeeName,
            e.description,
            e.status,
            e.paymentMode,
            new Decimal(e.amount.toString()).toFixed(2),
            paid.toFixed(2),
            e.status === 'CANCELLED' ? '0.00' : outstanding.toFixed(2),
          ];
        }),
      );
      return { filename: `expenses-${fromStr}-to-${toStr}.csv`, csv };
    }

    if (type === 'payments') {
      const rows = await this.prisma.payment.findMany({
        where: { paymentDate: { gte: from, lte: to } },
        include: { party: true, allocations: true },
        orderBy: { paymentDate: 'asc' },
      });
      const csv = buildCsv(
        [
          'Payment Date',
          'Direction',
          'Party',
          'Mode',
          'Verification Status',
          'Reference No',
          'Amount (INR)',
          'Refunded (INR)',
          'Allocated (INR)',
          'Unallocated (INR)',
        ],
        rows.map((p) => {
          const alloc = p.allocations
            .filter((a) => a.status === 'ACTIVE')
            .reduce((sum, a) => sum.plus(a.allocatedAmount.toString()), new Decimal(0));
          const net = Decimal.max(
            0,
            new Decimal(p.amount.toString()).minus(p.refundedAmount.toString()),
          );
          const unalloc = Decimal.max(0, net.minus(alloc));
          return [
            formatDateOnly(p.paymentDate),
            p.direction,
            p.party.name,
            p.mode,
            p.verificationStatus,
            p.referenceNo ?? '',
            new Decimal(p.amount.toString()).toFixed(2),
            new Decimal(p.refundedAmount.toString()).toFixed(2),
            alloc.toFixed(2),
            unalloc.toFixed(2),
          ];
        }),
      );
      return { filename: `payments-${fromStr}-to-${toStr}.csv`, csv };
    }

    if (type === 'receivables') {
      const items = await this.getReceivables();
      const csv = buildCsv(
        [
          'Invoice No',
          'Customer',
          'Invoice Date',
          'Due Date',
          'Total',
          'Settled',
          'Outstanding',
          'Overdue',
        ],
        items.map((item) => [
          item.documentNo,
          item.partyName,
          item.invoiceDate,
          item.dueDate ?? '',
          item.totalAmount,
          item.settledAmount,
          item.outstandingAmount,
          item.isOverdue ? 'YES' : 'NO',
        ]),
      );
      return { filename: `receivables-${todayIst}.csv`, csv };
    }

    const items = await this.getPayables();
    const csv = buildCsv(
      [
        'Supplier Invoice No',
        'Supplier',
        'Invoice Date',
        'Due Date',
        'Total',
        'Settled',
        'Outstanding',
        'Overdue',
      ],
      items.map((item) => [
        item.documentNo,
        item.partyName,
        item.invoiceDate,
        item.dueDate ?? '',
        item.totalAmount,
        item.settledAmount,
        item.outstandingAmount,
        item.isOverdue ? 'YES' : 'NO',
      ]),
    );
    return { filename: `payables-${todayIst}.csv`, csv };
  }

  private summarizeSingleInvoice(row: InvoiceWithPaymentAllocations, todayIst: string) {
    let settled = new Decimal(0);
    let pendingClearing = new Decimal(0);
    for (const alloc of row.allocations) {
      if (alloc.status !== 'ACTIVE') continue;
      if (alloc.payment.verificationStatus === 'VERIFIED') {
        settled = settled.plus(alloc.allocatedAmount.toString());
      } else if (alloc.payment.verificationStatus === 'PENDING_CLEARING') {
        pendingClearing = pendingClearing.plus(alloc.allocatedAmount.toString());
      }
    }

    return deriveInvoicePaymentSummary({
      status: row.status,
      totalAmount: new Decimal(row.totalAmount.toString()).toFixed(2),
      settledAmount: settled.toFixed(2),
      pendingClearingAmount: pendingClearing.toFixed(2),
      dueDate: row.dueDate ? formatDateOnly(row.dueDate) : null,
      todayIst,
    });
  }

  private summarizeInvoices(
    rows: InvoiceWithPaymentAllocations[],
    todayIst: string,
  ): {
    postedTotal: Decimal;
    settledTotal: Decimal;
    outstandingTotal: Decimal;
    overdueCount: number;
  } {
    let postedTotal = new Decimal(0);
    let settledTotal = new Decimal(0);
    let outstandingTotal = new Decimal(0);
    let overdueCount = 0;

    for (const row of rows) {
      const summary = this.summarizeSingleInvoice(row, todayIst);
      postedTotal = postedTotal.plus(row.totalAmount.toString());
      settledTotal = settledTotal.plus(summary.settledAmount);
      outstandingTotal = outstandingTotal.plus(summary.outstandingAmount);
      if (summary.isOverdue) {
        overdueCount += 1;
      }
    }

    return { postedTotal, settledTotal, outstandingTotal, overdueCount };
  }
}
