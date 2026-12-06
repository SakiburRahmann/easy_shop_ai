'use client';

/**
 * Account hub: profile settings (PATCH /me), direct password rotation,
 * commerce navigation (orders, wishlist, following, addresses, notifications),
 * owned stores, and Seller Studio / Super Admin access.
 */
import { Badge, Button, Card, EmptyState, Skeleton } from '@/components/ui';
import { ApiClientError, apiPatch, apiPost } from '@/lib/api-client';
import {
  canAccessAdminConsole,
  canAccessSellerStudio,
  validatePasswordChangeInput,
  validateProfileUpdateInput,
} from '@/lib/account-profile-helpers';
import { useAuth } from '@/lib/auth-context';
import {
  ArrowRight,
  Bell,
  Eye,
  EyeOff,
  Heart,
  KeyRound,
  MapPin,
  Package,
  ShieldCheck,
  Store,
  UserCheck,
} from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';

const LINKS = [
  {
    href: '/orders',
    title: 'Orders',
    body: 'Track deliveries, download digital purchases, or request returns.',
    icon: Package,
  },
  {
    href: '/wishlist',
    title: 'Wishlist',
    body: 'Saved products synced across your devices.',
    icon: Heart,
  },
  {
    href: '/account/following',
    title: 'Following',
    body: 'Independent stores you follow and their latest arrivals.',
    icon: Store,
  },
  {
    href: '/account/addresses',
    title: 'Addresses',
    body: 'Saved shipping destinations used at checkout.',
    icon: MapPin,
  },
  {
    href: '/account/notifications',
    title: 'Notifications',
    body: 'Order status updates, store replies, and announcements.',
    icon: Bell,
  },
];

const INPUT_CLASS =
  'h-11 w-full rounded-md border border-[#dcdad2] bg-white px-3 text-sm text-[#141413] placeholder:text-stone-400 outline-none transition focus:border-[#141413] focus:ring-2 focus:ring-[#141413]/15';

export default function AccountPage() {
  const { user, profile, ownedStores, loading, updatePassword, refreshProfile } = useAuth();
  const [mounted, setMounted] = useState(false);

  // Profile editor state
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [profileBusy, setProfileBusy] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [profileNotice, setProfileNotice] = useState<string | null>(null);

  // Password change state
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPasswords, setShowPasswords] = useState(false);
  const [passwordBusy, setPasswordBusy] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [passwordNotice, setPasswordNotice] = useState<string | null>(null);

  // Become-seller upgrade state
  const [sellerBusy, setSellerBusy] = useState(false);
  const [sellerError, setSellerError] = useState<string | null>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (profile) {
      setFullName(profile.fullName ?? '');
      setPhone(profile.phone ?? '');
    }
  }, [profile]);

  async function saveProfile(e: React.FormEvent) {
    e.preventDefault();
    setProfileError(null);
    setProfileNotice(null);
    const validated = validateProfileUpdateInput({ fullName, phone });
    if (!validated.ok) {
      setProfileError(validated.error);
      return;
    }
    setProfileBusy(true);
    try {
      await apiPatch('/me', validated.payload);
      await refreshProfile();
      setProfileNotice('Profile details updated.');
    } catch (err) {
      setProfileError(
        err instanceof ApiClientError ? err.message : 'Unable to save profile changes right now.'
      );
    } finally {
      setProfileBusy(false);
    }
  }

  async function submitPasswordChange(e: React.FormEvent) {
    e.preventDefault();
    setPasswordError(null);
    setPasswordNotice(null);
    const validationError = validatePasswordChangeInput({ newPassword, confirmPassword });
    if (validationError) {
      setPasswordError(validationError);
      return;
    }
    setPasswordBusy(true);
    try {
      const { error } = await updatePassword(newPassword);
      if (error) {
        setPasswordError(error);
        return;
      }
      setNewPassword('');
      setConfirmPassword('');
      setPasswordNotice('Password updated. Your new password is active right away.');
    } finally {
      setPasswordBusy(false);
    }
  }

  async function enableSellerAccount() {
    setSellerError(null);
    setSellerBusy(true);
    try {
      await apiPost('/me/become-seller');
      await refreshProfile();
    } catch (err) {
      setSellerError(
        err instanceof ApiClientError ? err.message : 'Could not enable seller access right now.'
      );
    } finally {
      setSellerBusy(false);
    }
  }

  if (!mounted || loading) {
    return (
      <div className="space-y-4 py-8">
        <Skeleton className="h-10 w-56" />
        <Skeleton className="h-44 w-full" />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="mx-auto max-w-md py-14">
        <EmptyState
          icon={<UserCheck className="h-5 w-5" />}
          title="Sign in to manage your account"
          description="Your orders, saved items, profile settings, and storefronts appear here once signed in."
          action={
            <Link
              href="/login?next=/account"
              className="inline-flex h-10 items-center justify-center rounded-md bg-[#141413] px-5 text-sm font-medium text-white hover:bg-[#292826]"
            >
              Sign in
            </Link>
          }
        />
      </div>
    );
  }

  const isSeller = canAccessSellerStudio(profile?.role);
  const isAdmin = canAccessAdminConsole(profile?.role);
  const firstName = profile?.fullName?.trim().split(/\s+/)[0];

  return (
    <div className="space-y-8 py-6">
      <div className="border-b border-[#e4e2dc] pb-6">
        <p className="text-[11px] font-semibold tracking-[0.14em] text-[#14533C] uppercase">
          Account Overview
        </p>
        <div className="mt-2 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="font-display text-3xl font-medium tracking-tight text-[#141413]">
              {firstName ? `Welcome back, ${firstName}` : 'Your Account'}
            </h1>
            <div className="mt-1.5 flex flex-wrap items-center gap-2 text-sm text-stone-600">
              <span>{profile?.email ?? user.email}</span>
              {isAdmin && <Badge tone="red">Super Admin</Badge>}
              {profile?.role === 'seller' && <Badge tone="green">Seller</Badge>}
            </div>
          </div>
          {isSeller && (
            <Link
              href="/seller"
              className="inline-flex h-10 items-center gap-2 rounded-md bg-[#141413] px-4 text-sm font-medium text-white transition hover:bg-[#292826]"
            >
              Open Seller Studio
              <ArrowRight className="h-4 w-4" />
            </Link>
          )}
        </div>
      </div>

      {/* Buyer navigation cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {LINKS.map((l) => {
          const Icon = l.icon;
          return (
            <Link key={l.href} href={l.href} className="card-lift block">
              <Card className="flex h-full flex-col justify-between p-5">
                <div>
                  <div className="flex items-center justify-between">
                    <h2 className="text-base font-semibold text-[#141413]">{l.title}</h2>
                    <Icon className="h-4 w-4 text-stone-400" />
                  </div>
                  <p className="mt-1.5 text-sm leading-relaxed text-stone-600">{l.body}</p>
                </div>
                <p className="mt-4 inline-flex items-center gap-1 text-sm font-medium text-[#14533C]">
                  Manage <ArrowRight className="h-3.5 w-3.5" />
                </p>
              </Card>
            </Link>
          );
        })}
      </div>

      {/* Profile settings + Password rotation */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card className="p-6">
          <h2 className="font-display text-xl font-medium text-[#141413]">Profile Details</h2>
          <p className="mt-1 text-sm text-stone-600">
            Update the name and contact phone attached to your orders.
          </p>
          <form onSubmit={saveProfile} className="mt-5 space-y-4" noValidate>
            <div>
              <label htmlFor="accountFullName" className="mb-1.5 block text-sm font-medium text-[#141413]">
                Full name
              </label>
              <input
                id="accountFullName"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                required
                className={INPUT_CLASS}
                placeholder="Alex Chen"
              />
            </div>

            <div>
              <label htmlFor="accountPhone" className="mb-1.5 block text-sm font-medium text-[#141413]">
                Phone number <span className="font-normal text-stone-400">(optional)</span>
              </label>
              <input
                id="accountPhone"
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className={INPUT_CLASS}
                placeholder="+1 555 010 9900"
              />
            </div>

            {profileError && (
              <p className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">
                {profileError}
              </p>
            )}
            {profileNotice && (
              <p className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-[#14533C]" role="status">
                {profileNotice}
              </p>
            )}

            <Button type="submit" disabled={profileBusy}>
              {profileBusy ? 'Saving…' : 'Save profile'}
            </Button>
          </form>
        </Card>

        <Card className="p-6">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-xl font-medium text-[#141413]">Password & Security</h2>
              <p className="mt-1 text-sm text-stone-600">
                Change or rotate your password directly while signed in.
              </p>
            </div>
            <KeyRound className="h-5 w-5 text-stone-400" />
          </div>

          <form onSubmit={submitPasswordChange} className="mt-5 space-y-4" noValidate>
            <div>
              <label htmlFor="accountNewPassword" className="mb-1.5 block text-sm font-medium text-[#141413]">
                New password
              </label>
              <div className="relative">
                <input
                  id="accountNewPassword"
                  type={showPasswords ? 'text' : 'password'}
                  autoComplete="new-password"
                  required
                  minLength={8}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className={`${INPUT_CLASS} pr-10`}
                  placeholder="At least 8 characters"
                />
                <button
                  type="button"
                  onClick={() => setShowPasswords((prev) => !prev)}
                  className="absolute inset-y-0 right-0 flex w-10 items-center justify-center text-stone-400 hover:text-[#141413]"
                  aria-label={showPasswords ? 'Hide passwords' : 'Show passwords'}
                >
                  {showPasswords ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <div>
              <label htmlFor="accountConfirmPassword" className="mb-1.5 block text-sm font-medium text-[#141413]">
                Confirm new password
              </label>
              <input
                id="accountConfirmPassword"
                type={showPasswords ? 'text' : 'password'}
                autoComplete="new-password"
                required
                minLength={8}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className={INPUT_CLASS}
                placeholder="Repeat new password"
              />
            </div>

            {passwordError && (
              <p className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">
                {passwordError}
              </p>
            )}
            {passwordNotice && (
              <p className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-[#14533C]" role="status">
                {passwordNotice}
              </p>
            )}

            <Button type="submit" variant="secondary" disabled={passwordBusy}>
              {passwordBusy ? 'Updating…' : 'Update password'}
            </Button>
          </form>
        </Card>
      </div>

      {/* Owned Stores */}
      {ownedStores.length > 0 && (
        <section className="space-y-3">
          <h2 className="font-display text-xl font-medium text-[#141413]">Your Storefronts</h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {ownedStores.map((st) => (
              <Card key={st.id} className="flex items-center justify-between gap-3 p-4">
                <div className="min-w-0">
                  <p className="truncate font-semibold text-[#141413]">{st.name}</p>
                  <p className="mt-0.5 text-xs text-stone-500">/{st.slug}</p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <Link
                    href={`/store/${st.slug}`}
                    className="rounded-md border border-[#dcdad2] px-3 py-1.5 text-xs font-medium text-[#141413] hover:bg-stone-100"
                  >
                    Visit
                  </Link>
                  <Link
                    href="/seller"
                    className="rounded-md bg-[#141413] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#292826]"
                  >
                    Manage
                  </Link>
                </div>
              </Card>
            ))}
          </div>
        </section>
      )}

      {/* Seller onboarding or Studio banner + Admin Console */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {isSeller ? (
          <div className="rounded-lg border border-[#e4e2dc] bg-white p-6">
            <p className="text-[11px] font-semibold tracking-[0.14em] text-[#14533C] uppercase">
              Merchant Workspace
            </p>
            <h2 className="mt-1.5 font-display text-xl font-medium text-[#141413]">Seller Studio</h2>
            <p className="mt-1 text-sm text-stone-600">
              Manage your storefronts, product catalog, customer chats, and AI storefront design.
            </p>
            <Link
              href="/seller"
              className="mt-4 inline-flex h-10 items-center gap-2 rounded-md bg-[#141413] px-4 text-sm font-medium text-white hover:bg-[#292826]"
            >
              Open Seller Studio <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        ) : (
          <div className="rounded-lg border border-[#e4e2dc] bg-white p-6">
            <p className="text-[11px] font-semibold tracking-[0.14em] text-[#14533C] uppercase">
              Sell on EasyShop
            </p>
            <h2 className="mt-1.5 font-display text-xl font-medium text-[#141413]">Launch your storefront</h2>
            <p className="mt-1 text-sm text-stone-600">
              Enable seller tools to create stores, publish products, and receive automated storefront setup.
            </p>
            {sellerError && (
              <p className="mt-3 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">
                {sellerError}
              </p>
            )}
            <Button onClick={() => void enableSellerAccount()} disabled={sellerBusy} className="mt-4">
              {sellerBusy ? 'Enabling seller tools…' : 'Become a seller'}
            </Button>
          </div>
        )}

        {isAdmin && (
          <div className="rounded-lg border border-[#141413] bg-[#141413] p-6 text-white">
            <div className="flex items-center gap-2 text-stone-300">
              <ShieldCheck className="h-4 w-4 text-emerald-400" />
              <span className="text-[11px] font-semibold tracking-[0.14em] uppercase">Platform Governance</span>
            </div>
            <h2 className="mt-1.5 font-display text-xl font-medium text-white">Super Admin Console</h2>
            <p className="mt-1 text-sm text-stone-300">
              Review users, featured stores, payouts, and system operations across the marketplace.
            </p>
            <Link
              href="/admin"
              className="mt-4 inline-flex h-10 items-center gap-2 rounded-md bg-white px-4 text-sm font-medium text-[#141413] hover:bg-stone-100"
            >
              Open Admin Console <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        )}
      </div>
    </div>
  );
}
