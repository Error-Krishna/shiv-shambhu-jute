'use client';

import type {
  BankAccountDto,
  BankConnectionDto,
  BankStatementPreviewDto,
  BankTransactionDto,
  PaginatedResponse,
} from '@jute/contracts';
import { useCallback, useEffect, useState } from 'react';
import { AppShell } from '@/components/AppShell';
import { StatusBadge } from '@/components/StatusBadge';
import { apiFetch } from '@/lib/api-client';
import { formatInr } from '@/lib/format-inr';
import { useOwnerSession } from '@/lib/useOwnerSession';

export function BankReconciliationManager() {
  const { profile, authError, authLoading } = useOwnerSession();
  const [accounts, setAccounts] = useState<BankAccountDto[]>([]);
  const [selectedAccountId, setSelectedAccountId] = useState('');
  const [transactions, setTransactions] = useState<BankTransactionDto[]>([]);
  const [connections, setConnections] = useState<BankConnectionDto[]>([]);
  const [preview, setPreview] = useState<BankStatementPreviewDto | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);

  const [accountLabel, setAccountLabel] = useState('');
  const [bankName, setBankName] = useState('');
  const [maskedAccountNumber, setMaskedAccountNumber] = useState('');
  const [ifscCode, setIfscCode] = useState('');

  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    try {
      const [accs, txRes, conns] = await Promise.all([
        apiFetch<BankAccountDto[]>('/bank/accounts'),
        apiFetch<PaginatedResponse<BankTransactionDto>>(
          `/bank/transactions?limit=50${selectedAccountId ? `&bankAccountId=${selectedAccountId}` : ''}`,
        ),
        apiFetch<BankConnectionDto[]>('/bank/connections'),
      ]);
      setAccounts(accs);
      const firstAccount = accs[0];
      if (firstAccount && !selectedAccountId) {
        setSelectedAccountId(firstAccount.id);
      }
      setTransactions(txRes.items);
      setConnections(conns);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load bank reconciliation data');
    }
  }, [selectedAccountId]);

  useEffect(() => {
    if (profile) void loadAll();
  }, [profile, loadAll]);

  async function createAccount(e: React.FormEvent) {
    e.preventDefault();
    setNotice(null);
    setError(null);
    try {
      const created = await apiFetch<BankAccountDto>('/bank/accounts', {
        method: 'POST',
        body: JSON.stringify({
          accountLabel,
          bankName,
          maskedAccountNumber,
          ifscCode: ifscCode || undefined,
        }),
      });
      setAccountLabel('');
      setBankName('');
      setMaskedAccountNumber('');
      setIfscCode('');
      setSelectedAccountId(created.id);
      setNotice(`Registered masked account ${created.maskedAccountNumber}.`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to register bank account');
    }
  }

  async function runPreview() {
    if (!selectedAccountId || !selectedFile) return;
    setError(null);
    setNotice(null);
    try {
      const fd = new FormData();
      fd.append('file', selectedFile);
      const res = await apiFetch<BankStatementPreviewDto>(
        `/bank/accounts/${selectedAccountId}/import/preview`,
        { method: 'POST', body: fd },
      );
      setPreview(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to preview bank statement');
    }
  }

  async function commitImport() {
    if (!selectedAccountId || !selectedFile) return;
    setError(null);
    setNotice(null);
    try {
      const fd = new FormData();
      fd.append('file', selectedFile);
      const res = await apiFetch<{ importedRows: number; duplicateRows: number }>(
        `/bank/accounts/${selectedAccountId}/import/commit`,
        { method: 'POST', body: fd },
      );
      setPreview(null);
      setSelectedFile(null);
      setNotice(
        `Statement imported: ${res.importedRows} new rows queued (${res.duplicateRows} duplicates skipped). Nothing was auto-confirmed.`,
      );
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to import statement');
    }
  }

  async function confirmMatch(txId: string, matchId: string) {
    setError(null);
    try {
      await apiFetch<BankTransactionDto>(`/bank/transactions/${txId}/confirm`, {
        method: 'POST',
        body: JSON.stringify({ matchId }),
      });
      setNotice('Bank transaction confirmed and linked to ledger entry.');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to confirm match');
    }
  }

  async function rejectMatch(txId: string, matchId: string) {
    const reason = window.prompt('Reason for rejecting suggested match?');
    if (!reason || reason.trim().length < 3) return;
    setError(null);
    try {
      await apiFetch<BankTransactionDto>(`/bank/transactions/${txId}/reject`, {
        method: 'POST',
        body: JSON.stringify({ matchId, reason }),
      });
      setNotice('Suggestion rejected; transaction marked for manual review.');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to reject match');
    }
  }

  async function markNonBusiness(txId: string) {
    const reason = window.prompt('Non-business note / reason?');
    if (!reason || reason.trim().length < 3) return;
    setError(null);
    try {
      await apiFetch<BankTransactionDto>(`/bank/transactions/${txId}/mark-non-business`, {
        method: 'POST',
        body: JSON.stringify({ reason }),
      });
      setNotice('Transaction marked as non-business.');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update transaction');
    }
  }

  async function setupSandboxConnection() {
    if (!selectedAccountId) return;
    setError(null);
    try {
      const conn = await apiFetch<BankConnectionDto>('/bank/connections', {
        method: 'POST',
        body: JSON.stringify({ bankAccountId: selectedAccountId, providerCode: 'AA_SANDBOX' }),
      });
      await apiFetch<BankConnectionDto>(`/bank/connections/${conn.id}/activate-consent`, {
        method: 'POST',
        body: JSON.stringify({}),
      });
      setNotice('Read-only Account Aggregator sandbox consent activated (non-live mode).');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to setup sandbox connection');
    }
  }

  async function syncConnection(connectionId: string) {
    setError(null);
    try {
      const res = await apiFetch<{
        message: string;
        importedCount: number;
        duplicateCount: number;
      }>(`/bank/connections/${connectionId}/sync`, { method: 'POST', body: JSON.stringify({}) });
      setNotice(
        `${res.message} (${res.importedCount} imported, ${res.duplicateCount} duplicates).`,
      );
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to sync bank feed');
    }
  }

  if (authLoading) return <div className="p-8 text-sm text-stone-600">Loading bank recon...</div>;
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

      <section className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-lg border border-stone-200 bg-white p-6">
          <h2 className="text-base font-semibold text-stone-900">Register Bank Account (Masked)</h2>
          <form onSubmit={(e) => void createAccount(e)} className="mt-3 grid gap-2 sm:grid-cols-2">
            <input
              type="text"
              required
              placeholder="Account Label (e.g. HDFC Current)"
              value={accountLabel}
              onChange={(e) => setAccountLabel(e.target.value)}
              className="rounded border border-stone-300 px-2.5 py-2 text-sm"
            />
            <input
              type="text"
              required
              placeholder="Bank Name"
              value={bankName}
              onChange={(e) => setBankName(e.target.value)}
              className="rounded border border-stone-300 px-2.5 py-2 text-sm"
            />
            <input
              type="text"
              required
              placeholder="Last 4 or Masked Number"
              value={maskedAccountNumber}
              onChange={(e) => setMaskedAccountNumber(e.target.value)}
              className="rounded border border-stone-300 px-2.5 py-2 text-sm"
            />
            <input
              type="text"
              placeholder="IFSC Code (optional)"
              value={ifscCode}
              onChange={(e) => setIfscCode(e.target.value.toUpperCase())}
              className="rounded border border-stone-300 px-2.5 py-2 text-sm"
            />
            <button
              type="submit"
              className="rounded-md bg-stone-900 px-3 py-2 text-xs font-medium text-white sm:col-span-2"
            >
              Add Bank Account
            </button>
          </form>
        </div>

        <div className="rounded-lg border border-stone-200 bg-white p-6">
          <h2 className="text-base font-semibold text-stone-900">
            Import CSV / XLSX Bank Statement
          </h2>
          <div className="mt-3 space-y-3">
            <select
              value={selectedAccountId}
              onChange={(e) => setSelectedAccountId(e.target.value)}
              className="w-full rounded border border-stone-300 px-2.5 py-2 text-sm"
            >
              <option value="">Select bank account...</option>
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.accountLabel} ({a.bankName} {a.maskedAccountNumber})
                </option>
              ))}
            </select>
            <input
              type="file"
              accept=".csv,.xlsx"
              onChange={(e) => {
                setSelectedFile(e.target.files?.[0] ?? null);
                setPreview(null);
              }}
              className="block w-full text-xs text-stone-700"
            />
            <div className="flex gap-2">
              <button
                type="button"
                disabled={!selectedAccountId || !selectedFile}
                onClick={() => void runPreview()}
                className="rounded-md border border-stone-300 px-3 py-1.5 text-xs font-medium text-stone-800 disabled:opacity-50"
              >
                Preview Statement
              </button>
              <button
                type="button"
                disabled={!selectedAccountId || !selectedFile}
                onClick={() => void commitImport()}
                className="rounded-md bg-stone-900 px-3 py-1.5 text-xs font-medium text-white disabled:opacity-50"
              >
                Commit Import
              </button>
            </div>
            {preview ? (
              <div className="rounded border border-stone-200 bg-stone-50 p-3 text-xs">
                Preview: <strong>{preview.validRows}</strong> valid rows,{' '}
                <strong>{preview.duplicateRows}</strong> duplicates detected,{' '}
                <strong>{preview.invalidRows.length}</strong> invalid rows.
              </div>
            ) : null}
          </div>
        </div>
      </section>

      <section className="rounded-lg border border-stone-200 bg-white p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-stone-900">
              Read-Only Bank Connectivity (Account Aggregator Architecture)
            </h3>
            <p className="text-xs text-stone-600">
              Consent-based read-only sync only (never stores bank passwords/PINs/OTPs). Uses AA
              Sandbox until live AA credentials are provisioned.
            </p>
          </div>
          <button
            type="button"
            disabled={!selectedAccountId}
            onClick={() => void setupSandboxConnection()}
            className="rounded-md border border-stone-300 bg-white px-3 py-1.5 text-xs font-medium text-stone-800 disabled:opacity-50"
          >
            + Connect Sandbox Feed
          </button>
        </div>
        {connections.length > 0 ? (
          <div className="mt-3 space-y-2">
            {connections.map((c) => (
              <div
                key={c.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded border border-stone-200 bg-stone-50 px-3 py-2 text-xs"
              >
                <div>
                  <span className="font-medium">{c.providerCode}</span> • Consent:{' '}
                  <StatusBadge tone="neutral" label={c.consentStatus} /> •{' '}
                  <StatusBadge
                    tone={c.liveMode ? 'success' : 'warning'}
                    label={c.liveMode ? 'LIVE' : 'NON-LIVE SANDBOX'}
                  />
                </div>
                <button
                  type="button"
                  onClick={() => void syncConnection(c.id)}
                  className="rounded bg-stone-900 px-2.5 py-1 text-xs font-medium text-white"
                >
                  Sync Now
                </button>
              </div>
            ))}
          </div>
        ) : null}
      </section>

      <section className="rounded-lg border border-stone-200 bg-white p-6">
        <h3 className="mb-3 text-base font-semibold text-stone-900">
          Reconciliation Queue (Advisory Suggestions Require Owner Confirmation)
        </h3>
        {transactions.length === 0 ? (
          <p className="text-xs text-stone-500">No bank statement transactions imported yet.</p>
        ) : (
          <div className="space-y-3">
            {transactions.map((tx) => (
              <div key={tx.id} className="rounded-md border border-stone-200 p-4 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="font-semibold text-stone-900">
                      {tx.transactionDate} • {tx.direction} • {formatInr(tx.amount)}
                    </span>
                    <p className="text-stone-700">
                      {tx.description} {tx.referenceNo ? `(Ref: ${tx.referenceNo})` : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <StatusBadge
                      tone={
                        tx.importState === 'CONFIRMED'
                          ? 'success'
                          : tx.importState === 'MATCH_SUGGESTED'
                            ? 'warning'
                            : 'neutral'
                      }
                      label={tx.importState}
                    />
                    {tx.importState !== 'CONFIRMED' && tx.importState !== 'REJECTED' ? (
                      <button
                        type="button"
                        onClick={() => void markNonBusiness(tx.id)}
                        className="text-xs text-stone-600 underline"
                      >
                        Mark Non-Business
                      </button>
                    ) : null}
                  </div>
                </div>

                {tx.matches.length > 0 ? (
                  <div className="mt-3 space-y-1.5 border-t border-stone-100 pt-2">
                    {tx.matches.map((m) => (
                      <div
                        key={m.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded bg-stone-50 px-2.5 py-1.5"
                      >
                        <div>
                          <span className="font-medium">
                            [{m.targetType} • {m.confidenceScore}%]
                          </span>{' '}
                          {m.targetSummary}{' '}
                          <span className="text-stone-500">({m.matchReasons.join(', ')})</span>
                        </div>
                        {m.decision === 'SUGGESTED' && tx.importState !== 'CONFIRMED' ? (
                          <div className="space-x-2">
                            <button
                              type="button"
                              onClick={() => void confirmMatch(tx.id, m.id)}
                              className="font-medium text-emerald-800 underline"
                            >
                              Confirm Match
                            </button>
                            <button
                              type="button"
                              onClick={() => void rejectMatch(tx.id, m.id)}
                              className="font-medium text-red-700 underline"
                            >
                              Reject
                            </button>
                          </div>
                        ) : (
                          <StatusBadge tone="neutral" label={m.decision} />
                        )}
                      </div>
                    ))}
                  </div>
                ) : null}
              </div>
            ))}
          </div>
        )}
      </section>
    </AppShell>
  );
}
