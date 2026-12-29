import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import type { Session, User } from '@supabase/supabase-js';
import type { StoreDTO, UserRole } from '@easyshop/shared';
import { getSupabaseClient } from '../lib/supabase';
import { ApiClientError, apiGet, apiPatch, apiPost, getOrCreateGuestToken, WEB_APP_URL } from '../lib/api';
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
  signIn: (email: string, password: string) => Promise<AuthResult>;
  signInWithGoogle: () => Promise<AuthResult>;
  signUp: (email: string, password: string, fullName: string) => Promise<AuthResult>;
  resetPassword: (email: string) => Promise<AuthResult>;
  signOut: () => Promise<void>;
  becomeSeller: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  updateProfile: (patch: { fullName?: string; phone?: string | null; savedAddresses?: SavedAddress[] }) => Promise<void>;
  changePassword: (newPassword: string) => Promise<AuthResult>;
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

  const signIn = useCallback(async (email: string, password: string): Promise<AuthResult> => {
    const supabase = getSupabaseClient();
    const { error } = await supabase.auth.signInWithPassword({
      email: email.trim().toLowerCase(),
      password,
    });
    if (!error) return { error: null, code: null };
    return {
      error: friendlyAuthMessage(error.message),
      code: classifyAuthMessage(error.message),
    };
  }, []);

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

  const signUp = useCallback(
    async (email: string, password: string, fullName: string): Promise<AuthResult> => {
      const supabase = getSupabaseClient();
      const cleanEmail = email.trim().toLowerCase();
      const cleanName = fullName.trim();
      try {
        // Server-side sign-up: account created already confirmed, then sign in
        // immediately (avoids the email-confirmation dead-end on this project).
        // Also rescues legacy never-confirmed accounts (PR #20, `rescued: true`).
        await apiPost('/auth/sign-up', { email: cleanEmail, password, fullName: cleanName });
        const { error } = await supabase.auth.signInWithPassword({
          email: cleanEmail,
          password,
        });
        return {
          error: error ? friendlyAuthMessage(error.message) : null,
          code: error ? classifyAuthMessage(error.message) : null,
        };
      } catch (err) {
        if (err instanceof ApiClientError && err.status > 0) {
          // Definitive API answer (duplicate email, validation, ...) — surface it
          // with a stable code so the UI can offer guided next steps.
          return {
            error: friendlyAuthMessage(err.message),
            code: classifyAuthMessage(err.message),
          };
        }
        // Worker unreachable: legacy client-side flow.
        const { data, error } = await supabase.auth.signUp({
          email: cleanEmail,
          password,
          options: { data: { full_name: cleanName } },
        });
        if (error) {
          return {
            error: friendlyAuthMessage(error.message),
            code: classifyAuthMessage(error.message),
          };
        }
        if (!data.session) {
          return {
            error:
              'Account created — we emailed you a confirmation link. Please confirm, then sign in.',
            code: 'EMAIL_NOT_CONFIRMED',
          };
        }
        return { error: null, code: null };
      }
    },
    []
  );

  /** Send a password-reset email. Mirrors the web login recovery path. */
  const resetPassword = useCallback(async (email: string): Promise<AuthResult> => {
    const supabase = getSupabaseClient();
    const cleanEmail = email.trim().toLowerCase();
    const { error } = await supabase.auth.resetPasswordForEmail(cleanEmail, {
      redirectTo: `${WEB_APP_URL}/login`,
    });
    if (error) return { error: error.message, code: classifyAuthMessage(error.message) };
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

  const changePassword = useCallback(async (newPassword: string): Promise<AuthResult> => {
    const supabase = getSupabaseClient();
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    if (!error) return { error: null, code: null };
    return {
      error: friendlyAuthMessage(error.message),
      code: classifyAuthMessage(error.message),
    };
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
        signInWithGoogle,
        signUp,
        resetPassword,
        signOut,
        becomeSeller,
        refreshProfile,
        updateProfile,
        changePassword,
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
