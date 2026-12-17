'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { motion, useReducedMotion } from 'motion/react';
import {
  ArrowRight,
  ExternalLink,
  KeyRound,
  ShieldCheck,
  Store,
  UserCheck,
} from 'lucide-react';
import { Badge, Button, Card, EmptyState, Skeleton } from '@/components/ui';
import { Input } from '@/features/commerce/components/primitives';
import { ApiClientError, apiPatch, apiPost } from '@/lib/api-client';
import { useAuth } from '@/lib/auth-context';
import {
  canAccessAdminConsole,
  canAccessSellerStudio,
  formatAccountRoleLabel,
  validatePasswordChangeInput,
  validateProfileUpdateInput,
} from '@/lib/account-profile-helpers';

const HUB_LINKS = [
  {
    href: '/orders',
    title: 'Orders',
    body: 'Track deliveries, download digital purchases, cancel or request returns.',
  },
  {
    href: '/wishlist',
    title: 'Wishlist',
    body: 'Products you saved for later, synced across devices.',
  },
  {
    href: '/account/following',
    title: 'Following',
    body: 'Stores you follow — see their new arrivals and announcements first.',
  },
  {
    href: '/account/addresses',
    title: 'Addresses',
    body: 'Saved shipping addresses used at checkout.',
  },
  {
    href: '/account/quotes',
    title: 'Quotes',
    body: 'Wholesale quote requests you sent and the seller’s quoted prices.',
  },
  {
    href: '/account/notifications',
    title: 'Notifications',
    body: 'Order updates, seller chat replies, and store announcements.',
  },
];

export default function AccountPage() {
  const prefersReducedMotion = useReducedMotion();
  const { user, profile, ownedStores, loading, refreshProfile, updatePassword } = useAuth();
  const [mounted, setMounted] = useState(false);

  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [profileBusy, setProfileBusy] = useState(false);
  const [profileStatus, setProfileStatus] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [pwBusy, setPwBusy] = useState(false);
  const [pwStatus, setPwStatus] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);

  const [upgradeBusy, setUpgradeBusy] = useState(false);
  const [upgradeError, setUpgradeError] = useState<string | null>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (profile) {
      setFullName(profile.fullName ?? '');
      setPhone(profile.phone ?? '');
    }
  }, [profile]);

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    setProfileStatus(null);
    const check = validateProfileUpdateInput({ fullName, phone });
    if (!check.valid) {
      setProfileStatus({ tone: 'err', text: check.error ?? 'Invalid profile details.' });
      return;
    }

    setProfileBusy(true);
    try {
      await apiPatch('/me', {
        fullName: check.fullName,
        phone: check.phone,
      });
      await refreshProfile();
      setProfileStatus({ tone: 'ok', text: 'Profile updated cleanly.' });
    } catch (err) {
      const msg = err instanceof ApiClientError ? err.message : 'Could not save profile changes.';
      setProfileStatus({ tone: 'err', text: msg });
    } finally {
      setProfileBusy(false);
    }
  }

  async function handleUpdatePassword(e: React.FormEvent) {
    e.preventDefault();
    setPwStatus(null);
    const check = validatePasswordChangeInput({ newPassword, confirmPassword });
    if (!check.valid) {
      setPwStatus({ tone: 'err', text: check.error ?? 'Check your password and try again.' });
      return;
    }

    setPwBusy(true);
    try {
      const { error } = await updatePassword(newPassword);
      if (error) {
        setPwStatus({ tone: 'err', text: error });
        return;
      }
      setNewPassword('');
      setConfirmPassword('');
      setPwStatus({ tone: 'ok', text: 'Password updated cleanly.' });
    } finally {
      setPwBusy(false);
    }
  }

  async function handleBecomeSeller() {
    setUpgradeError(null);
    setUpgradeBusy(true);
    try {
      await apiPost('/me/become-seller');
      await refreshProfile();
    } catch (err) {
      const msg = err instanceof ApiClientError ? err.message : 'Could not activate seller account.';
      setUpgradeError(msg);
    } finally {
      setUpgradeBusy(false);
    }
  }

  if (!mounted || loading) {
    return (
      <div className="space-y-4 py-8">
        <Skeleton className="h-10 w-56" />
        <Skeleton className="h-44 w-full" />
        <Skeleton className="h-40 w-full" />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="mx-auto max-w-md py-14">
        <EmptyState
          title="Sign in to view your account"
          description="Your profile, password settings, orders, wishlist, and storefronts live here once you're signed in."
          action={
            <Link
              href="/login?next=/account"
              className="btn-motion inline-flex items-center rounded-lg bg-ink px-5 py-2.5 text-sm font-medium text-white hover:bg-ink-strong"
            >
              Sign in
            </Link>
          }
        />
      </div>
    );
  }

  const firstName = profile?.fullName?.split(' ')[0];
  const isSeller = canAccessSellerStudio(profile?.role);
  const isAdmin = canAccessAdminConsole(profile?.role);

  const motionSection = (delay: number) =>
    prefersReducedMotion
      ? {}
      : {
          initial: { opacity: 0, y: 12 },
          animate: { opacity: 1, y: 0 },
          transition: { duration: 0.28, delay, ease: [0.16, 1, 0.3, 1] as const },
        };

  return (
    <div className="space-y-8 py-8">
      <motion.header
        {...motionSection(0)}
        className="flex flex-col justify-between gap-4 border-b border-zinc-200 pb-6 sm:flex-row sm:items-end"
      >
        <div>
          <p className="text-xs font-medium tracking-wider text-zinc-500 uppercase">Account hub</p>
          <h1 className="mt-1 font-display text-3xl font-semibold tracking-tight text-zinc-950">
            {firstName ? `Welcome back, ${firstName}` : 'Your account'}
          </h1>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-zinc-600">
            <span>{profile?.email ?? user.email}</span>
            <span aria-hidden>·</span>
            <Badge tone={isAdmin ? 'red' : isSeller ? 'slate' : 'green'}>
              {formatAccountRoleLabel(profile?.role)}
            </Badge>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {isSeller && (
            <Link
              href="/seller"
              className="btn-motion inline-flex items-center gap-1.5 rounded-lg bg-ink px-4 py-2 text-sm font-medium text-white hover:bg-ink-strong"
            >
              Seller Studio
              <ArrowRight className="h-4 w-4" aria-hidden />
            </Link>
          )}
          {isAdmin && (
            <Link
              href="/admin"
              className="btn-motion inline-flex items-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-4 py-2 text-sm font-medium text-zinc-900 hover:border-ink"
            >
              <ShieldCheck className="h-4 w-4 text-accent" aria-hidden />
              Admin Console
            </Link>
          )}
        </div>
      </motion.header>

      <motion.div {...motionSection(0.05)} className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card className="p-6">
          <div className="flex items-center gap-2">
            <UserCheck className="h-4 w-4 text-accent" aria-hidden />
            <h2 className="text-base font-semibold text-zinc-950">Profile Details</h2>
          </div>
          <p className="mt-1 text-xs text-zinc-500">
            Used on order receipts, store messages, and checkout contact defaults.
          </p>
          <form onSubmit={(e) => void handleSaveProfile(e)} className="mt-4 space-y-4">
            <div>
              <label htmlFor="account-full-name" className="mb-1.5 block text-xs font-medium text-zinc-700">
                Full name
              </label>
              <Input
                id="account-full-name"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Your full name"
                required
                aria-invalid={profileStatus?.tone === 'err' && profileStatus.text.includes('name') ? true : undefined}
              />
            </div>
            <div>
              <label htmlFor="account-phone" className="mb-1.5 block text-xs font-medium text-zinc-700">
                Phone number (optional)
              </label>
              <Input
                id="account-phone"
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+1 555 010 9900"
                aria-invalid={profileStatus?.tone === 'err' && profileStatus.text.includes('Phone') ? true : undefined}
              />
            </div>
            {profileStatus && (
              <p
                role={profileStatus.tone === 'err' ? 'alert' : 'status'}
                className={`rounded-lg px-3 py-2 text-xs font-medium ${
                  profileStatus.tone === 'err'
                    ? 'bg-red-50 text-red-700'
                    : 'bg-emerald-50 text-emerald-800'
                }`}
              >
                {profileStatus.text}
              </p>
            )}
            <Button type="submit" disabled={profileBusy} className="w-full sm:w-auto">
              {profileBusy ? 'Saving…' : 'Save profile'}
            </Button>
          </form>
        </Card>

        <Card className="p-6">
          <div className="flex items-center gap-2">
            <KeyRound className="h-4 w-4 text-accent" aria-hidden />
            <h2 className="text-base font-semibold text-zinc-950">Security &amp; Password</h2>
          </div>
          <p className="mt-1 text-xs text-zinc-500">
            Set a new password directly in your signed-in session without waiting on email links.
          </p>
          <form onSubmit={(e) => void handleUpdatePassword(e)} className="mt-4 space-y-4">
            <div>
              <label htmlFor="new-password" className="mb-1.5 block text-xs font-medium text-zinc-700">
                New password
              </label>
              <Input
                id="new-password"
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Minimum 8 characters"
                autoComplete="new-password"
                aria-invalid={pwStatus?.tone === 'err' && pwStatus.text.includes('8 characters') ? true : undefined}
              />
            </div>
            <div>
              <label htmlFor="confirm-password" className="mb-1.5 block text-xs font-medium text-zinc-700">
                Confirm password
              </label>
              <Input
                id="confirm-password"
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter new password"
                autoComplete="new-password"
                aria-invalid={pwStatus?.tone === 'err' && pwStatus.text.includes('match') ? true : undefined}
              />
            </div>
            {pwStatus && (
              <p
                role={pwStatus.tone === 'err' ? 'alert' : 'status'}
                className={`rounded-lg px-3 py-2 text-xs font-medium ${
                  pwStatus.tone === 'err'
                    ? 'bg-red-50 text-red-700'
                    : 'bg-emerald-50 text-emerald-800'
                }`}
              >
                {pwStatus.text}
              </p>
            )}
            <Button type="submit" variant="secondary" disabled={pwBusy} className="w-full sm:w-auto">
              {pwBusy ? 'Updating…' : 'Update password'}
            </Button>
          </form>
        </Card>
      </motion.div>

      <motion.section {...motionSection(0.1)}>
        <h2 className="mb-3 text-sm font-semibold tracking-wider text-zinc-500 uppercase">
          Shopping &amp; Activity
        </h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {HUB_LINKS.map((l) => (
            <Link key={l.href} href={l.href} className="card-lift block">
              <Card className="h-full p-5">
                <h3 className="text-base font-semibold text-zinc-900">{l.title}</h3>
                <p className="mt-1.5 text-sm text-zinc-500">{l.body}</p>
                <p className="mt-3 inline-flex items-center gap-1 text-sm font-medium text-accent">
                  Open
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden />
                </p>
              </Card>
            </Link>
          ))}
        </div>
      </motion.section>

      <motion.section {...motionSection(0.15)} className="rounded-xl border border-zinc-200 bg-white p-6">
        {isSeller ? (
          <div>
            <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
              <div>
                <div className="flex items-center gap-2">
                  <Store className="h-4 w-4 text-accent" aria-hidden />
                  <h2 className="text-lg font-semibold text-zinc-950">Seller Studio &amp; Storefronts</h2>
                </div>
                <p className="mt-1 text-sm text-zinc-600">
                  Manage inventory, orders, visual storefront designs, and Store AI assistants.
                </p>
              </div>
              <Link
                href="/seller"
                className="btn-motion inline-flex items-center justify-center gap-1.5 rounded-lg bg-ink px-5 py-2.5 text-sm font-semibold text-white hover:bg-ink-strong whitespace-nowrap"
              >
                Open Seller Studio
                <ArrowRight className="h-4 w-4" aria-hidden />
              </Link>
            </div>

            {ownedStores.length > 0 ? (
              <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
                {ownedStores.map((store) => (
                  <div
                    key={store.id}
                    className="flex items-center justify-between gap-3 rounded-lg border border-zinc-200 bg-zinc-50/70 p-4"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-zinc-950">{store.name}</p>
                      <p className="truncate text-xs text-zinc-500">
                        /{store.slug} · {store.status}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <Link
                        href={`/store/${encodeURIComponent(store.slug)}`}
                        className="inline-flex items-center gap-1 rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-xs font-medium text-zinc-800 hover:border-ink"
                      >
                        Visit
                        <ExternalLink className="h-3 w-3" aria-hidden />
                      </Link>
                      <Link
                        href="/seller/editor"
                        className="inline-flex items-center rounded-lg bg-ink px-3 py-1.5 text-xs font-medium text-white hover:bg-ink-strong"
                      >
                        Edit
                      </Link>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="mt-4 text-xs text-zinc-500">
                No storefronts created yet. Open Seller Studio to launch your first store.
              </p>
            )}
          </div>
        ) : (
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
            <div>
              <h2 className="text-lg font-semibold text-zinc-950">Start selling on EasyShop AI</h2>
              <p className="mt-1 max-w-xl text-sm text-zinc-600">
                Upgrade your account in one click to unlock multi-store management, the visual website
                builder, and your own AI customer assistant.
              </p>
              {upgradeError && (
                <p role="alert" className="mt-2 text-xs font-medium text-red-600">
                  {upgradeError}
                </p>
              )}
            </div>
            <div className="flex shrink-0 flex-wrap gap-2">
              <Button onClick={() => void handleBecomeSeller()} disabled={upgradeBusy}>
                {upgradeBusy ? 'Activating…' : 'Become a seller'}
              </Button>
              <Link
                href="/sell"
                className="btn-motion inline-flex items-center rounded-lg border border-zinc-300 px-4 py-2 text-sm font-medium text-zinc-800 hover:border-ink"
              >
                Learn more
              </Link>
            </div>
          </div>
        )}
      </motion.section>
    </div>
  );
}
