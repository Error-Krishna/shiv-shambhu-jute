'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { LoginForm } from '@/features/auth/LoginForm';
import { apiFetch } from '@/lib/api-client';

export default function LoginPage() {
  const router = useRouter();
  const [ownerProvisioned, setOwnerProvisioned] = useState<boolean | null>(null);

  useEffect(() => {
    apiFetch<{ ownerProvisioned: boolean }>('/auth/status')
      .then((res) => setOwnerProvisioned(res.ownerProvisioned))
      .catch(() => setOwnerProvisioned(true));
  }, []);

  async function handleLogin(email: string, password: string) {
    await apiFetch('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    router.replace('/');
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center px-6 py-12">
      <div className="rounded-lg border border-stone-200 bg-white p-6 shadow-sm">
        <h1 className="text-xl font-semibold text-stone-900">Owner Sign In</h1>
        <p className="mt-1 text-sm text-stone-600">Jute Manufacturing Business Management System</p>

        {ownerProvisioned === false ? (
          <div
            role="status"
            className="mt-4 rounded-md border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950"
          >
            No owner account has been provisioned yet. Run{' '}
            <code>pnpm --filter @jute/api owner:provision</code> on the server to create the initial
            owner account.
          </div>
        ) : null}

        <div className="mt-6">
          <LoginForm onLogin={handleLogin} />
        </div>
      </div>
    </main>
  );
}
