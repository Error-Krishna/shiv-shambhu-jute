'use client';

import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { apiFetch } from '@/lib/api-client';

export function ResetPasswordPanel() {
  const [email, setEmail] = useState('');
  const [token, setToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function handleRequest(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage(null);
    setStatusMessage(null);
    setBusy(true);
    try {
      const res = await apiFetch<{ message: string }>('/auth/password-reset/request', {
        method: 'POST',
        body: JSON.stringify({ email: email.trim() }),
      });
      setStatusMessage(res.message);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to request reset.');
    } finally {
      setBusy(false);
    }
  }

  async function handleConfirm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage(null);
    setStatusMessage(null);
    setBusy(true);
    try {
      await apiFetch<{ ok: boolean }>('/auth/password-reset/confirm', {
        method: 'POST',
        body: JSON.stringify({ token: token.trim(), newPassword }),
      });
      setStatusMessage('Password updated and all prior sessions revoked. You can now sign in.');
      setToken('');
      setNewPassword('');
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to confirm password reset.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      {statusMessage ? (
        <div
          role="status"
          className="rounded-md border border-emerald-300 bg-emerald-50 px-3 py-2 text-sm text-emerald-900"
        >
          {statusMessage}
        </div>
      ) : null}

      {errorMessage ? (
        <div
          role="alert"
          className="rounded-md border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-900"
        >
          {errorMessage}
        </div>
      ) : null}

      <form onSubmit={(e) => void handleRequest(e)} className="space-y-3">
        <h2 className="text-sm font-semibold text-stone-900">1. Request Reset Token</h2>
        <div>
          <label htmlFor="reset-email" className="block text-sm font-medium text-stone-700">
            Owner email
          </label>
          <input
            id="reset-email"
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="mt-1 block w-full rounded-md border border-stone-300 px-3 py-2 text-sm"
          />
        </div>
        <button
          type="submit"
          disabled={busy}
          className="rounded-md bg-stone-900 px-4 py-2 text-sm font-medium text-white hover:bg-stone-800 disabled:opacity-60"
        >
          Send Reset Instructions
        </button>
      </form>

      <hr className="border-stone-200" />

      <form onSubmit={(e) => void handleConfirm(e)} className="space-y-3">
        <h2 className="text-sm font-semibold text-stone-900">2. Confirm Reset Token</h2>
        <div>
          <label htmlFor="reset-token" className="block text-sm font-medium text-stone-700">
            Recovery token
          </label>
          <input
            id="reset-token"
            type="text"
            required
            value={token}
            onChange={(e) => setToken(e.target.value)}
            className="mt-1 block w-full rounded-md border border-stone-300 px-3 py-2 text-sm font-mono"
          />
        </div>
        <div>
          <label htmlFor="reset-new-password" className="block text-sm font-medium text-stone-700">
            New password (min 12 chars, upper/lower/digit/symbol)
          </label>
          <input
            id="reset-new-password"
            type="password"
            required
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            className="mt-1 block w-full rounded-md border border-stone-300 px-3 py-2 text-sm"
          />
        </div>
        <button
          type="submit"
          disabled={busy}
          className="rounded-md bg-stone-900 px-4 py-2 text-sm font-medium text-white hover:bg-stone-800 disabled:opacity-60"
        >
          Confirm Password Reset
        </button>
      </form>

      <div>
        <Link href="/login" className="text-sm font-medium text-stone-700 underline">
          Back to Sign in
        </Link>
      </div>
    </div>
  );
}
