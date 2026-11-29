'use client';

import type {
  CatalogItemDto,
  CatalogItemKind,
  OwnerProfileDto,
  PaginatedResponse,
  UnitDto,
} from '@jute/contracts';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { AppShell } from '@/components/AppShell';
import { StatusBadge } from '@/components/StatusBadge';
import { ApiClientError, apiFetch } from '@/lib/api-client';

export function CatalogManager() {
  const router = useRouter();
  const [profile, setProfile] = useState<OwnerProfileDto | null>(null);
  const [units, setUnits] = useState<UnitDto[]>([]);
  const [items, setItems] = useState<CatalogItemDto[]>([]);
  const [loading, setLoading] = useState(true);

  const [unitCode, setUnitCode] = useState('');
  const [unitName, setUnitName] = useState('');

  const [search, setSearch] = useState('');
  const [kindFilter, setKindFilter] = useState<'ALL' | CatalogItemKind>('ALL');
  const [includeInactive, setIncludeInactive] = useState(false);

  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [editingVersion, setEditingVersion] = useState<number | undefined>(undefined);
  const [kind, setKind] = useState<CatalogItemKind>('RAW_MATERIAL');
  const [name, setName] = useState('');
  const [skuCode, setSkuCode] = useState('');
  const [unitId, setUnitId] = useState('');
  const [hsnSacCode, setHsnSacCode] = useState('');
  const [referenceRate, setReferenceRate] = useState('');
  const [isPurchasable, setIsPurchasable] = useState(true);
  const [isSalable, setIsSalable] = useState(false);
  const [notes, setNotes] = useState('');
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'error'; text: string } | null>(
    null,
  );

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      params.set('page', '1');
      params.set('pageSize', '50');
      if (kindFilter !== 'ALL') params.set('kind', kindFilter);
      if (search.trim()) params.set('search', search.trim());
      if (includeInactive) params.set('includeInactive', 'true');

      const [profileData, unitsData, itemsData] = await Promise.all([
        apiFetch<OwnerProfileDto>('/owner-profile'),
        apiFetch<UnitDto[]>('/catalog/units'),
        apiFetch<PaginatedResponse<CatalogItemDto>>(`/catalog/items?${params.toString()}`),
      ]);
      setProfile(profileData);
      setUnits(unitsData);
      setItems(itemsData.items);
      if (unitsData.length > 0 && !unitId) {
        setUnitId(unitsData[0].id);
      }
    } catch (err) {
      if (err instanceof ApiClientError && err.statusCode === 401) {
        router.replace('/login');
        return;
      }
      setFeedback({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Unable to load catalogue.',
      });
    } finally {
      setLoading(false);
    }
  }, [includeInactive, kindFilter, router, search, unitId]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  async function handleCreateUnit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFeedback(null);
    try {
      const created = await apiFetch<UnitDto>('/catalog/units', {
        method: 'POST',
        body: JSON.stringify({ code: unitCode.trim(), name: unitName.trim() }),
      });
      setUnitCode('');
      setUnitName('');
      if (!unitId) setUnitId(created.id);
      setFeedback({ tone: 'success', text: `Unit '${created.code}' added.` });
      await loadData();
    } catch (err) {
      setFeedback({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Unable to create unit.',
      });
    }
  }

  function resetItemForm() {
    setEditingItemId(null);
    setEditingVersion(undefined);
    setKind('RAW_MATERIAL');
    setName('');
    setSkuCode('');
    setHsnSacCode('');
    setReferenceRate('');
    setIsPurchasable(true);
    setIsSalable(false);
    setNotes('');
  }

  function startEditItem(item: CatalogItemDto) {
    setEditingItemId(item.id);
    setEditingVersion(item.version);
    setKind(item.kind);
    setName(item.name);
    setSkuCode(item.skuCode ?? '');
    setUnitId(item.unitId);
    setHsnSacCode(item.hsnSacCode ?? '');
    setReferenceRate(item.referenceRate ?? '');
    setIsPurchasable(item.isPurchasable);
    setIsSalable(item.isSalable);
    setNotes(item.notes ?? '');
    setFeedback(null);
  }

  async function handleSubmitItem(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFeedback(null);

    const payload = {
      kind,
      name: name.trim(),
      skuCode: skuCode.trim() || undefined,
      unitId,
      hsnSacCode: hsnSacCode.trim() || undefined,
      referenceRate: referenceRate.trim() || undefined,
      isPurchasable,
      isSalable,
      notes: notes.trim() || undefined,
    };

    try {
      if (editingItemId) {
        await apiFetch<CatalogItemDto>(`/catalog/items/${editingItemId}`, {
          method: 'PATCH',
          body: JSON.stringify({ ...payload, expectedVersion: editingVersion }),
        });
        setFeedback({ tone: 'success', text: 'Catalogue item updated.' });
      } else {
        await apiFetch<CatalogItemDto>('/catalog/items', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        setFeedback({ tone: 'success', text: 'Catalogue item added.' });
      }
      resetItemForm();
      await loadData();
    } catch (err) {
      setFeedback({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Unable to save item.',
      });
    }
  }

  async function handleToggleItemActive(item: CatalogItemDto) {
    const action = item.isActive ? 'archive' : 'restore';
    await apiFetch(`/catalog/items/${item.id}/${action}`, { method: 'POST', body: '{}' });
    setFeedback({
      tone: 'success',
      text: item.isActive ? `${item.name} archived.` : `${item.name} restored.`,
    });
    await loadData();
  }

  if (loading && !profile) {
    return (
      <main className="mx-auto max-w-6xl px-6 py-12">
        <p className="text-sm text-stone-600">Loading catalogue...</p>
      </main>
    );
  }

  if (!profile) {
    return null;
  }

  return (
    <AppShell profile={profile}>
      {feedback ? (
        <div
          role="status"
          className={`rounded-md border px-4 py-2 text-sm ${
            feedback.tone === 'success'
              ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
              : 'border-red-300 bg-red-50 text-red-900'
          }`}
        >
          {feedback.text}
        </div>
      ) : null}

      <section className="rounded-lg border border-stone-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-stone-900">Measurement Units</h2>
            <p className="text-xs text-stone-600">
              Configure business units (e.g. kg, piece, bundle, roll, metre, bale). Unit conversions
              are excluded until confirmed.
            </p>
          </div>
          <form onSubmit={(e) => void handleCreateUnit(e)} className="flex flex-wrap gap-2">
            <input
              type="text"
              required
              aria-label="Unit code"
              placeholder="Code (e.g. kg)"
              value={unitCode}
              onChange={(e) => setUnitCode(e.target.value)}
              className="w-32 rounded-md border border-stone-300 px-3 py-1.5 text-sm"
            />
            <input
              type="text"
              required
              aria-label="Unit name"
              placeholder="Display name (e.g. Kilogram)"
              value={unitName}
              onChange={(e) => setUnitName(e.target.value)}
              className="w-48 rounded-md border border-stone-300 px-3 py-1.5 text-sm"
            />
            <button
              type="submit"
              className="rounded-md bg-stone-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-stone-800"
            >
              Add Unit
            </button>
          </form>
        </div>

        <div className="mt-3 flex flex-wrap gap-2">
          {units.length === 0 ? (
            <p className="text-xs text-stone-500">No units configured yet. Add a unit above.</p>
          ) : (
            units.map((u) => (
              <span
                key={u.id}
                className="rounded-full border border-stone-300 bg-stone-100 px-3 py-1 text-xs font-medium text-stone-800"
              >
                {u.name} ({u.code})
              </span>
            ))
          )}
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-3">
        <section className="rounded-lg border border-stone-200 bg-white p-5 shadow-sm lg:col-span-1">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-stone-900">
              {editingItemId ? 'Edit Catalogue Item' : 'Add Material / Product / Service'}
            </h2>
            {editingItemId ? (
              <button
                type="button"
                onClick={resetItemForm}
                className="text-xs font-medium text-stone-600 underline"
              >
                Cancel edit
              </button>
            ) : null}
          </div>

          <form onSubmit={(e) => void handleSubmitItem(e)} className="mt-4 space-y-3">
            <div>
              <label htmlFor="item-kind" className="block text-sm font-medium text-stone-700">
                Category
              </label>
              <select
                id="item-kind"
                value={kind}
                onChange={(e) => setKind(e.target.value as CatalogItemKind)}
                className="mt-1 block w-full rounded-md border border-stone-300 bg-white px-3 py-2 text-sm"
              >
                <option value="RAW_MATERIAL">Raw Material</option>
                <option value="FINISHED_GOOD">Finished Good</option>
                <option value="SERVICE">Service / Freight / Charge</option>
                <option value="OTHER">Other</option>
              </select>
            </div>

            <div>
              <label htmlFor="item-name" className="block text-sm font-medium text-stone-700">
                Item name
              </label>
              <input
                id="item-name"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="mt-1 block w-full rounded-md border border-stone-300 px-3 py-2 text-sm"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="item-unit" className="block text-sm font-medium text-stone-700">
                  Unit
                </label>
                <select
                  id="item-unit"
                  required
                  value={unitId}
                  onChange={(e) => setUnitId(e.target.value)}
                  className="mt-1 block w-full rounded-md border border-stone-300 bg-white px-3 py-2 text-sm"
                >
                  <option value="" disabled>
                    Select unit
                  </option>
                  {units.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name} ({u.code})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="item-sku" className="block text-sm font-medium text-stone-700">
                  SKU / Code (optional)
                </label>
                <input
                  id="item-sku"
                  type="text"
                  value={skuCode}
                  onChange={(e) => setSkuCode(e.target.value)}
                  className="mt-1 block w-full rounded-md border border-stone-300 px-3 py-2 text-sm uppercase"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="item-hsn" className="block text-sm font-medium text-stone-700">
                  HSN / SAC (optional)
                </label>
                <input
                  id="item-hsn"
                  type="text"
                  value={hsnSacCode}
                  onChange={(e) => setHsnSacCode(e.target.value)}
                  className="mt-1 block w-full rounded-md border border-stone-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label htmlFor="item-rate" className="block text-sm font-medium text-stone-700">
                  Reference rate (optional)
                </label>
                <input
                  id="item-rate"
                  type="text"
                  inputMode="decimal"
                  placeholder="0.00"
                  value={referenceRate}
                  onChange={(e) => setReferenceRate(e.target.value)}
                  className="mt-1 block w-full rounded-md border border-stone-300 px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div className="flex gap-4 text-sm">
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={isPurchasable}
                  onChange={(e) => setIsPurchasable(e.target.checked)}
                />
                Purchasable
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={isSalable}
                  onChange={(e) => setIsSalable(e.target.checked)}
                />
                Salable
              </label>
            </div>

            <div>
              <label htmlFor="item-notes" className="block text-sm font-medium text-stone-700">
                Notes
              </label>
              <input
                id="item-notes"
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="mt-1 block w-full rounded-md border border-stone-300 px-3 py-2 text-sm"
              />
            </div>

            <button
              type="submit"
              disabled={!unitId}
              className="w-full rounded-md bg-stone-900 px-4 py-2 text-sm font-medium text-white hover:bg-stone-800 disabled:opacity-60"
            >
              {editingItemId ? 'Save Item' : 'Create Item'}
            </button>
          </form>
        </section>

        <section className="rounded-lg border border-stone-200 bg-white p-5 shadow-sm lg:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-base font-semibold text-stone-900">
              Line-Item Catalogue (No Stock Tracking in MVP)
            </h2>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="search"
                aria-label="Search catalogue"
                placeholder="Search item, SKU, HSN..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="rounded-md border border-stone-300 px-3 py-1.5 text-sm"
              />
              <select
                aria-label="Filter by category"
                value={kindFilter}
                onChange={(e) => setKindFilter(e.target.value as 'ALL' | CatalogItemKind)}
                className="rounded-md border border-stone-300 bg-white px-3 py-1.5 text-sm"
              >
                <option value="ALL">All Categories</option>
                <option value="RAW_MATERIAL">Raw Materials</option>
                <option value="FINISHED_GOOD">Finished Goods</option>
                <option value="SERVICE">Services</option>
                <option value="OTHER">Other</option>
              </select>
              <label className="flex items-center gap-1.5 text-xs text-stone-700">
                <input
                  type="checkbox"
                  checked={includeInactive}
                  onChange={(e) => setIncludeInactive(e.target.checked)}
                />
                Show archived
              </label>
            </div>
          </div>

          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-stone-200 text-stone-600">
                  <th className="py-2 pr-4">Item</th>
                  <th className="py-2 pr-4">Category</th>
                  <th className="py-2 pr-4">Unit</th>
                  <th className="py-2 pr-4">HSN/SAC</th>
                  <th className="py-2 pr-4">Ref. Rate</th>
                  <th className="py-2 pr-4">Status</th>
                  <th className="py-2">Actions</th>
                </tr>
              </thead>
              <tbody>
                {items.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-6 text-center text-stone-500">
                      No catalogue items found.
                    </td>
                  </tr>
                ) : (
                  items.map((item) => (
                    <tr key={item.id} className="border-b border-stone-100">
                      <td className="py-2 pr-4 font-medium text-stone-900">
                        {item.name}
                        {item.skuCode ? (
                          <span className="block font-mono text-xs font-normal text-stone-500">
                            {item.skuCode}
                          </span>
                        ) : null}
                      </td>
                      <td className="py-2 pr-4">
                        <StatusBadge tone="neutral" label={item.kind} />
                      </td>
                      <td className="py-2 pr-4 text-stone-700">{item.unit.code}</td>
                      <td className="py-2 pr-4 font-mono text-xs text-stone-700">
                        {item.hsnSacCode ?? '—'}
                      </td>
                      <td className="py-2 pr-4 font-mono text-xs text-stone-700">
                        {item.referenceRate ?? '—'}
                      </td>
                      <td className="py-2 pr-4">
                        <StatusBadge
                          tone={item.isActive ? 'success' : 'warning'}
                          label={item.isActive ? 'Active' : 'Archived'}
                        />
                      </td>
                      <td className="space-x-2 py-2 text-xs">
                        <button
                          type="button"
                          onClick={() => startEditItem(item)}
                          className="font-medium text-stone-800 underline"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleToggleItemActive(item)}
                          className="font-medium text-amber-800 underline"
                        >
                          {item.isActive ? 'Archive' : 'Restore'}
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </AppShell>
  );
}
