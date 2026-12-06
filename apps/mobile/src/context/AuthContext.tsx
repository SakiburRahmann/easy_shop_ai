import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { Platform } from 'react-native';
import type { Session, User } from '@supabase/supabase-js';
import type { StoreDTO, UserRole } from '@easyshop/shared';
import { getSupabaseClient } from '../lib/supabase';
import { ApiClientError, apiGet, apiPost, getOrCreateGuestToken } from '../lib/api';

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

function mapMobileAuthError(msg: string): string {
  if (/email not confirmed/i.test(msg)) {
    return 'Your email is not confirmed yet. Try creating the account again to confirm it automatically.';
  }
  if (/invalid login credentials/i.test(msg)) {
    return 'Wrong email or password. Please double-check and try again.';
  }
  if (/already (been )?registered|already exists|email_exists/i.test(msg)) {
    return 'An account with this email already exists. Please sign in instead.';
  }
  if (/rate.?limit|too many|over_email_send_rate_limit/i.test(msg)) {
    return 'Too many attempts. Please wait a minute and try again.';
  }
  return msg;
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
  signOut: () => Promise<void>;
  becomeSeller: () => Promise<void>;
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

  const registerDevice = useCallback(async () => {
    try {
      const token = `expo_mobile_${Platform.OS}`;
      await apiPost('/me/device-token', {
        expoPushToken: token,
        platform: Platform.OS === 'ios' ? 'ios' : 'android',
      });
    } catch {
      // Non-blocking
    }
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

  const signIn = useCallback(async (email: string, password: string) => {
    const supabase = getSupabaseClient();
    const { error } = await supabase.auth.signInWithPassword({
      email: email.trim().toLowerCase(),
      password,
    });
    return { error: error ? mapMobileAuthError(error.message) : null };
  }, []);

  const signUp = useCallback(async (email: string, password: string, fullName: string) => {
    const supabase = getSupabaseClient();
    const cleanEmail = email.trim().toLowerCase();
    const cleanName = fullName.trim();
    try {
      // Server-side sign-up: account created already confirmed, then sign in
      // immediately (avoids the email-confirmation dead-end on this project).
      await apiPost('/auth/sign-up', { email: cleanEmail, password, fullName: cleanName });
      const { error } = await supabase.auth.signInWithPassword({
        email: cleanEmail,
        password,
      });
      return { error: error ? mapMobileAuthError(error.message) : null };
    } catch (err) {
      if (err instanceof ApiClientError && err.status > 0) {
        // Definitive API answer (duplicate email, validation, ...) — surface it.
        return { error: mapMobileAuthError(err.message) };
      }
      // Worker unreachable: legacy client-side flow.
      const { data, error } = await supabase.auth.signUp({
        email: cleanEmail,
        password,
        options: { data: { full_name: cleanName } },
      });
      if (error) return { error: error.message ?? null };
      if (!data.session) {
        return {
          error:
            'Account created — we emailed you a confirmation link. Please confirm, then sign in.',
        };
      }
      return { error: null };
    }
  }, []);

  const signOut = useCallback(async () => {
    const supabase = getSupabaseClient();
    await supabase.auth.signOut();
  }, []);

  const becomeSeller = useCallback(async () => {
    await apiPost('/me/become-seller');
    await refreshProfile();
  }, [refreshProfile]);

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
        signOut,
        becomeSeller,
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
