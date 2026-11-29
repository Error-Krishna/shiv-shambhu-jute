'use client';

import type { OwnerProfileDto } from '@jute/contracts';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { apiFetch } from '@/lib/api-client';
import { StatusBadge } from './StatusBadge';

interface AppShellProps {
  profile: OwnerProfileDto;
  healthBadge?: { tone: 'success' | 'danger'; label: string };
  children: React.ReactNode;
}

const NAV_ITEMS = [
  { href: '/', label: 'Dashboard' },
  { href: '/purchases', label: 'Purchases' },
  { href: '/sales', label: 'Sales' },
  { href: '/payments', label: 'Payments' },
  { href: '/expenses', label: 'Expenses' },
  { href: '/bank-reconciliation', label: 'Bank Recon' },
  { href: '/parties', label: 'Parties' },
  { href: '/catalog', label: 'Catalogue' },
  { href: '/settings', label: 'Settings' },
  { href: '/security', label: 'Security' },
];

export function AppShell({ profile, healthBadge, children }: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();

  async function handleLogout() {
    await apiFetch<{ ok: boolean }>('/auth/logout', { method: 'POST' });
    router.replace('/login');
  }

  return (
    <div className="min-h-screen bg-stone-50">
      <header className="border-b border-stone-200 bg-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-4 sm:px-6">
          <div>
            <h1 className="text-lg font-semibold text-stone-900">
              {profile.businessName ?? 'Jute Manufacturing Business Management System'}
            </h1>
            <p className="text-xs text-stone-600">
              Signed in as <span className="font-medium text-stone-900">{profile.fullName}</span> (
              {profile.email})
            </p>
          </div>
          <div className="flex items-center gap-3">
            {healthBadge ? <StatusBadge tone={healthBadge.tone} label={healthBadge.label} /> : null}
            <button
              type="button"
              onClick={() => void handleLogout()}
              className="rounded-md border border-stone-300 bg-white px-3 py-1.5 text-sm font-medium text-stone-800 hover:bg-stone-100"
            >
              Sign out
            </button>
          </div>
        </div>
        <nav
          aria-label="Main navigation"
          className="mx-auto flex max-w-7xl flex-wrap gap-1 px-4 pb-2 sm:px-6"
        >
          {NAV_ITEMS.map((item) => {
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`rounded-md px-3 py-1.5 text-sm font-medium ${
                  active
                    ? 'bg-stone-900 text-white'
                    : 'text-stone-700 hover:bg-stone-100 hover:text-stone-900'
                }`}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>
      </header>
      <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6">{children}</main>
    </div>
  );
}
