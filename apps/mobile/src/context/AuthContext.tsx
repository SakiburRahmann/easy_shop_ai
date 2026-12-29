import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import type { Session, User } from '@supabase/supabase-js';
import type { StoreDTO, UserRole } from '@easyshop/shared';
import { getSupabaseClient } from '../lib/supabase';
import { apiGet, apiPatch, apiPost, getOrCreateGuestToken } from '../lib/api';
import { registerPushToken } from '../lib/push';
import { classifyAuthMessage, friendlyAuthMessage } from '../lib/auth-errors';

export interface SavedAddress {
  id?: string;
  label: string;
  recipientName: string;
  phone: string;
  line1: string;
  line2?: string;
  city: string;
  state?: string;
  postalCode: string;
  country: string;
  isDefault?: boolean;
}

export interface UserProfile {
  id: string;
  email: string;
  fullName: string;
  avatarUrl: string | null;
  phone: string | null;
  role: UserRole;
  savedAddresses: SavedAddress[];
}

/** Result contract shared with the web app (PR #20 guided auth UX). */
export interface AuthResult {
  error: string | null;
  /** Stable machine code for UI branching: EMAIL_NOT_CONFIRMED, INVALID_CREDENTIALS, EMAIL_EXISTS, RATE_LIMITED, VALIDATION, SIGNIN_AFTER_SIGNUP, LEGACY_SIGNUP, UNKNOWN. */
  code: string | null;
}

interface AuthContextValue {
  user: User | null;
  session: Session | null;
  profile: UserProfile | null;
  ownedStores: StoreDTO[];
  loading: boolean;
  guestToken: string;
  signInWithGoogle: () => Promise<AuthResult>;
  signOut: () => Promise<void>;
  becomeSeller: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  updateProfile: (patch: { fullName?: string; phone?: string | null; savedAddresses?: SavedAddress[] }) => Promise<void>;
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
      // Keep current profile when offline
    }
  }, []);

  const mergeGuestCartIfNeeded = useCallback(async (token: string) => {
    if (!token) return;
    try {
      await apiPost('/cart/merge', { guestToken: token });
    } catch {
      // Non-blocking
    }
  }, []);

  // Real Expo push token registration (see src/lib/push.ts). Skips cleanly
  // when no EAS projectId is configured instead of storing an unpushable
  // placeholder row on the server.
  const registerDevice = useCallback(async () => {
    await registerPushToken();
  }, []);

  useEffect(() => {
    let mounted = true;
    const supabase = getSupabaseClient();

    getOrCreateGuestToken().then((gt) => {
      if (mounted) setGuestToken(gt);
      supabase.auth.getSession().then(({ data }) => {
        if (!mounted) return;
        setSession(data.session);
        setUser(data.session?.user ?? null);
        if (data.session?.user) {
          void refreshProfile();
          void registerDevice();
        }
        setLoading(false);
      });
    });

    const { data: listener } = supabase.auth.onAuthStateChange((event, nextSession) => {
      setSession(nextSession);
      setUser(nextSession?.user ?? null);
      if (nextSession?.user) {
        if (event === 'SIGNED_IN') {
          getOrCreateGuestToken()
            .then((gt) => mergeGuestCartIfNeeded(gt))
            .then(() => refreshProfile())
            .then(() => registerDevice());
        } else {
          void refreshProfile();
        }
      } else {
        setProfile(null);
        setOwnedStores([]);
      }
    });

    return () => {
      mounted = false;
      listener.subscription.unsubscribe();
    };
  }, [mergeGuestCartIfNeeded, refreshProfile, registerDevice]);

  /**
   * Google sign-in. Supabase opens Google in the system browser and returns to
   * the app through the deep link `easyshop://auth-callback` (the scheme in
   * app.json). The session listener above then merges the guest cart.
   * Expo Go uses an `exp://` address instead, which Supabase must also allow.
   */
  const signInWithGoogle = useCallback(async (): Promise<AuthResult> => {
    const supabase = getSupabaseClient();
    const redirectTo = Linking.createURL('auth-callback');
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo,
        skipBrowserRedirect: true,
        queryParams: { prompt: 'select_account' },
      },
    });
    if (error || !data?.url) {
      return {
        error: friendlyAuthMessage(error?.message ?? 'Google sign-in is not available right now.'),
        code: classifyAuthMessage(error?.message ?? ''),
      };
    }

    const result = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);
    if (result.type !== 'success') {
      return { error: 'Google sign-in was cancelled.', code: 'CANCELLED' };
    }

    const parsed = Linking.parse(result.url);
    const code = parsed.queryParams?.code;
    if (typeof code !== 'string' || !code) {
      return {
        error: 'Google did not send an access code back. Please try again.',
        code: 'UNKNOWN',
      };
    }

    const { error: exchangeError } = await supabase.auth.exchangeCodeForSession(code);
    if (exchangeError) {
      return {
        error: friendlyAuthMessage(exchangeError.message),
        code: classifyAuthMessage(exchangeError.message),
      };
    }
    return { error: null, code: null };
  }, []);

  const signOut = useCallback(async () => {
    const supabase = getSupabaseClient();
    await supabase.auth.signOut();
  }, []);

  const becomeSeller = useCallback(async () => {
    await apiPost('/me/become-seller');
    await refreshProfile();
  }, [refreshProfile]);

  const updateProfile = useCallback(
    async (patch: { fullName?: string; phone?: string | null; savedAddresses?: SavedAddress[] }) => {
      await apiPatch('/me', patch);
      await refreshProfile();
    },
    [refreshProfile]
  );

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
        becomeSeller,
        refreshProfile,
        updateProfile,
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
