'use client';

import {
  PAYMENT_DIRECTIONS,
  PAYMENT_MODES,
  type PaginatedResponse,
  type PartyDto,
  type PaymentDirection,
  type PaymentDto,
  type PaymentMode,
  type PurchaseDto,
  type SaleDto,
} from '@jute/contracts';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { AppShell } from '@/components/AppShell';
import { StatusBadge } from '@/components/StatusBadge';
import { apiFetch } from '@/lib/api-client';
import { formatInr, todayDateInput } from '@/lib/format-inr';
import { useOwnerSession } from '@/lib/useOwnerSession';

export function PaymentsManager() {
  const { profile, authError, authLoading } = useOwnerSession();
  const [payments, setPayments] = useState<PaymentDto[]>([]);
  const [parties, setParties] = useState<PartyDto[]>([]);
  const [sales, setSales] = useState<SaleDto[]>([]);
  const [purchases, setPurchases] = useState<PurchaseDto[]>([]);

  const [direction, setDirection] = useState<PaymentDirection>('INBOUND');
  const [partyId, setPartyId] = useState('');
  const [paymentDate, setPaymentDate] = useState(todayDateInput());
  const [amount, setAmount] = useState('');
  const [mode, setMode] = useState<PaymentMode>('NEFT');
  const [referenceNo, setReferenceNo] = useState('');
  const [allocMap, setAllocMap] = useState<Record<string, string>>({});

  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    try {
      const [payRes, partyRes, saleRes, purRes] = await Promise.all([
        apiFetch<PaginatedResponse<PaymentDto>>('/payments?pageSize=50'),
        apiFetch<PaginatedResponse<PartyDto>>('/parties?pageSize=100'),
        apiFetch<PaginatedResponse<SaleDto>>('/sales?status=POSTED&pageSize=100'),
        apiFetch<PaginatedResponse<PurchaseDto>>('/purchases?status=POSTED&pageSize=100'),
      ]);
      setPayments(payRes.items);
      setParties(partyRes.items.filter((p) => p.isActive));
      setSales(saleRes.items.filter((s) => Number(s.outstandingAmount) > 0));
      setPurchases(purRes.items.filter((p) => Number(p.outstandingAmount) > 0));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load payments');
    }
  }, []);

  useEffect(() => {
    if (profile) void loadAll();
  }, [profile, loadAll]);

  const openPartyInvoices = useMemo(() => {
    if (!partyId) return [];
    if (direction === 'INBOUND') {
      return sales
        .filter((s) => s.customerId === partyId)
        .map((s) => ({
          id: s.id,
          label: s.invoiceNumber ?? s.externalReference ?? s.invoiceDate,
          outstanding: s.outstandingAmount,
        }));
    }
    return purchases
      .filter((p) => p.supplierId === partyId)
      .map((p) => ({
        id: p.id,
        label: p.supplierInvoiceNo,
        outstanding: p.outstandingAmount,
      }));
  }, [direction, partyId, sales, purchases]);

  async function createPayment(e: React.FormEvent) {
    e.preventDefault();
    setNotice(null);
    setError(null);
    try {
      const allocations = Object.entries(allocMap)
        .filter(([, val]) => Number(val) > 0)
        .map(([docId, val]) =>
          direction === 'INBOUND'
            ? { saleId: docId, amount: val }
            : { purchaseId: docId, amount: val },
        );

      const created = await apiFetch<PaymentDto>('/payments', {
        method: 'POST',
        headers: { 'Idempotency-Key': `web-pay-${Date.now()}` },
        body: JSON.stringify({
          direction,
          partyId,
          paymentDate,
          amount,
          mode,
          referenceNo: referenceNo || undefined,
          allocations: allocations.length > 0 ? allocations : undefined,
        }),
      });
      setAmount('');
      setReferenceNo('');
      setAllocMap({});
      setNotice(
        created.verificationStatus === 'PENDING_CLEARING'
          ? 'Cheque recorded as PENDING_CLEARING. Clear it manually once bank settlement arrives.'
          : 'Payment recorded & allocations updated.',
      );
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to record payment');
    }
  }

  async function runAction(id: string, action: 'clear' | 'bounce' | 'reverse' | 'refund') {
    setNotice(null);
    setError(null);
    try {
      let body: Record<string, string> = {};
      if (action === 'bounce' || action === 'reverse') {
        const reason = window.prompt(`Reason to ${action} payment?`);
        if (!reason || reason.trim().length < 3) return;
        body = { reason };
      } else if (action === 'refund') {
        const refundAmt = window.prompt('Refund amount from unallocated balance (INR)?');
        const reason = window.prompt('Refund reason?');
        if (!refundAmt || !reason) return;
        body = { amount: refundAmt, reason };
      }
      await apiFetch<PaymentDto>(`/payments/${id}/${action}`, {
        method: 'POST',
        body: JSON.stringify(body),
      });
      setNotice(`Payment ${action} completed.`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : `Failed to ${action} payment`);
    }
  }

  if (authLoading) return <div className="p-8 text-sm text-stone-600">Loading payments...</div>;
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
        <h2 className="text-lg font-semibold text-stone-900">Record Payment / Customer Receipt</h2>
        <form onSubmit={(e) => void createPayment(e)} className="mt-4 space-y-4">
          <div className="grid gap-3 md:grid-cols-5">
            <label className="text-xs font-medium text-stone-700">
              Direction
              <select
                value={direction}
                onChange={(e) => {
                  setDirection(e.target.value as PaymentDirection);
                  setAllocMap({});
                }}
                className="mt-1 w-full rounded border border-stone-300 px-2.5 py-2 text-sm"
              >
                {PAYMENT_DIRECTIONS.map((d) => (
                  <option key={d} value={d}>
                    {d === 'INBOUND' ? 'INBOUND (Receipt)' : 'OUTBOUND (Payout)'}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-xs font-medium text-stone-700">
              Party
              <select
                required
                value={partyId}
                onChange={(e) => {
                  setPartyId(e.target.value);
                  setAllocMap({});
                }}
                className="mt-1 w-full rounded border border-stone-300 px-2.5 py-2 text-sm"
              >
                <option value="">Select party...</option>
                {parties.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.partyType})
                  </option>
                ))}
              </select>
            </label>
            <label className="text-xs font-medium text-stone-700">
              Payment Date
              <input
                type="date"
                required
                value={paymentDate}
                onChange={(e) => setPaymentDate(e.target.value)}
                className="mt-1 w-full rounded border border-stone-300 px-2.5 py-2 text-sm"
              />
            </label>
            <label className="text-xs font-medium text-stone-700">
              Amount (₹)
              <input
                type="text"
                required
                placeholder="1500.00"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="mt-1 w-full rounded border border-stone-300 px-2.5 py-2 text-sm"
              />
            </label>
            <label className="text-xs font-medium text-stone-700">
              Mode
              <select
                value={mode}
                onChange={(e) => setMode(e.target.value as PaymentMode)}
                className="mt-1 w-full rounded border border-stone-300 px-2.5 py-2 text-sm"
              >
                {PAYMENT_MODES.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-xs font-medium text-stone-700 md:col-span-2">
              Reference / Cheque / UTR No
              <input
                type="text"
                value={referenceNo}
                onChange={(e) => setReferenceNo(e.target.value)}
                className="mt-1 w-full rounded border border-stone-300 px-2.5 py-2 text-sm"
              />
            </label>
          </div>

          {openPartyInvoices.length > 0 ? (
            <div className="rounded-md border border-stone-200 bg-stone-50 p-3">
              <p className="mb-2 text-xs font-medium text-stone-800">
                Optional Multi-Invoice Allocation (unallocated excess stays as explicit
                advance/credit)
              </p>
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {openPartyInvoices.map((inv) => (
                  <label
                    key={inv.id}
                    className="rounded border border-stone-200 bg-white p-2 text-xs"
                  >
                    <span className="font-medium text-stone-900">{inv.label}</span> (Due:{' '}
                    {formatInr(inv.outstanding)})
                    <input
                      type="text"
                      placeholder="0.00"
                      value={allocMap[inv.id] ?? ''}
                      onChange={(e) =>
                        setAllocMap((prev) => ({ ...prev, [inv.id]: e.target.value }))
                      }
                      className="mt-1 w-full rounded border border-stone-300 px-2 py-1 text-xs"
                    />
                  </label>
                ))}
              </div>
            </div>
          ) : null}

          <button
            type="submit"
            className="rounded-md bg-stone-900 px-4 py-2 text-sm font-medium text-white hover:bg-stone-800"
          >
            Record Payment
          </button>
        </form>
      </section>

      <section className="rounded-lg border border-stone-200 bg-white p-6">
        <h3 className="mb-3 text-base font-semibold text-stone-900">Payment & Cheque Ledger</h3>
        {payments.length === 0 ? (
          <p className="text-xs text-stone-500">No payments recorded yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-stone-200 text-stone-600">
                  <th className="py-2">Date</th>
                  <th className="py-2">Dir</th>
                  <th className="py-2">Party</th>
                  <th className="py-2">Mode / Ref</th>
                  <th className="py-2">Status</th>
                  <th className="py-2 text-right">Amount</th>
                  <th className="py-2 text-right">Unallocated</th>
                  <th className="py-2 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {payments.map((p) => (
                  <tr key={p.id} className="border-b border-stone-100">
                    <td className="py-2">{p.paymentDate}</td>
                    <td className="py-2">{p.direction}</td>
                    <td className="py-2 font-medium">{p.partyName}</td>
                    <td className="py-2">
                      {p.mode} {p.referenceNo ? `• ${p.referenceNo}` : ''}
                    </td>
                    <td className="py-2">
                      <StatusBadge
                        tone={
                          p.verificationStatus === 'VERIFIED'
                            ? 'success'
                            : p.verificationStatus === 'PENDING_CLEARING'
                              ? 'warning'
                              : 'danger'
                        }
                        label={p.verificationStatus}
                      />
                    </td>
                    <td className="py-2 text-right font-medium">{formatInr(p.amount)}</td>
                    <td className="py-2 text-right">{formatInr(p.unallocatedBalance)}</td>
                    <td className="py-2 text-right space-x-2">
                      {p.verificationStatus === 'PENDING_CLEARING' ? (
                        <>
                          <button
                            type="button"
                            onClick={() => void runAction(p.id, 'clear')}
                            className="font-medium text-emerald-800 underline"
                          >
                            Clear Cheque
                          </button>
                          <button
                            type="button"
                            onClick={() => void runAction(p.id, 'bounce')}
                            className="font-medium text-red-700 underline"
                          >
                            Bounce
                          </button>
                        </>
                      ) : null}
                      {p.verificationStatus === 'VERIFIED' ? (
                        <>
                          {Number(p.unallocatedBalance) > 0 ? (
                            <button
                              type="button"
                              onClick={() => void runAction(p.id, 'refund')}
                              className="font-medium text-stone-800 underline"
                            >
                              Refund
                            </button>
                          ) : null}
                          <button
                            type="button"
                            onClick={() => void runAction(p.id, 'reverse')}
                            className="font-medium text-red-700 underline"
                          >
                            Reverse
                          </button>
                        </>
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
