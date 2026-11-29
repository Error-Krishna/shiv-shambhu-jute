'use client';

import type {
  AuditEventDto,
  AuthSessionSummaryDto,
  HealthStatusResponse,
  OwnerProfileDto,
  PaginatedResponse,
} from '@jute/contracts';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { StatusBadge } from '@/components/StatusBadge';
import { ApiClientError, apiFetch } from '@/lib/api-client';

export function OwnerWorkspace() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [profile, setProfile] = useState<OwnerProfileDto | null>(null);
  const [health, setHealth] = useState<HealthStatusResponse | null>(null);
  const [sessions, setSessions] = useState<AuthSessionSummaryDto[]>([]);
  const [auditEvents, setAuditEvents] = useState<AuditEventDto[]>([]);
  const [fullName, setFullName] = useState('');
  const [businessName, setBusinessName] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'error'; text: string } | null>(
    null,
  );

  const loadWorkspace = useCallback(async () => {
    setLoading(true);
    try {
      const [profileData, healthData, sessionData, auditData] = await Promise.all([
        apiFetch<OwnerProfileDto>('/owner-profile'),
        apiFetch<HealthStatusResponse>('/health/ready'),
        apiFetch<AuthSessionSummaryDto[]>('/auth/sessions'),
        apiFetch<PaginatedResponse<AuditEventDto>>('/audit-events?page=1&pageSize=10'),
      ]);
      setProfile(profileData);
      setFullName(profileData.fullName);
      setBusinessName(profileData.businessName ?? '');
      setHealth(healthData);
      setSessions(sessionData);
      setAuditEvents(auditData.items);
    } catch (err) {
      if (err instanceof ApiClientError && err.statusCode === 401) {
        router.replace('/login');
        return;
      }
      setFeedback({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Unable to load workspace.',
      });
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    void loadWorkspace();
  }, [loadWorkspace]);

  async function handleUpdateProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFeedback(null);
    try {
      const updated = await apiFetch<OwnerProfileDto>('/owner-profile', {
        method: 'PATCH',
        body: JSON.stringify({ fullName, businessName }),
      });
      setProfile(updated);
      setFeedback({ tone: 'success', text: 'Owner profile saved and audited.' });
      await loadWorkspace();
    } catch (err) {
      setFeedback({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Profile update failed.',
      });
    }
  }

  async function handleChangePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFeedback(null);
    try {
      await apiFetch<{ ok: boolean }>('/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      setCurrentPassword('');
      setNewPassword('');
      setFeedback({ tone: 'success', text: 'Password updated and other sessions revoked.' });
      await loadWorkspace();
    } catch (err) {
      setFeedback({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Password change failed.',
      });
    }
  }

  async function handleRevokeSession(sessionId: string) {
    setFeedback(null);
    try {
      await apiFetch<{ ok: boolean }>(`/auth/sessions/${sessionId}`, { method: 'DELETE' });
      setFeedback({ tone: 'success', text: 'Session revoked.' });
      await loadWorkspace();
    } catch (err) {
      setFeedback({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Failed to revoke session.',
      });
    }
  }

  async function handleRevokeAll() {
    await apiFetch<{ ok: boolean }>('/auth/sessions/revoke-all', { method: 'POST' });
    router.replace('/login');
  }

  async function handleLogout() {
    await apiFetch<{ ok: boolean }>('/auth/logout', { method: 'POST' });
    router.replace('/login');
  }

  if (loading) {
    return (
      <main className="mx-auto max-w-5xl px-6 py-12">
        <p className="text-sm text-stone-600">Loading authenticated owner workspace...</p>
      </main>
    );
  }

  if (!profile) {
    return null;
  }

  return (
    <main className="mx-auto max-w-5xl space-y-8 px-4 py-8 sm:px-6">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-stone-200 pb-4">
        <div>
          <h1 className="text-2xl font-semibold text-stone-900">
            {profile.businessName ?? 'Jute Manufacturing Business Management System'}
          </h1>
          <p className="text-sm text-stone-600">
            Signed in as <span className="font-medium text-stone-900">{profile.fullName}</span> (
            {profile.email})
          </p>
        </div>
        <div className="flex items-center gap-3">
          <StatusBadge
            tone={health?.checks?.database === 'up' ? 'success' : 'danger'}
            label={health?.checks?.database === 'up' ? 'API & PostgreSQL Ready' : 'DB Degraded'}
          />
          <button
            type="button"
            onClick={() => void handleLogout()}
            className="rounded-md border border-stone-300 bg-white px-3 py-1.5 text-sm font-medium text-stone-800 hover:bg-stone-100"
          >
            Sign out
          </button>
        </div>
      </header>

      <section
        aria-label="Phase Status"
        className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950"
      >
        <p className="font-semibold">Phase 1 Engineering Foundation Active</p>
        <p className="mt-1">
          Owner authentication, session revocation, audit trail, and PostgreSQL foundation are live.
          Business modules (Parties, Purchases, Sales, Payments, Expenses, Bank Reconciliation) are
          gated until Phase 1 approval and client discovery sign-off.
        </p>
      </section>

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

      <div className="grid gap-6 md:grid-cols-2">
        <section className="rounded-lg border border-stone-200 bg-white p-5 shadow-sm">
          <h2 className="text-base font-semibold text-stone-900">Owner Profile</h2>
          <form onSubmit={(e) => void handleUpdateProfile(e)} className="mt-4 space-y-3">
            <div>
              <label htmlFor="profile-name" className="block text-sm font-medium text-stone-700">
                Full name
              </label>
              <input
                id="profile-name"
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="mt-1 block w-full rounded-md border border-stone-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label
                htmlFor="profile-business"
                className="block text-sm font-medium text-stone-700"
              >
                Business display name
              </label>
              <input
                id="profile-business"
                type="text"
                value={businessName}
                onChange={(e) => setBusinessName(e.target.value)}
                className="mt-1 block w-full rounded-md border border-stone-300 px-3 py-2 text-sm"
              />
            </div>
            <button
              type="submit"
              className="rounded-md bg-stone-900 px-4 py-2 text-sm font-medium text-white hover:bg-stone-800"
            >
              Save Profile
            </button>
          </form>
        </section>

        <section className="rounded-lg border border-stone-200 bg-white p-5 shadow-sm">
          <h2 className="text-base font-semibold text-stone-900">Change Password</h2>
          <form onSubmit={(e) => void handleChangePassword(e)} className="mt-4 space-y-3">
            <div>
              <label htmlFor="current-pw" className="block text-sm font-medium text-stone-700">
                Current password
              </label>
              <input
                id="current-pw"
                type="password"
                required
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className="mt-1 block w-full rounded-md border border-stone-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="new-pw" className="block text-sm font-medium text-stone-700">
                New password (min 12 chars)
              </label>
              <input
                id="new-pw"
                type="password"
                required
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="mt-1 block w-full rounded-md border border-stone-300 px-3 py-2 text-sm"
              />
            </div>
            <button
              type="submit"
              className="rounded-md bg-stone-900 px-4 py-2 text-sm font-medium text-white hover:bg-stone-800"
            >
              Update Password
            </button>
          </form>
        </section>
      </div>

      <section className="rounded-lg border border-stone-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-stone-900">Active Sessions</h2>
          <button
            type="button"
            onClick={() => void handleRevokeAll()}
            className="rounded-md border border-red-300 bg-red-50 px-3 py-1 text-xs font-medium text-red-900 hover:bg-red-100"
          >
            Revoke All Sessions
          </button>
        </div>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-stone-200 text-stone-600">
                <th className="py-2 pr-4">Session</th>
                <th className="py-2 pr-4">IP</th>
                <th className="py-2 pr-4">Expires (UTC)</th>
                <th className="py-2">Action</th>
              </tr>
            </thead>
            <tbody>
              {sessions.map((session) => (
                <tr key={session.id} className="border-b border-stone-100">
                  <td className="py-2 pr-4">
                    <span className="font-mono text-xs">{session.id.slice(0, 8)}</span>{' '}
                    {session.isCurrent ? <StatusBadge tone="success" label="Current" /> : null}
                  </td>
                  <td className="py-2 pr-4 text-stone-700">{session.ipAddress ?? '—'}</td>
                  <td className="py-2 pr-4 text-stone-700">{session.expiresAt}</td>
                  <td className="py-2">
                    <button
                      type="button"
                      onClick={() => void handleRevokeSession(session.id)}
                      className="text-xs font-medium text-red-700 underline"
                    >
                      Revoke
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="rounded-lg border border-stone-200 bg-white p-5 shadow-sm">
        <h2 className="text-base font-semibold text-stone-900">Recent Audit Events</h2>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-stone-200 text-stone-600">
                <th className="py-2 pr-4">Action</th>
                <th className="py-2 pr-4">Entity</th>
                <th className="py-2 pr-4">Request ID</th>
                <th className="py-2">Timestamp (UTC)</th>
              </tr>
            </thead>
            <tbody>
              {auditEvents.map((event) => (
                <tr key={event.id} className="border-b border-stone-100">
                  <td className="py-2 pr-4 font-medium text-stone-900">{event.action}</td>
                  <td className="py-2 pr-4 text-stone-700">{event.entityType}</td>
                  <td className="py-2 pr-4 font-mono text-xs text-stone-600">
                    {event.requestId ?? '—'}
                  </td>
                  <td className="py-2 text-stone-700">{event.createdAt}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </main>
  );
}
