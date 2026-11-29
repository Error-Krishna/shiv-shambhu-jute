'use client';

import {
  ENTRY_MODES,
  PRICING_MODES,
  SUPPLY_TYPES,
  type CatalogItemDto,
  type EntryMode,
  type InvoiceTotalsPreviewDto,
  type PaginatedResponse,
  type PartyDto,
  type PricingMode,
  type SaleDto,
  type SupplyType,
  type TaxRateDto,
} from '@jute/contracts';
import { useCallback, useEffect, useState } from 'react';
import { AppShell } from '@/components/AppShell';
import {
  createEmptyInvoiceLine,
  type EditableInvoiceLine,
  InvoiceLineEditor,
} from '@/components/InvoiceLineEditor';
import { StatusBadge } from '@/components/StatusBadge';
import { apiDownload, apiFetch } from '@/lib/api-client';
import {
  formatInr,
  getDocumentBadgeTone,
  getPaymentBadgeTone,
  todayDateInput,
} from '@/lib/format-inr';
import { useOwnerSession } from '@/lib/useOwnerSession';

export function SalesManager() {
  const { profile, authError, authLoading } = useOwnerSession();
  const [sales, setSales] = useState<SaleDto[]>([]);
  const [customers, setCustomers] = useState<PartyDto[]>([]);
  const [catalogItems, setCatalogItems] = useState<CatalogItemDto[]>([]);
  const [taxRates, setTaxRates] = useState<TaxRateDto[]>([]);

  const [customerId, setCustomerId] = useState('');
  const [entryMode, setEntryMode] = useState<EntryMode>('APP_ENTRY');
  const [externalReference, setExternalReference] = useState('');
  const [invoiceDate, setInvoiceDate] = useState(todayDateInput());
  const [dueDate, setDueDate] = useState('');
  const [pricingMode, setPricingMode] = useState<PricingMode>('EXCLUSIVE');
  const [supplyType, setSupplyType] = useState<SupplyType>('INTRA_STATE');
  const [freightCharges, setFreightCharges] = useState('0.00');
  const [lines, setLines] = useState<EditableInvoiceLine[]>([createEmptyInvoiceLine()]);
  const [preview, setPreview] = useState<InvoiceTotalsPreviewDto | null>(null);

  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    try {
      const [saleRes, partyRes, catRes, taxRes] = await Promise.all([
        apiFetch<PaginatedResponse<SaleDto>>('/sales?pageSize=50'),
        apiFetch<PaginatedResponse<PartyDto>>('/parties?pageSize=100'),
        apiFetch<PaginatedResponse<CatalogItemDto>>('/catalog/items?pageSize=100'),
        apiFetch<TaxRateDto[]>('/settings/tax-rates'),
      ]);
      setSales(saleRes.items);
      setCustomers(partyRes.items.filter((p) => p.partyType !== 'SUPPLIER' && p.isActive));
      setCatalogItems(catRes.items.filter((i) => i.isSalable && i.isActive));
      setTaxRates(taxRes);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load sales');
    }
  }, []);

  useEffect(() => {
    if (profile) void loadData();
  }, [profile, loadData]);

  function buildPayload() {
    return {
      customerId,
      entryMode,
      externalReference: externalReference || undefined,
      invoiceDate,
      dueDate: dueDate || undefined,
      pricingMode,
      supplyType,
      freightCharges,
      lines: lines.map((l) => ({
        catalogItemId: l.catalogItemId || undefined,
        description: l.description,
        hsnSacCode: l.hsnSacCode || undefined,
        unitCode: l.unitCode,
        quantity: l.quantity,
        unitRate: l.unitRate,
        discountAmount: l.discountAmount || '0.00',
        taxRateId: l.taxRateId || undefined,
        taxRatePercent: l.taxRatePercent || '0',
      })),
    };
  }

  async function runPreview() {
    setError(null);
    try {
      const calc = await apiFetch<InvoiceTotalsPreviewDto>('/sales/preview', {
        method: 'POST',
        body: JSON.stringify({
          pricingMode,
          supplyType,
          freightCharges,
          lines: buildPayload().lines,
        }),
      });
      setPreview(calc);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Preview calculation failed');
    }
  }

  async function createDraft(e: React.FormEvent) {
    e.preventDefault();
    setNotice(null);
    setError(null);
    try {
      await apiFetch<SaleDto>('/sales', {
        method: 'POST',
        body: JSON.stringify(buildPayload()),
      });
      setExternalReference('');
      setPreview(null);
      setLines([createEmptyInvoiceLine()]);
      setNotice(
        'Sales invoice draft saved. Post it when ready to assign the sequential FY number.',
      );
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create draft sale');
    }
  }

  async function postSale(id: string) {
    setNotice(null);
    setError(null);
    try {
      const posted = await apiFetch<SaleDto>(`/sales/${id}/post`, {
        method: 'POST',
        headers: { 'Idempotency-Key': `web-post-sale-${id}` },
        body: JSON.stringify({}),
      });
      setNotice(
        posted.invoiceNumber
          ? `Invoice ${posted.invoiceNumber} issued & posted.`
          : 'External sales record posted.',
      );
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to post sale');
    }
  }

  async function cancelSale(id: string) {
    const reason = window.prompt('Reason for cancelling this sales invoice?');
    if (!reason || reason.trim().length < 3) return;
    setError(null);
    try {
      await apiFetch<SaleDto>(`/sales/${id}/cancel`, {
        method: 'POST',
        body: JSON.stringify({ reason }),
      });
      setNotice('Sales invoice cancelled (issued invoice number preserved & never reused).');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to cancel sale');
    }
  }

  function buildWhatsAppShareUrl(sale: SaleDto): string {
    const numberLabel = sale.invoiceNumber ?? sale.externalReference ?? sale.id.slice(0, 8);
    const text = `Namaste ${sale.customerName}, Invoice ${numberLabel} dated ${sale.invoiceDate} for ${formatInr(sale.totalAmount)} (Balance due: ${formatInr(sale.outstandingAmount)}) has been issued. Please let us know once paid.`;
    return `https://wa.me/?text=${encodeURIComponent(text)}`;
  }

  if (authLoading) return <div className="p-8 text-sm text-stone-600">Loading sales...</div>;
  if (!profile) {
    return (
      <div className="p-8 text-sm text-red-700" role="alert">
        {authError ?? 'Authentication required.'}
      </div>
    );
  }

  return (
    <AppShell profile={profile}>
      {notice ? (
        <div
          role="status"
          className="rounded-md border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900"
        >
          {notice}
        </div>
      ) : null}
      {error ? (
        <div
          role="alert"
          className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-900"
        >
          {error}
        </div>
      ) : null}

      <section className="rounded-lg border border-stone-200 bg-white p-6">
        <h2 className="text-lg font-semibold text-stone-900">Create Sales Invoice Draft</h2>
        <form onSubmit={(e) => void createDraft(e)} className="mt-4 space-y-4">
          <div className="grid gap-3 md:grid-cols-4">
            <label className="text-xs font-medium text-stone-700">
              Customer
              <select
                required
                value={customerId}
                onChange={(e) => setCustomerId(e.target.value)}
                className="mt-1 w-full rounded border border-stone-300 px-2.5 py-2 text-sm"
              >
                <option value="">Select customer...</option>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-xs font-medium text-stone-700">
              Entry Mode
              <select
                value={entryMode}
                onChange={(e) => setEntryMode(e.target.value as EntryMode)}
                className="mt-1 w-full rounded border border-stone-300 px-2.5 py-2 text-sm"
              >
                {ENTRY_MODES.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-xs font-medium text-stone-700">
              External Invoice Ref (optional)
              <input
                type="text"
                value={externalReference}
                onChange={(e) => setExternalReference(e.target.value)}
                className="mt-1 w-full rounded border border-stone-300 px-2.5 py-2 text-sm"
              />
            </label>
            <label className="text-xs font-medium text-stone-700">
              Invoice Date
              <input
                type="date"
                required
                value={invoiceDate}
                onChange={(e) => setInvoiceDate(e.target.value)}
                className="mt-1 w-full rounded border border-stone-300 px-2.5 py-2 text-sm"
              />
            </label>
            <label className="text-xs font-medium text-stone-700">
              Due Date
              <input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="mt-1 w-full rounded border border-stone-300 px-2.5 py-2 text-sm"
              />
            </label>
            <label className="text-xs font-medium text-stone-700">
              Pricing Mode
              <select
                value={pricingMode}
                onChange={(e) => setPricingMode(e.target.value as PricingMode)}
                className="mt-1 w-full rounded border border-stone-300 px-2.5 py-2 text-sm"
              >
                {PRICING_MODES.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-xs font-medium text-stone-700">
              GST Treatment
              <select
                value={supplyType}
                onChange={(e) => setSupplyType(e.target.value as SupplyType)}
                className="mt-1 w-full rounded border border-stone-300 px-2.5 py-2 text-sm"
              >
                {SUPPLY_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-xs font-medium text-stone-700">
              Freight (₹)
              <input
                type="text"
                value={freightCharges}
                onChange={(e) => setFreightCharges(e.target.value)}
                className="mt-1 w-full rounded border border-stone-300 px-2.5 py-2 text-sm"
              />
            </label>
          </div>

          <InvoiceLineEditor
            lines={lines}
            catalogItems={catalogItems}
            taxRates={taxRates}
            onChange={setLines}
          />

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => void runPreview()}
              className="rounded-md border border-stone-300 bg-white px-3 py-2 text-sm font-medium text-stone-800 hover:bg-stone-100"
            >
              Preview Totals
            </button>
            <button
              type="submit"
              className="rounded-md bg-stone-900 px-4 py-2 text-sm font-medium text-white hover:bg-stone-800"
            >
              Save Sales Draft
            </button>
            {preview ? (
              <span className="text-xs text-stone-700">
                Taxable: {formatInr(preview.taxableSubtotal)} + GST{' '}
                {formatInr(
                  Number(preview.cgstTotal) + Number(preview.sgstTotal) + Number(preview.igstTotal),
                )}{' '}
                = <strong className="text-stone-900">{formatInr(preview.totalAmount)}</strong>
              </span>
            ) : null}
          </div>
        </form>
      </section>

      <section className="rounded-lg border border-stone-200 bg-white p-6">
        <h3 className="mb-3 text-base font-semibold text-stone-900">Sales Invoices</h3>
        {sales.length === 0 ? (
          <p className="text-xs text-stone-500">No sales records yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-stone-200 text-stone-600">
                  <th className="py-2">Date</th>
                  <th className="py-2">Invoice #</th>
                  <th className="py-2">Customer</th>
                  <th className="py-2">Status</th>
                  <th className="py-2">Payment</th>
                  <th className="py-2 text-right">Total</th>
                  <th className="py-2 text-right">Balance</th>
                  <th className="py-2 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {sales.map((s) => (
                  <tr key={s.id} className="border-b border-stone-100">
                    <td className="py-2">{s.invoiceDate}</td>
                    <td className="py-2 font-medium">
                      {s.invoiceNumber ?? s.externalReference ?? 'DRAFT'}
                    </td>
                    <td className="py-2">{s.customerName}</td>
                    <td className="py-2">
                      <StatusBadge tone={getDocumentBadgeTone(s.status)} label={s.status} />
                    </td>
                    <td className="py-2">
                      <StatusBadge
                        tone={getPaymentBadgeTone(s.derivedPaymentStatus, s.isOverdue)}
                        label={s.isOverdue ? 'OVERDUE' : s.derivedPaymentStatus}
                      />
                    </td>
                    <td className="py-2 text-right font-medium">{formatInr(s.totalAmount)}</td>
                    <td className="py-2 text-right">{formatInr(s.outstandingAmount)}</td>
                    <td className="py-2 text-right space-x-2">
                      {s.status === 'DRAFT' ? (
                        <button
                          type="button"
                          onClick={() => void postSale(s.id)}
                          className="font-medium text-emerald-800 underline"
                        >
                          Post & Issue #
                        </button>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              void apiDownload(
                                `/sales/${s.id}/pdf`,
                                `${(s.invoiceNumber ?? s.id).replaceAll('/', '-')}.pdf`,
                              )
                            }
                            className="font-medium text-stone-800 underline"
                          >
                            Download PDF
                          </button>
                          <a
                            href={buildWhatsAppShareUrl(s)}
                            target="_blank"
                            rel="noreferrer"
                            className="font-medium text-emerald-700 underline"
                          >
                            WhatsApp
                          </a>
                        </>
                      )}
                      {s.status !== 'CANCELLED' ? (
                        <button
                          type="button"
                          onClick={() => void cancelSale(s.id)}
                          className="font-medium text-red-700 underline"
                        >
                          Cancel
                        </button>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </AppShell>
  );
}
