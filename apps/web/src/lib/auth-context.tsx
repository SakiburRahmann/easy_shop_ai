'use client';

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { Session, User } from '@supabase/supabase-js';
import type { StoreDTO, UserRole } from '@easyshop/shared';
import { getSupabaseClient } from './supabase';
import { ApiClientError, apiGet, apiPost, getOrCreateGuestToken } from './api-client';
import { mapAuthError } from './auth-errors';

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
  signIn: (email: string, password: string) => Promise<{ error: string | null }>;
  signUp: (email: string, password: string, fullName: string) => Promise<{ error: string | null }>;
  resetPassword: (email: string) => Promise<{ error: string | null }>;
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
    const supabase = getSupabaseClient();

    supabase.auth.getSession().then(({ data }) => {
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

    return () => {
      listener.subscription.unsubscribe();
    };
  }, [refreshProfile]);

  const signIn = useCallback(async (email: string, password: string) => {
    const supabase = getSupabaseClient();
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    return { error: error ? mapAuthError(error.message) : null };
  }, []);

  /**
   * Preferred path: the Worker's server-side sign-up creates the account
   * already confirmed (email_confirm=true via the GoTrue admin API), so the
   * user gets a working session immediately — no email-verification dead-end.
   * Falls back to the legacy client-side flow only when the Worker cannot be
   * reached at all.
   */
  const signUp = useCallback(async (email: string, password: string, fullName: string) => {
    const supabase = getSupabaseClient();
    try {
      await apiPost('/auth/sign-up', { email, password, fullName });
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      return { error: error ? mapAuthError(error.message) : null };
    } catch (err) {
      if (err instanceof ApiClientError && err.status > 0) {
        // Definitive answer from the API (duplicate email, validation, ...) —
        // do not silently fall back and mask it.
        return { error: err.message };
      }
      // Worker unreachable (deploy lag / network): legacy client-side flow.
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: { data: { full_name: fullName } },
      });
      if (error) return { error: mapAuthError(error.message ?? '') || null };
      if (!data.session) {
        return {
          error:
            'Account created — we emailed you a confirmation link. Please confirm, then sign in.',
        };
      }
      return { error: null };
    }
  }, []);

  const resetPassword = useCallback(async (email: string) => {
    const supabase = getSupabaseClient();
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: typeof window !== 'undefined' ? `${window.location.origin}/login` : undefined,
    });
    return { error: error?.message ?? null };
  }, []);

  const signOut = useCallback(async () => {
    const supabase = getSupabaseClient();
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
        signIn,
        signUp,
        resetPassword,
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
