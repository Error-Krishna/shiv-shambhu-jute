'use client';

import type { CatalogItemDto, TaxRateDto } from '@jute/contracts';

export interface EditableInvoiceLine {
  catalogItemId: string;
  description: string;
  hsnSacCode: string;
  unitCode: string;
  quantity: string;
  unitRate: string;
  discountAmount: string;
  taxRateId: string;
  taxRatePercent: string;
}

interface InvoiceLineEditorProps {
  lines: EditableInvoiceLine[];
  catalogItems: CatalogItemDto[];
  taxRates: TaxRateDto[];
  onChange: (nextLines: EditableInvoiceLine[]) => void;
}

export function createEmptyInvoiceLine(): EditableInvoiceLine {
  return {
    catalogItemId: '',
    description: '',
    hsnSacCode: '',
    unitCode: 'kg',
    quantity: '1',
    unitRate: '0.00',
    discountAmount: '0.00',
    taxRateId: '',
    taxRatePercent: '0',
  };
}

export function InvoiceLineEditor({
  lines,
  catalogItems,
  taxRates,
  onChange,
}: InvoiceLineEditorProps) {
  function updateLine(index: number, patch: Partial<EditableInvoiceLine>) {
    const next = lines.map((line, idx) => (idx === index ? { ...line, ...patch } : line));
    onChange(next);
  }

  function selectCatalogItem(index: number, itemId: string) {
    const found = catalogItems.find((item) => item.id === itemId);
    if (!found) {
      updateLine(index, { catalogItemId: '' });
      return;
    }
    updateLine(index, {
      catalogItemId: found.id,
      description: found.name,
      hsnSacCode: found.hsnSacCode ?? '',
      unitCode: found.unit.code,
      unitRate: found.referenceRate ?? lines[index]?.unitRate ?? '0.00',
    });
  }

  function selectTaxRate(index: number, taxRateId: string) {
    const found = taxRates.find((t) => t.id === taxRateId);
    updateLine(index, {
      taxRateId,
      taxRatePercent: found ? found.ratePercent : '0',
    });
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <span className="text-sm font-medium text-stone-800">Line Items</span>
        <button
          type="button"
          onClick={() => onChange([...lines, createEmptyInvoiceLine()])}
          className="rounded border border-stone-300 bg-white px-2.5 py-1 text-xs font-medium text-stone-800 hover:bg-stone-100"
        >
          + Add Line Item
        </button>
      </div>

      <div className="space-y-2">
        {lines.map((line, index) => (
          <div
            key={index}
            className="grid gap-2 rounded-md border border-stone-200 bg-stone-50 p-3 md:grid-cols-12"
          >
            <div className="md:col-span-3">
              <label className="block text-xs text-stone-600">
                Catalogue Item
                <select
                  value={line.catalogItemId}
                  onChange={(e) => selectCatalogItem(index, e.target.value)}
                  className="mt-1 w-full rounded border border-stone-300 bg-white px-2 py-1.5 text-xs"
                >
                  <option value="">Custom item</option>
                  {catalogItems.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name} ({item.unit.code})
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <div className="md:col-span-3">
              <label className="block text-xs text-stone-600">
                Description
                <input
                  type="text"
                  required
                  value={line.description}
                  onChange={(e) => updateLine(index, { description: e.target.value })}
                  className="mt-1 w-full rounded border border-stone-300 bg-white px-2 py-1.5 text-xs"
                />
              </label>
            </div>
            <div className="md:col-span-1">
              <label className="block text-xs text-stone-600">
                Unit
                <input
                  type="text"
                  required
                  value={line.unitCode}
                  onChange={(e) => updateLine(index, { unitCode: e.target.value })}
                  className="mt-1 w-full rounded border border-stone-300 bg-white px-2 py-1.5 text-xs"
                />
              </label>
            </div>
            <div className="md:col-span-1">
              <label className="block text-xs text-stone-600">
                Qty
                <input
                  type="text"
                  required
                  value={line.quantity}
                  onChange={(e) => updateLine(index, { quantity: e.target.value })}
                  className="mt-1 w-full rounded border border-stone-300 bg-white px-2 py-1.5 text-xs"
                />
              </label>
            </div>
            <div className="md:col-span-2">
              <label className="block text-xs text-stone-600">
                Rate (₹)
                <input
                  type="text"
                  required
                  value={line.unitRate}
                  onChange={(e) => updateLine(index, { unitRate: e.target.value })}
                  className="mt-1 w-full rounded border border-stone-300 bg-white px-2 py-1.5 text-xs"
                />
              </label>
            </div>
            <div className="md:col-span-2">
              <label className="block text-xs text-stone-600">
                GST Slab
                <select
                  value={line.taxRateId}
                  onChange={(e) => selectTaxRate(index, e.target.value)}
                  className="mt-1 w-full rounded border border-stone-300 bg-white px-2 py-1.5 text-xs"
                >
                  <option value="">0% / Manual</option>
                  {taxRates.map((rate) => (
                    <option key={rate.id} value={rate.id}>
                      {rate.name} ({rate.ratePercent}%)
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <div className="flex items-end justify-between md:col-span-12">
              <div className="flex flex-wrap gap-3">
                <label className="text-xs text-stone-600">
                  HSN/SAC
                  <input
                    type="text"
                    value={line.hsnSacCode}
                    onChange={(e) => updateLine(index, { hsnSacCode: e.target.value })}
                    className="ml-2 w-28 rounded border border-stone-300 bg-white px-2 py-1 text-xs"
                  />
                </label>
                <label className="text-xs text-stone-600">
                  Discount (₹)
                  <input
                    type="text"
                    value={line.discountAmount}
                    onChange={(e) => updateLine(index, { discountAmount: e.target.value })}
                    className="ml-2 w-24 rounded border border-stone-300 bg-white px-2 py-1 text-xs"
                  />
                </label>
                <label className="text-xs text-stone-600">
                  Rate %
                  <input
                    type="text"
                    value={line.taxRatePercent}
                    onChange={(e) =>
                      updateLine(index, { taxRateId: '', taxRatePercent: e.target.value })
                    }
                    className="ml-2 w-20 rounded border border-stone-300 bg-white px-2 py-1 text-xs"
                  />
                </label>
              </div>
              {lines.length > 1 ? (
                <button
                  type="button"
                  onClick={() => onChange(lines.filter((_, i) => i !== index))}
                  className="text-xs font-medium text-red-700 hover:underline"
                >
                  Remove
                </button>
              ) : null}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
