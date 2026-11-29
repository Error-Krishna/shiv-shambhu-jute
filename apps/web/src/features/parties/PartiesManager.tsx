'use client';

import type {
  OwnerProfileDto,
  PaginatedResponse,
  PartyDto,
  PartyDuplicateMatchDto,
  PartyType,
} from '@jute/contracts';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { AppShell } from '@/components/AppShell';
import { StatusBadge } from '@/components/StatusBadge';
import { ApiClientError, apiFetch } from '@/lib/api-client';

export function PartiesManager() {
  const router = useRouter();
  const [profile, setProfile] = useState<OwnerProfileDto | null>(null);
  const [parties, setParties] = useState<PartyDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [filterType, setFilterType] = useState<'ALL' | PartyType>('ALL');
  const [includeInactive, setIncludeInactive] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingVersion, setEditingVersion] = useState<number | undefined>(undefined);
  const [partyType, setPartyType] = useState<PartyType>('SUPPLIER');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [gstin, setGstin] = useState('');
  const [stateName, setStateName] = useState('');
  const [billingAddress, setBillingAddress] = useState('');
  const [shippingAddress, setShippingAddress] = useState('');
  const [notes, setNotes] = useState('');

  const [duplicates, setDuplicates] = useState<PartyDuplicateMatchDto[]>([]);
  const [confirmDuplicate, setConfirmDuplicate] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'error'; text: string } | null>(
    null,
  );

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      params.set('page', '1');
      params.set('pageSize', '50');
      if (filterType !== 'ALL') params.set('partyType', filterType);
      if (search.trim()) params.set('search', search.trim());
      if (includeInactive) params.set('includeInactive', 'true');

      const [profileData, partiesData] = await Promise.all([
        apiFetch<OwnerProfileDto>('/owner-profile'),
        apiFetch<PaginatedResponse<PartyDto>>(`/parties?${params.toString()}`),
      ]);
      setProfile(profileData);
      setParties(partiesData.items);
    } catch (err) {
      if (err instanceof ApiClientError && err.statusCode === 401) {
        router.replace('/login');
        return;
      }
      setFeedback({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Unable to load parties.',
      });
    } finally {
      setLoading(false);
    }
  }, [filterType, includeInactive, router, search]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  function resetForm() {
    setEditingId(null);
    setEditingVersion(undefined);
    setPartyType('SUPPLIER');
    setName('');
    setPhone('');
    setEmail('');
    setGstin('');
    setStateName('');
    setBillingAddress('');
    setShippingAddress('');
    setNotes('');
    setDuplicates([]);
    setConfirmDuplicate(false);
  }

  function startEdit(party: PartyDto) {
    setEditingId(party.id);
    setEditingVersion(party.version);
    setPartyType(party.partyType);
    setName(party.name);
    setPhone(party.phone ?? '');
    setEmail(party.email ?? '');
    setGstin(party.gstin ?? '');
    setStateName(party.state ?? '');
    setBillingAddress(party.billingAddress ?? '');
    setShippingAddress(party.shippingAddress ?? '');
    setNotes(party.notes ?? '');
    setDuplicates([]);
    setConfirmDuplicate(false);
    setFeedback(null);
  }

  async function handleCheckDuplicates() {
    setFeedback(null);
    try {
      const params = new URLSearchParams();
      if (name.trim()) params.set('name', name.trim());
      if (phone.trim()) params.set('phone', phone.trim());
      if (gstin.trim()) params.set('gstin', gstin.trim());
      if (editingId) params.set('excludeId', editingId);

      const matches = await apiFetch<PartyDuplicateMatchDto[]>(
        `/parties/duplicates?${params.toString()}`,
      );
      setDuplicates(matches);
      if (matches.length === 0) {
        setFeedback({ tone: 'success', text: 'No likely duplicate parties found.' });
      }
    } catch (err) {
      setFeedback({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Duplicate check failed.',
      });
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFeedback(null);

    const payload = {
      partyType,
      name: name.trim(),
      phone: phone.trim() || undefined,
      email: email.trim() || undefined,
      gstin: gstin.trim() || undefined,
      state: stateName.trim() || undefined,
      billingAddress: billingAddress.trim() || undefined,
      shippingAddress: shippingAddress.trim() || undefined,
      notes: notes.trim() || undefined,
    };

    try {
      if (editingId) {
        await apiFetch<PartyDto>(`/parties/${editingId}`, {
          method: 'PATCH',
          body: JSON.stringify({ ...payload, expectedVersion: editingVersion }),
        });
        setFeedback({ tone: 'success', text: 'Party updated.' });
      } else {
        await apiFetch<PartyDto>('/parties', {
          method: 'POST',
          body: JSON.stringify({
            ...payload,
            confirmCreateDuplicate: confirmDuplicate,
          }),
        });
        setFeedback({ tone: 'success', text: 'Party created.' });
      }
      resetForm();
      await loadData();
    } catch (err) {
      if (err instanceof ApiClientError && err.code === 'POTENTIAL_DUPLICATE_PARTY') {
        await handleCheckDuplicates();
      }
      setFeedback({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Unable to save party.',
      });
    }
  }

  async function handleToggleActive(party: PartyDto) {
    setFeedback(null);
    const action = party.isActive ? 'archive' : 'restore';
    await apiFetch(`/parties/${party.id}/${action}`, { method: 'POST', body: '{}' });
    setFeedback({
      tone: 'success',
      text: party.isActive ? `${party.name} archived.` : `${party.name} restored.`,
    });
    await loadData();
  }

  if (loading && !profile) {
    return (
      <main className="mx-auto max-w-6xl px-6 py-12">
        <p className="text-sm text-stone-600">Loading parties...</p>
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

      <div className="grid gap-6 lg:grid-cols-3">
        <section className="rounded-lg border border-stone-200 bg-white p-5 shadow-sm lg:col-span-1">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-stone-900">
              {editingId ? 'Edit Party' : 'Add Supplier / Buyer'}
            </h2>
            {editingId ? (
              <button
                type="button"
                onClick={resetForm}
                className="text-xs font-medium text-stone-600 underline"
              >
                Cancel edit
              </button>
            ) : null}
          </div>

          <form onSubmit={(e) => void handleSubmit(e)} className="mt-4 space-y-3">
            <div>
              <label htmlFor="party-type" className="block text-sm font-medium text-stone-700">
                Role
              </label>
              <select
                id="party-type"
                value={partyType}
                onChange={(e) => setPartyType(e.target.value as PartyType)}
                className="mt-1 block w-full rounded-md border border-stone-300 bg-white px-3 py-2 text-sm"
              >
                <option value="SUPPLIER">Supplier (Factory / Vendor)</option>
                <option value="CUSTOMER">Customer (Shop / Buyer)</option>
                <option value="BOTH">Both Supplier &amp; Customer</option>
              </select>
            </div>

            <div>
              <label htmlFor="party-name" className="block text-sm font-medium text-stone-700">
                Party name
              </label>
              <input
                id="party-name"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="mt-1 block w-full rounded-md border border-stone-300 px-3 py-2 text-sm"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="party-phone" className="block text-sm font-medium text-stone-700">
                  Phone
                </label>
                <input
                  id="party-phone"
                  type="text"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="mt-1 block w-full rounded-md border border-stone-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label htmlFor="party-gstin" className="block text-sm font-medium text-stone-700">
                  GSTIN (optional)
                </label>
                <input
                  id="party-gstin"
                  type="text"
                  maxLength={15}
                  value={gstin}
                  onChange={(e) => setGstin(e.target.value)}
                  className="mt-1 block w-full rounded-md border border-stone-300 px-3 py-2 text-sm uppercase"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="party-email" className="block text-sm font-medium text-stone-700">
                  Email
                </label>
                <input
                  id="party-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="mt-1 block w-full rounded-md border border-stone-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label htmlFor="party-state" className="block text-sm font-medium text-stone-700">
                  State
                </label>
                <input
                  id="party-state"
                  type="text"
                  value={stateName}
                  onChange={(e) => setStateName(e.target.value)}
                  className="mt-1 block w-full rounded-md border border-stone-300 px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div>
              <label htmlFor="party-billing" className="block text-sm font-medium text-stone-700">
                Billing address
              </label>
              <textarea
                id="party-billing"
                rows={2}
                value={billingAddress}
                onChange={(e) => setBillingAddress(e.target.value)}
                className="mt-1 block w-full rounded-md border border-stone-300 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label htmlFor="party-shipping" className="block text-sm font-medium text-stone-700">
                Shipping address
              </label>
              <textarea
                id="party-shipping"
                rows={2}
                value={shippingAddress}
                onChange={(e) => setShippingAddress(e.target.value)}
                className="mt-1 block w-full rounded-md border border-stone-300 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label htmlFor="party-notes" className="block text-sm font-medium text-stone-700">
                Notes
              </label>
              <input
                id="party-notes"
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="mt-1 block w-full rounded-md border border-stone-300 px-3 py-2 text-sm"
              />
            </div>

            {duplicates.length > 0 ? (
              <div
                role="alert"
                className="space-y-2 rounded-md border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950"
              >
                <p className="font-semibold">Likely duplicate parties found:</p>
                <ul className="space-y-1">
                  {duplicates.map((match) => (
                    <li key={match.party.id} className="flex items-center justify-between gap-2">
                      <span>
                        <strong>{match.party.name}</strong> ({match.reasons.join(', ')})
                      </span>
                      <button
                        type="button"
                        onClick={() => startEdit(match.party)}
                        className="font-medium underline"
                      >
                        Reuse / Edit
                      </button>
                    </li>
                  ))}
                </ul>
                {!editingId ? (
                  <label className="flex items-center gap-2 pt-1 font-medium">
                    <input
                      type="checkbox"
                      checked={confirmDuplicate}
                      onChange={(e) => setConfirmDuplicate(e.target.checked)}
                    />
                    Confirm create as separate party anyway
                  </label>
                ) : null}
              </div>
            ) : null}

            <div className="flex flex-wrap gap-2 pt-1">
              <button
                type="button"
                onClick={() => void handleCheckDuplicates()}
                className="rounded-md border border-stone-300 bg-white px-3 py-2 text-sm font-medium text-stone-800 hover:bg-stone-100"
              >
                Check duplicates
              </button>
              <button
                type="submit"
                className="rounded-md bg-stone-900 px-4 py-2 text-sm font-medium text-white hover:bg-stone-800"
              >
                {editingId ? 'Save Party' : 'Create Party'}
              </button>
            </div>
          </form>
        </section>

        <section className="rounded-lg border border-stone-200 bg-white p-5 shadow-sm lg:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-base font-semibold text-stone-900">Party Directory</h2>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="search"
                aria-label="Search parties"
                placeholder="Search name, phone, GSTIN..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="rounded-md border border-stone-300 px-3 py-1.5 text-sm"
              />
              <select
                aria-label="Filter by party role"
                value={filterType}
                onChange={(e) => setFilterType(e.target.value as 'ALL' | PartyType)}
                className="rounded-md border border-stone-300 bg-white px-3 py-1.5 text-sm"
              >
                <option value="ALL">All Roles</option>
                <option value="SUPPLIER">Suppliers</option>
                <option value="CUSTOMER">Customers</option>
                <option value="BOTH">Both</option>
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
                  <th className="py-2 pr-4">Name</th>
                  <th className="py-2 pr-4">Role</th>
                  <th className="py-2 pr-4">Phone</th>
                  <th className="py-2 pr-4">GSTIN</th>
                  <th className="py-2 pr-4">Status</th>
                  <th className="py-2">Actions</th>
                </tr>
              </thead>
              <tbody>
                {parties.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-6 text-center text-stone-500">
                      No matching party records.
                    </td>
                  </tr>
                ) : (
                  parties.map((party) => (
                    <tr key={party.id} className="border-b border-stone-100">
                      <td className="py-2 pr-4 font-medium text-stone-900">
                        {party.name}
                        {party.state ? (
                          <span className="block text-xs font-normal text-stone-500">
                            {party.state}
                          </span>
                        ) : null}
                      </td>
                      <td className="py-2 pr-4">
                        <StatusBadge tone="neutral" label={party.partyType} />
                      </td>
                      <td className="py-2 pr-4 text-stone-700">{party.phone ?? '—'}</td>
                      <td className="py-2 pr-4 font-mono text-xs text-stone-700">
                        {party.gstin ?? '—'}
                      </td>
                      <td className="py-2 pr-4">
                        <StatusBadge
                          tone={party.isActive ? 'success' : 'warning'}
                          label={party.isActive ? 'Active' : 'Archived'}
                        />
                      </td>
                      <td className="space-x-2 py-2 text-xs">
                        <button
                          type="button"
                          onClick={() => startEdit(party)}
                          className="font-medium text-stone-800 underline"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleToggleActive(party)}
                          className="font-medium text-amber-800 underline"
                        >
                          {party.isActive ? 'Archive' : 'Restore'}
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
