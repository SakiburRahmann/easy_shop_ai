'use client';

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { Session, User } from '@supabase/supabase-js';
import type { StoreDTO, UserRole } from '@easyshop/shared';
import { loadSupabaseClient } from './supabase';
import { ApiClientError, apiGet, apiPost, getOrCreateGuestToken } from './api-client';
import { mapAuthError, normalizeAuthEmail } from './auth-utils';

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
  passwordRecovery: boolean;
  clearPasswordRecovery: () => void;
  signIn: (email: string, password: string) => Promise<{ error: string | null }>;
  signInWithGoogle: (nextPath?: string) => Promise<{ error: string | null }>;
  signUp: (email: string, password: string, fullName: string) => Promise<{ error: string | null }>;
  resetPassword: (email: string) => Promise<{ error: string | null }>;
  updatePassword: (newPassword: string) => Promise<{ error: string | null }>;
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
  const [passwordRecovery, setPasswordRecovery] = useState(false);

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

        const { data: listener } = supabase.auth.onAuthStateChange((event, nextSession) => {
          setSession(nextSession);
          setUser(nextSession?.user ?? null);
          if (event === 'PASSWORD_RECOVERY') {
            setPasswordRecovery(true);
          }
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

  const clearPasswordRecovery = useCallback(() => {
    setPasswordRecovery(false);
  }, []);

  const signIn = useCallback(async (email: string, password: string) => {
    const supabase = await loadSupabaseClient();
    const cleanEmail = normalizeAuthEmail(email);
    const { error } = await supabase.auth.signInWithPassword({ email: cleanEmail, password });
    return { error: error ? mapAuthError(error.message) : null };
  }, []);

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

  /**
   * Server-side sign-up creates the account already confirmed (email_confirm=true
   * via the GoTrue admin API), then immediately establishes a client session
   * using the same trimmed/lowercased email so autofill trailing spaces never break login.
   */
  const signUp = useCallback(async (email: string, password: string, fullName: string) => {
    const supabase = await loadSupabaseClient();
    const cleanEmail = normalizeAuthEmail(email);
    const cleanName = fullName.trim();
    let createdViaApi = false;
    try {
      await apiPost('/auth/sign-up', { email: cleanEmail, password, fullName: cleanName });
      createdViaApi = true;
      const { error } = await supabase.auth.signInWithPassword({ email: cleanEmail, password });
      return { error: error ? mapAuthError(error.message) : null };
    } catch (err) {
      if (createdViaApi) {
        return {
          error:
            'Your account was created, but auto sign-in could not complete. Please sign in with your email and password.',
        };
      }
      if (err instanceof ApiClientError && err.status > 0) {
        return { error: mapAuthError(err.message) };
      }
      const { data, error } = await supabase.auth.signUp({
        email: cleanEmail,
        password,
        options: { data: { full_name: cleanName } },
      });
      if (error) return { error: mapAuthError(error.message) };
      if (!data.session) {
        return {
          error: 'Account created — we emailed you a confirmation link. Please confirm, then sign in.',
        };
      }
      return { error: null };
    }
  }, []);

  const resetPassword = useCallback(async (email: string) => {
    const supabase = await loadSupabaseClient();
    const cleanEmail = normalizeAuthEmail(email);
    const { error } = await supabase.auth.resetPasswordForEmail(cleanEmail, {
      redirectTo: typeof window !== 'undefined' ? `${window.location.origin}/login` : undefined,
    });
    return { error: error ? mapAuthError(error.message) : null };
  }, []);

  const updatePassword = useCallback(async (newPassword: string) => {
    const supabase = await loadSupabaseClient();
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    if (!error) {
      setPasswordRecovery(false);
    }
    return { error: error ? mapAuthError(error.message) : null };
  }, []);

  const signOut = useCallback(async () => {
    const supabase = await loadSupabaseClient();
    setPasswordRecovery(false);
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
        passwordRecovery,
        clearPasswordRecovery,
        signIn,
        signInWithGoogle,
        signUp,
        resetPassword,
        updatePassword,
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
