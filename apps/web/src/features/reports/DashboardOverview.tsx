'use client';

import type { DashboardReportDto } from '@jute/contracts';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { AppShell } from '@/components/AppShell';
import { StatusBadge } from '@/components/StatusBadge';
import { apiDownload, apiFetch } from '@/lib/api-client';
import { formatInr, todayDateInput } from '@/lib/format-inr';
import { useOwnerSession } from '@/lib/useOwnerSession';

interface TrendPoint {
  period: string;
  salesTotal: string;
  purchasesTotal: string;
  expensesTotal: string;
  inboundVerified: string;
  outboundVerified: string;
}

interface OutstandingDoc {
  id: string;
  documentNo: string;
  partyName: string;
  invoiceDate: string;
  dueDate: string | null;
  totalAmount: string;
  outstandingAmount: string;
  isOverdue: boolean;
}

export function DashboardOverview() {
  const { profile, authError, authLoading } = useOwnerSession();
  const today = todayDateInput();
  const [fromDate, setFromDate] = useState(`${today.slice(0, 7)}-01`);
  const [toDate, setToDate] = useState(today);
  const [dashboard, setDashboard] = useState<DashboardReportDto | null>(null);
  const [trends, setTrends] = useState<TrendPoint[]>([]);
  const [receivables, setReceivables] = useState<OutstandingDoc[]>([]);
  const [payables, setPayables] = useState<OutstandingDoc[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const loadReports = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = `fromDate=${encodeURIComponent(fromDate)}&toDate=${encodeURIComponent(toDate)}`;
      const [dashRes, trendRes, recRes, payRes] = await Promise.all([
        apiFetch<DashboardReportDto>(`/reports/dashboard?${qs}`),
        apiFetch<TrendPoint[]>(`/reports/trends?${qs}`),
        apiFetch<OutstandingDoc[]>('/reports/receivables'),
        apiFetch<OutstandingDoc[]>('/reports/payables'),
      ]);
      setDashboard(dashRes);
      setTrends(trendRes);
      setReceivables(recRes);
      setPayables(payRes);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load financial reports');
    } finally {
      setLoading(false);
    }
  }, [fromDate, toDate]);

  useEffect(() => {
    if (profile) {
      void loadReports();
    }
  }, [profile, loadReports]);

  if (authLoading) {
    return <div className="p-8 text-sm text-stone-600">Loading dashboard...</div>;
  }
  if (!profile) {
    return (
      <div className="p-8 text-sm text-red-700" role="alert">
        {authError ?? 'Authentication required.'}
      </div>
    );
  }

  return (
    <AppShell profile={profile}>
      <section className="rounded-lg border border-stone-200 bg-white p-5">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold text-stone-900">Owner Financial Dashboard</h2>
            <p className="text-xs text-stone-600">
              All values calculated server-side in INR from posted documents & verified settlements.
            </p>
          </div>
          <div className="flex flex-wrap items-end gap-2">
            <label className="text-xs font-medium text-stone-700">
              From
              <input
                type="date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                className="ml-1.5 rounded border border-stone-300 px-2 py-1 text-xs"
              />
            </label>
            <label className="text-xs font-medium text-stone-700">
              To
              <input
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                className="ml-1.5 rounded border border-stone-300 px-2 py-1 text-xs"
              />
            </label>
            <button
              type="button"
              onClick={() => void loadReports()}
              className="rounded-md bg-stone-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-stone-800"
            >
              Refresh
            </button>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          {(['sales', 'purchases', 'expenses', 'payments', 'receivables', 'payables'] as const).map(
            (type) => (
              <button
                key={type}
                type="button"
                onClick={() =>
                  void apiDownload(
                    `/reports/export?type=${type}&fromDate=${encodeURIComponent(fromDate)}&toDate=${encodeURIComponent(toDate)}`,
                    `${type}.csv`,
                  )
                }
                className="rounded border border-stone-300 bg-stone-50 px-2.5 py-1 text-xs font-medium text-stone-800 hover:bg-stone-100"
              >
                Export {type.toUpperCase()} CSV
              </button>
            ),
          )}
        </div>
      </section>

      {error ? (
        <div
          role="alert"
          className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-900"
        >
          {error}
        </div>
      ) : null}

      {loading || !dashboard ? (
        <div className="rounded-lg border border-stone-200 bg-white p-6 text-sm text-stone-600">
          Computing financial summary...
        </div>
      ) : (
        <>
          <div className="rounded-lg border border-amber-300 bg-amber-50 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-semibold text-amber-950">
                Net Profit: Unavailable (By Design)
              </p>
              <StatusBadge tone="warning" label={dashboard.netProfit.status} />
            </div>
            <p className="mt-1 text-xs text-amber-900">{dashboard.netProfit.reason}</p>
          </div>

          <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-lg border border-stone-200 bg-white p-4">
              <p className="text-xs font-medium text-stone-500">
                Posted Sales ({dashboard.sales.invoiceCount})
              </p>
              <p className="mt-1 text-xl font-semibold text-stone-900">
                {formatInr(dashboard.sales.postedTotal)}
              </p>
              <p className="mt-2 text-xs text-stone-600">
                Settled: {formatInr(dashboard.sales.settledCollected)}
              </p>
              <p className="text-xs font-medium text-amber-800">
                Receivables: {formatInr(dashboard.sales.outstandingReceivables)}
              </p>
            </div>

            <div className="rounded-lg border border-stone-200 bg-white p-4">
              <p className="text-xs font-medium text-stone-500">
                Posted Purchases ({dashboard.purchases.invoiceCount})
              </p>
              <p className="mt-1 text-xl font-semibold text-stone-900">
                {formatInr(dashboard.purchases.postedTotal)}
              </p>
              <p className="mt-2 text-xs text-stone-600">
                Paid: {formatInr(dashboard.purchases.settledPaid)}
              </p>
              <p className="text-xs font-medium text-red-800">
                Payables: {formatInr(dashboard.purchases.outstandingPayables)}
              </p>
            </div>

            <div className="rounded-lg border border-stone-200 bg-white p-4">
              <p className="text-xs font-medium text-stone-500">Verified Cash / Bank Movement</p>
              <p className="mt-1 text-sm font-semibold text-emerald-900">
                In: {formatInr(dashboard.cashAndBankMovement.inboundVerifiedTotal)}
              </p>
              <p className="text-sm font-semibold text-stone-900">
                Out: {formatInr(dashboard.cashAndBankMovement.outboundVerifiedTotal)}
              </p>
              <p className="mt-2 text-xs text-stone-600">
                Pending Cheques: {formatInr(dashboard.cashAndBankMovement.pendingChequeTotal)}
              </p>
              <p className="text-xs text-stone-600">
                Unalloc Credits:{' '}
                {formatInr(dashboard.cashAndBankMovement.unallocatedCustomerCredits)}
              </p>
            </div>

            <div className="rounded-lg border border-stone-200 bg-white p-4">
              <p className="text-xs font-medium text-stone-500">Posted Expenses</p>
              <p className="mt-1 text-xl font-semibold text-stone-900">
                {formatInr(dashboard.expenses.postedTotal)}
              </p>
              <p className="mt-2 text-xs text-stone-600">
                Paid: {formatInr(dashboard.expenses.paidTotal)} • Due:{' '}
                {formatInr(dashboard.expenses.outstandingTotal)}
              </p>
              <p className="mt-1 text-xs text-stone-600">
                Bank Recon Pending:{' '}
                {dashboard.bankReconciliation.importedCount +
                  dashboard.bankReconciliation.suggestedCount +
                  dashboard.bankReconciliation.needsReviewCount}
              </p>
            </div>
          </section>

          <section className="grid gap-6 lg:grid-cols-2">
            <div className="rounded-lg border border-stone-200 bg-white p-4">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="text-sm font-semibold text-stone-900">
                  Open Receivables ({receivables.length})
                </h3>
                <Link href="/sales" className="text-xs font-medium text-stone-700 underline">
                  View Sales
                </Link>
              </div>
              {receivables.length === 0 ? (
                <p className="text-xs text-stone-500">No outstanding receivables.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-stone-200 text-stone-600">
                        <th className="py-1.5">Invoice</th>
                        <th className="py-1.5">Customer</th>
                        <th className="py-1.5">Due</th>
                        <th className="py-1.5 text-right">Balance</th>
                      </tr>
                    </thead>
                    <tbody>
                      {receivables.slice(0, 8).map((doc) => (
                        <tr key={doc.id} className="border-b border-stone-100">
                          <td className="py-1.5 font-medium">{doc.documentNo}</td>
                          <td className="py-1.5">{doc.partyName}</td>
                          <td className="py-1.5">
                            {doc.dueDate ?? '-'}{' '}
                            {doc.isOverdue ? <StatusBadge tone="danger" label="Overdue" /> : null}
                          </td>
                          <td className="py-1.5 text-right font-medium">
                            {formatInr(doc.outstandingAmount)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div className="rounded-lg border border-stone-200 bg-white p-4">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="text-sm font-semibold text-stone-900">
                  Open Payables ({payables.length})
                </h3>
                <Link href="/purchases" className="text-xs font-medium text-stone-700 underline">
                  View Purchases
                </Link>
              </div>
              {payables.length === 0 ? (
                <p className="text-xs text-stone-500">No outstanding payables.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-stone-200 text-stone-600">
                        <th className="py-1.5">Supplier Inv</th>
                        <th className="py-1.5">Supplier</th>
                        <th className="py-1.5">Due</th>
                        <th className="py-1.5 text-right">Balance</th>
                      </tr>
                    </thead>
                    <tbody>
                      {payables.slice(0, 8).map((doc) => (
                        <tr key={doc.id} className="border-b border-stone-100">
                          <td className="py-1.5 font-medium">{doc.documentNo}</td>
                          <td className="py-1.5">{doc.partyName}</td>
                          <td className="py-1.5">
                            {doc.dueDate ?? '-'}{' '}
                            {doc.isOverdue ? <StatusBadge tone="danger" label="Overdue" /> : null}
                          </td>
                          <td className="py-1.5 text-right font-medium">
                            {formatInr(doc.outstandingAmount)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </section>

          {trends.length > 0 ? (
            <section className="rounded-lg border border-stone-200 bg-white p-4">
              <h3 className="mb-3 text-sm font-semibold text-stone-900">Period Breakdown</h3>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-stone-200 text-stone-600">
                      <th className="py-1.5">Period</th>
                      <th className="py-1.5 text-right">Sales</th>
                      <th className="py-1.5 text-right">Purchases</th>
                      <th className="py-1.5 text-right">Expenses</th>
                      <th className="py-1.5 text-right">Cash In</th>
                      <th className="py-1.5 text-right">Cash Out</th>
                    </tr>
                  </thead>
                  <tbody>
                    {trends.map((t) => (
                      <tr key={t.period} className="border-b border-stone-100">
                        <td className="py-1.5 font-medium">{t.period}</td>
                        <td className="py-1.5 text-right">{formatInr(t.salesTotal)}</td>
                        <td className="py-1.5 text-right">{formatInr(t.purchasesTotal)}</td>
                        <td className="py-1.5 text-right">{formatInr(t.expensesTotal)}</td>
                        <td className="py-1.5 text-right">{formatInr(t.inboundVerified)}</td>
                        <td className="py-1.5 text-right">{formatInr(t.outboundVerified)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          ) : null}
        </>
      )}
    </AppShell>
  );
}
