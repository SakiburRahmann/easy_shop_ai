'use client';

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { Session, User } from '@supabase/supabase-js';
import type { StoreDTO, UserRole } from '@easyshop/shared';
import { loadSupabaseClient } from './supabase';
import { apiGet, getOrCreateGuestToken } from './api-client';
import { mapAuthError } from './auth-utils';

export interface UserProfile {
  id: string;
  email: string;
  fullName: string;
  avatarUrl: string | null;
  phone: string | null;
  role: UserRole;
  savedAddresses: Array<Record<string, unknown>>;
}

interface AuthContextValue {
  user: User | null;
  session: Session | null;
  profile: UserProfile | null;
  ownedStores: StoreDTO[];
  loading: boolean;
  guestToken: string;
  signInWithGoogle: (nextPath?: string) => Promise<{ error: string | null }>;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [ownedStores, setOwnedStores] = useState<StoreDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [guestToken, setGuestToken] = useState('');

  const refreshProfile = useCallback(async () => {
    try {
      const { data } = await apiGet<{ profile: UserProfile; stores: StoreDTO[] }>('/me');
      setProfile(data.profile);
      setOwnedStores(data.stores ?? []);
    } catch {
      // Fallback if API not yet deployed or offline
    }
  }, []);

  useEffect(() => {
    const gt = getOrCreateGuestToken();
    setGuestToken(gt);

    // PERF: supabase-js is dynamically imported (see lib/supabase.ts) so the
    // ~50 kB gz library never blocks hydration; session restore runs as soon
    // as the async chunk lands (fetch starts immediately after mount, in
    // parallel with paint). Signed-in users may see the logged-out header for
    // a sub-second window on first visit — same tradeoff Next makes for any
    // client-side session store.
    let cancelled = false;
    let subscription: { unsubscribe: () => void } | null = null;
    void loadSupabaseClient()
      .then((supabase) => {
        if (cancelled) return;
        supabase.auth.getSession().then(({ data }) => {
          if (cancelled) return;
          setSession(data.session);
          setUser(data.session?.user ?? null);
          if (data.session?.user) {
            void refreshProfile();
          }
          setLoading(false);
        });

        const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
          setSession(nextSession);
          setUser(nextSession?.user ?? null);
          if (nextSession?.user) {
            void refreshProfile();
          } else {
            setProfile(null);
            setOwnedStores([]);
          }
        });
        subscription = listener.subscription;
      })
      .catch(() => {
        // Never leave the UI stuck in loading if the chunk fails to load
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
      subscription?.unsubscribe();
    };
  }, [refreshProfile]);

  /**
   * Google sign-in through Supabase OAuth. The browser leaves this page for
   * Google and comes back at /auth/callback, where Supabase hands us the
   * session. `nextPath` is the page the user started from (checkout, cart).
   */
  const signInWithGoogle = useCallback(async (nextPath = '/') => {
    const supabase = await loadSupabaseClient();
    const safeNext = nextPath.startsWith('/') ? nextPath : '/';
    const redirectTo = `${window.location.origin}/auth/callback?next=${encodeURIComponent(safeNext)}`;
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo, queryParams: { prompt: 'select_account' } },
    });
    return { error: error ? mapAuthError(error.message) : null };
  }, []);

  const signOut = useCallback(async () => {
    const supabase = await loadSupabaseClient();
    await supabase.auth.signOut();
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        session,
        profile,
        ownedStores,
        loading,
        guestToken,
        signInWithGoogle,
        signOut,
        refreshProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
