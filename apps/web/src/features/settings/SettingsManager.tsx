'use client';

import type { BusinessSettingsDto, TaxRateDto } from '@jute/contracts';
import { useCallback, useEffect, useState } from 'react';
import { AppShell } from '@/components/AppShell';
import { StatusBadge } from '@/components/StatusBadge';
import { apiFetch } from '@/lib/api-client';
import { useOwnerSession } from '@/lib/useOwnerSession';

export function SettingsManager() {
  const { profile, authError, authLoading } = useOwnerSession();
  const [settings, setSettings] = useState<BusinessSettingsDto | null>(null);
  const [taxRates, setTaxRates] = useState<TaxRateDto[]>([]);
  const [legalName, setLegalName] = useState('');
  const [gstin, setGstin] = useState('');
  const [registeredState, setRegisteredState] = useState('');
  const [address, setAddress] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [invoicePrefix, setInvoicePrefix] = useState('INV');
  const [financialYearStartMonth, setFinancialYearStartMonth] = useState('4');
  const [invoiceTerms, setInvoiceTerms] = useState('');
  const [bankDetailsText, setBankDetailsText] = useState('');
  const [gstConfigApproved, setGstConfigApproved] = useState(false);

  const [taxName, setTaxName] = useState('');
  const [taxPercent, setTaxPercent] = useState('5.00');
  const [taxHsn, setTaxHsn] = useState('');
  const [taxApproved, setTaxApproved] = useState(false);

  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    try {
      const [s, rates] = await Promise.all([
        apiFetch<BusinessSettingsDto>('/settings/business'),
        apiFetch<TaxRateDto[]>('/settings/tax-rates?includeInactive=true'),
      ]);
      setSettings(s);
      setLegalName(s.legalName ?? '');
      setGstin(s.gstin ?? '');
      setRegisteredState(s.registeredState ?? '');
      setAddress(s.address ?? '');
      setPhone(s.phone ?? '');
      setEmail(s.email ?? '');
      setInvoicePrefix(s.invoicePrefix);
      setFinancialYearStartMonth(String(s.financialYearStartMonth));
      setInvoiceTerms(s.invoiceTerms ?? '');
      setBankDetailsText(s.bankDetailsText ?? '');
      setGstConfigApproved(s.gstConfigApproved);
      setTaxRates(rates);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load settings');
    }
  }, []);

  useEffect(() => {
    if (profile) void loadAll();
  }, [profile, loadAll]);

  async function saveBusinessSettings(e: React.FormEvent) {
    e.preventDefault();
    if (!settings) return;
    setNotice(null);
    setError(null);
    try {
      await apiFetch<BusinessSettingsDto>('/settings/business', {
        method: 'PATCH',
        body: JSON.stringify({
          legalName: legalName || null,
          gstin: gstin || null,
          registeredState: registeredState || null,
          address: address || null,
          phone: phone || null,
          email: email || null,
          invoicePrefix,
          financialYearStartMonth: Number(financialYearStartMonth),
          invoiceTerms: invoiceTerms || null,
          bankDetailsText: bankDetailsText || null,
          gstConfigApproved,
        }),
      });
      setNotice('Business settings and invoice numbering preferences saved.');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update settings');
    }
  }

  async function createTaxRate(e: React.FormEvent) {
    e.preventDefault();
    setNotice(null);
    setError(null);
    try {
      await apiFetch<TaxRateDto>('/settings/tax-rates', {
        method: 'POST',
        body: JSON.stringify({
          name: taxName,
          ratePercent: taxPercent,
          hsnSacCode: taxHsn || undefined,
          isApprovedByAccountant: taxApproved,
        }),
      });
      setTaxName('');
      setTaxPercent('5.00');
      setTaxHsn('');
      setTaxApproved(false);
      setNotice('Tax slab added to configurable GST master.');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create tax rate');
    }
  }

  async function toggleTaxApproval(rate: TaxRateDto) {
    setError(null);
    try {
      await apiFetch<TaxRateDto>(`/settings/tax-rates/${rate.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isApprovedByAccountant: !rate.isApprovedByAccountant }),
      });
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update tax slab');
    }
  }

  if (authLoading) return <div className="p-8 text-sm text-stone-600">Loading settings...</div>;
  if (!profile) {
    return (
      <div className="p-8 text-sm text-red-700" role="alert">
        {authError ?? 'Authentication required.'}
      </div>
    );
  }

  return (
    <AppShell profile={profile}>
      {!gstConfigApproved ? (
        <div className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-xs text-amber-950">
          <strong>Accountant Approval Pending:</strong> GST configuration & generated invoice
          template fields have not yet been signed off by the client accountant. Invoices are
          functional, not claimed as legally GST-certified until approved below.
        </div>
      ) : null}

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
        <h2 className="text-lg font-semibold text-stone-900">Business, GST & Invoice Settings</h2>
        <form
          onSubmit={(e) => void saveBusinessSettings(e)}
          className="mt-4 grid gap-4 md:grid-cols-2"
        >
          <label className="text-xs font-medium text-stone-700">
            Legal Business Name
            <input
              type="text"
              required
              value={legalName}
              onChange={(e) => setLegalName(e.target.value)}
              className="mt-1 w-full rounded border border-stone-300 px-3 py-2 text-sm"
            />
          </label>
          <label className="text-xs font-medium text-stone-700">
            Business GSTIN
            <input
              type="text"
              value={gstin}
              onChange={(e) => setGstin(e.target.value.toUpperCase())}
              className="mt-1 w-full rounded border border-stone-300 px-3 py-2 text-sm"
            />
          </label>
          <label className="text-xs font-medium text-stone-700">
            Registered State
            <input
              type="text"
              value={registeredState}
              onChange={(e) => setRegisteredState(e.target.value)}
              className="mt-1 w-full rounded border border-stone-300 px-3 py-2 text-sm"
            />
          </label>
          <label className="text-xs font-medium text-stone-700">
            Invoice Prefix
            <input
              type="text"
              required
              value={invoicePrefix}
              onChange={(e) => setInvoicePrefix(e.target.value)}
              className="mt-1 w-full rounded border border-stone-300 px-3 py-2 text-sm"
            />
          </label>
          <label className="text-xs font-medium text-stone-700">
            FY Start Month (1-12, 4 = April)
            <input
              type="number"
              min={1}
              max={12}
              value={financialYearStartMonth}
              onChange={(e) => setFinancialYearStartMonth(e.target.value)}
              className="mt-1 w-full rounded border border-stone-300 px-3 py-2 text-sm"
            />
          </label>
          <label className="text-xs font-medium text-stone-700">
            Phone
            <input
              type="text"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="mt-1 w-full rounded border border-stone-300 px-3 py-2 text-sm"
            />
          </label>
          <label className="text-xs font-medium text-stone-700 md:col-span-2">
            Registered Business Address
            <input
              type="text"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              className="mt-1 w-full rounded border border-stone-300 px-3 py-2 text-sm"
            />
          </label>
          <label className="text-xs font-medium text-stone-700">
            Bank Details (shown on PDF invoice)
            <input
              type="text"
              value={bankDetailsText}
              onChange={(e) => setBankDetailsText(e.target.value)}
              className="mt-1 w-full rounded border border-stone-300 px-3 py-2 text-sm"
            />
          </label>
          <label className="text-xs font-medium text-stone-700">
            Default Invoice Terms
            <input
              type="text"
              value={invoiceTerms}
              onChange={(e) => setInvoiceTerms(e.target.value)}
              className="mt-1 w-full rounded border border-stone-300 px-3 py-2 text-sm"
            />
          </label>
          <label className="flex items-center gap-2 text-xs font-medium text-stone-800 md:col-span-2">
            <input
              type="checkbox"
              checked={gstConfigApproved}
              onChange={(e) => setGstConfigApproved(e.target.checked)}
            />
            Accountant has validated GSTIN, place-of-supply rules, and invoice template fields
          </label>
          <div className="md:col-span-2">
            <button
              type="submit"
              className="rounded-md bg-stone-900 px-4 py-2 text-sm font-medium text-white hover:bg-stone-800"
            >
              Save Business Settings
            </button>
          </div>
        </form>
      </section>

      <section className="rounded-lg border border-stone-200 bg-white p-6">
        <h3 className="text-base font-semibold text-stone-900">Configurable GST Tax Rate Master</h3>
        <form onSubmit={(e) => void createTaxRate(e)} className="mt-3 grid gap-3 sm:grid-cols-4">
          <input
            type="text"
            required
            placeholder="Slab Name (e.g. GST 5%)"
            value={taxName}
            onChange={(e) => setTaxName(e.target.value)}
            className="rounded border border-stone-300 px-3 py-2 text-sm"
          />
          <input
            type="text"
            required
            placeholder="Rate % (e.g. 5.00)"
            value={taxPercent}
            onChange={(e) => setTaxPercent(e.target.value)}
            className="rounded border border-stone-300 px-3 py-2 text-sm"
          />
          <input
            type="text"
            placeholder="Default HSN/SAC"
            value={taxHsn}
            onChange={(e) => setTaxHsn(e.target.value)}
            className="rounded border border-stone-300 px-3 py-2 text-sm"
          />
          <button
            type="submit"
            className="rounded-md bg-stone-900 px-3 py-2 text-sm font-medium text-white hover:bg-stone-800"
          >
            Add Tax Rate
          </button>
          <label className="flex items-center gap-2 text-xs text-stone-700 sm:col-span-4">
            <input
              type="checkbox"
              checked={taxApproved}
              onChange={(e) => setTaxApproved(e.target.checked)}
            />
            Verified / approved by accountant
          </label>
        </form>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-stone-200 text-stone-600">
                <th className="py-2">Name</th>
                <th className="py-2">Rate %</th>
                <th className="py-2">Default HSN/SAC</th>
                <th className="py-2">Accountant Approval</th>
                <th className="py-2 text-right">Action</th>
              </tr>
            </thead>
            <tbody>
              {taxRates.map((rate) => (
                <tr key={rate.id} className="border-b border-stone-100">
                  <td className="py-2 font-medium">{rate.name}</td>
                  <td className="py-2">{rate.ratePercent}%</td>
                  <td className="py-2">{rate.hsnSacCode ?? '-'}</td>
                  <td className="py-2">
                    <StatusBadge
                      tone={rate.isApprovedByAccountant ? 'success' : 'warning'}
                      label={rate.isApprovedByAccountant ? 'Approved' : 'Needs Review'}
                    />
                  </td>
                  <td className="py-2 text-right">
                    <button
                      type="button"
                      onClick={() => void toggleTaxApproval(rate)}
                      className="text-xs font-medium text-stone-800 underline"
                    >
                      {rate.isApprovedByAccountant ? 'Mark Unapproved' : 'Mark Approved'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </AppShell>
  );
}
