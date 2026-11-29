'use client';

import type { OwnerProfileDto } from '@jute/contracts';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { ApiClientError, apiFetch } from './api-client';

export function useOwnerSession() {
  const router = useRouter();
  const [profile, setProfile] = useState<OwnerProfileDto | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authLoading, setAuthLoading] = useState(true);

  useEffect(() => {
    let active = true;
    async function loadProfile() {
      try {
        const me = await apiFetch<OwnerProfileDto>('/owner-profile');
        if (active) setProfile(me);
      } catch (err) {
        if (!active) return;
        if (err instanceof ApiClientError && err.statusCode === 401) {
          router.replace('/login');
          return;
        }
        setAuthError(err instanceof Error ? err.message : 'Failed to load workspace profile');
      } finally {
        if (active) setAuthLoading(false);
      }
    }
    void loadProfile();
    return () => {
      active = false;
    };
  }, [router]);

  return { profile, authError, authLoading };
}
