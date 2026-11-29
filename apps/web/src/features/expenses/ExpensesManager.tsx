'use client';

import {
  PAYMENT_MODES,
  type ExpenseCategoryDto,
  type ExpenseDto,
  type PaginatedResponse,
  type PaymentMode,
} from '@jute/contracts';
import { useCallback, useEffect, useState } from 'react';
import { AppShell } from '@/components/AppShell';
import { StatusBadge } from '@/components/StatusBadge';
import { apiDownload, apiFetch } from '@/lib/api-client';
import {
  formatInr,
  getDocumentBadgeTone,
  getPaymentBadgeTone,
  todayDateInput,
} from '@/lib/format-inr';
import { useOwnerSession } from '@/lib/useOwnerSession';

export function ExpensesManager() {
  const { profile, authError, authLoading } = useOwnerSession();
  const [categories, setCategories] = useState<ExpenseCategoryDto[]>([]);
  const [expenses, setExpenses] = useState<ExpenseDto[]>([]);

  const [catName, setCatName] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [payeeName, setPayeeName] = useState('');
  const [expenseDate, setExpenseDate] = useState(todayDateInput());
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [paymentMode, setPaymentMode] = useState<PaymentMode>('CASH');
  const [referenceNo, setReferenceNo] = useState('');

  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    try {
      const [cats, exps] = await Promise.all([
        apiFetch<ExpenseCategoryDto[]>('/expenses/categories'),
        apiFetch<PaginatedResponse<ExpenseDto>>('/expenses?limit=50'),
      ]);
      setCategories(cats);
      const firstCat = cats[0];
      if (firstCat && !categoryId) {
        setCategoryId(firstCat.id);
      }
      setExpenses(exps.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load expenses');
    }
  }, [categoryId]);

  useEffect(() => {
    if (profile) void loadAll();
  }, [profile, loadAll]);

  async function addCategory(e: React.FormEvent) {
    e.preventDefault();
    setNotice(null);
    setError(null);
    try {
      const created = await apiFetch<ExpenseCategoryDto>('/expenses/categories', {
        method: 'POST',
        body: JSON.stringify({ name: catName }),
      });
      setCatName('');
      setCategoryId(created.id);
      setNotice(`Category "${created.name}" created.`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create category');
    }
  }

  async function createExpense(e: React.FormEvent) {
    e.preventDefault();
    setNotice(null);
    setError(null);
    try {
      await apiFetch<ExpenseDto>('/expenses', {
        method: 'POST',
        body: JSON.stringify({
          categoryId,
          payeeName,
          expenseDate,
          description,
          amount,
          paymentMode,
          referenceNo: referenceNo || undefined,
        }),
      });
      setPayeeName('');
      setDescription('');
      setAmount('');
      setReferenceNo('');
      setNotice('Expense draft recorded.');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create expense');
    }
  }

  async function postExpense(id: string) {
    setError(null);
    try {
      await apiFetch<ExpenseDto>(`/expenses/${id}/post`, {
        method: 'POST',
        body: JSON.stringify({}),
      });
      setNotice('Expense posted.');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to post expense');
    }
  }

  async function recordExpensePayment(exp: ExpenseDto) {
    const payAmt = window.prompt(
      `Amount paid for "${exp.description}" (Max: ${exp.outstandingAmount})`,
      exp.outstandingAmount,
    );
    if (!payAmt) return;
    setError(null);
    try {
      await apiFetch<ExpenseDto>(`/expenses/${exp.id}/payments`, {
        method: 'POST',
        body: JSON.stringify({
          paymentDate: todayDateInput(),
          amount: payAmt,
          mode: exp.paymentMode,
        }),
      });
      setNotice('Expense payment recorded.');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to record expense payment');
    }
  }

  async function uploadReceipt(expenseId: string, file: File) {
    setError(null);
    try {
      const formData = new FormData();
      formData.append('file', file);
      await apiFetch<ExpenseDto>(`/expenses/${expenseId}/attachment`, {
        method: 'POST',
        body: formData,
      });
      setNotice(`Receipt "${file.name}" attached privately.`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Receipt upload failed');
    }
  }

  if (authLoading) return <div className="p-8 text-sm text-stone-600">Loading expenses...</div>;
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

      <section className="grid gap-6 lg:grid-cols-3">
        <div className="rounded-lg border border-stone-200 bg-white p-6">
          <h2 className="text-base font-semibold text-stone-900">Expense Categories</h2>
          <form onSubmit={(e) => void addCategory(e)} className="mt-3 flex gap-2">
            <input
              type="text"
              required
              placeholder="e.g. Electricity, Freight"
              value={catName}
              onChange={(e) => setCatName(e.target.value)}
              className="flex-1 rounded border border-stone-300 px-2.5 py-1.5 text-sm"
            />
            <button
              type="submit"
              className="rounded-md bg-stone-900 px-3 py-1.5 text-xs font-medium text-white"
            >
              Add
            </button>
          </form>
          <ul className="mt-3 space-y-1 text-xs text-stone-700">
            {categories.map((c) => (
              <li key={c.id} className="rounded bg-stone-50 px-2 py-1">
                {c.name}
              </li>
            ))}
          </ul>
        </div>

        <div className="rounded-lg border border-stone-200 bg-white p-6 lg:col-span-2">
          <h2 className="text-base font-semibold text-stone-900">Record Operating Expense</h2>
          <form onSubmit={(e) => void createExpense(e)} className="mt-3 grid gap-3 sm:grid-cols-2">
            <label className="text-xs font-medium text-stone-700">
              Category
              <select
                required
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                className="mt-1 w-full rounded border border-stone-300 px-2.5 py-2 text-sm"
              >
                <option value="">Select category...</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-xs font-medium text-stone-700">
              Payee Name
              <input
                type="text"
                required
                value={payeeName}
                onChange={(e) => setPayeeName(e.target.value)}
                className="mt-1 w-full rounded border border-stone-300 px-2.5 py-2 text-sm"
              />
            </label>
            <label className="text-xs font-medium text-stone-700">
              Expense Date
              <input
                type="date"
                required
                value={expenseDate}
                onChange={(e) => setExpenseDate(e.target.value)}
                className="mt-1 w-full rounded border border-stone-300 px-2.5 py-2 text-sm"
              />
            </label>
            <label className="text-xs font-medium text-stone-700">
              Amount (₹)
              <input
                type="text"
                required
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="mt-1 w-full rounded border border-stone-300 px-2.5 py-2 text-sm"
              />
            </label>
            <label className="text-xs font-medium text-stone-700">
              Mode
              <select
                value={paymentMode}
                onChange={(e) => setPaymentMode(e.target.value as PaymentMode)}
                className="mt-1 w-full rounded border border-stone-300 px-2.5 py-2 text-sm"
              >
                {PAYMENT_MODES.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-xs font-medium text-stone-700">
              Reference No (optional)
              <input
                type="text"
                value={referenceNo}
                onChange={(e) => setReferenceNo(e.target.value)}
                className="mt-1 w-full rounded border border-stone-300 px-2.5 py-2 text-sm"
              />
            </label>
            <label className="text-xs font-medium text-stone-700 sm:col-span-2">
              Description
              <input
                type="text"
                required
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="mt-1 w-full rounded border border-stone-300 px-2.5 py-2 text-sm"
              />
            </label>
            <div className="sm:col-span-2">
              <button
                type="submit"
                className="rounded-md bg-stone-900 px-4 py-2 text-sm font-medium text-white"
              >
                Save Expense Draft
              </button>
            </div>
          </form>
        </div>
      </section>

      <section className="rounded-lg border border-stone-200 bg-white p-6">
        <h3 className="mb-3 text-base font-semibold text-stone-900">Expense Register</h3>
        {expenses.length === 0 ? (
          <p className="text-xs text-stone-500">No expenses recorded yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-stone-200 text-stone-600">
                  <th className="py-2">Date</th>
                  <th className="py-2">Category</th>
                  <th className="py-2">Payee</th>
                  <th className="py-2">Status</th>
                  <th className="py-2">Payment</th>
                  <th className="py-2 text-right">Amount</th>
                  <th className="py-2 text-right">Balance</th>
                  <th className="py-2 text-right">Actions & Receipt</th>
                </tr>
              </thead>
              <tbody>
                {expenses.map((exp) => (
                  <tr key={exp.id} className="border-b border-stone-100">
                    <td className="py-2">{exp.expenseDate}</td>
                    <td className="py-2">{exp.categoryName}</td>
                    <td className="py-2 font-medium">{exp.payeeName}</td>
                    <td className="py-2">
                      <StatusBadge tone={getDocumentBadgeTone(exp.status)} label={exp.status} />
                    </td>
                    <td className="py-2">
                      <StatusBadge
                        tone={getPaymentBadgeTone(exp.derivedPaymentStatus)}
                        label={exp.derivedPaymentStatus}
                      />
                    </td>
                    <td className="py-2 text-right font-medium">{formatInr(exp.amount)}</td>
                    <td className="py-2 text-right">{formatInr(exp.outstandingAmount)}</td>
                    <td className="py-2 text-right space-x-2">
                      {exp.status === 'DRAFT' ? (
                        <button
                          type="button"
                          onClick={() => void postExpense(exp.id)}
                          className="font-medium text-emerald-800 underline"
                        >
                          Post
                        </button>
                      ) : null}
                      {exp.status === 'POSTED' && Number(exp.outstandingAmount) > 0 ? (
                        <button
                          type="button"
                          onClick={() => void recordExpensePayment(exp)}
                          className="font-medium text-stone-800 underline"
                        >
                          Record Payment
                        </button>
                      ) : null}
                      {exp.hasAttachment ? (
                        <button
                          type="button"
                          onClick={() =>
                            void apiDownload(
                              `/expenses/${exp.id}/attachment`,
                              exp.attachmentName ?? 'receipt.pdf',
                            )
                          }
                          className="font-medium text-stone-800 underline"
                        >
                          Receipt
                        </button>
                      ) : null}
                      {exp.status !== 'CANCELLED' ? (
                        <label className="cursor-pointer font-medium text-stone-700 underline">
                          Upload
                          <input
                            type="file"
                            accept=".pdf,.png,.jpg,.jpeg"
                            className="hidden"
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              if (file) void uploadReceipt(exp.id, file);
                            }}
                          />
                        </label>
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
