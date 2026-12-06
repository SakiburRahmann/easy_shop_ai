'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  BarChart3,
  Bell,
  Bot,
  Box,
  CheckCircle2,
  Eye,
  EyeOff,
  ExternalLink,
  FileText,
  Globe,
  Home,
  Lock,
  MessageSquare,
  Paintbrush,
  Percent,
  Plus,
  ShoppingBag,
  Sparkles,
  Store as StoreIcon,
  TrendingUp,
  Users,
  X,
} from 'lucide-react';
import { createDefaultAst, type StoreDTO } from '@easyshop/shared';
import { useAuth } from '@/lib/auth-context';
import { isEmailExistsError, mapAuthError, normalizeAuthEmail, validateSignInInput, validateSignUpInput } from '@/lib/auth-utils';
import { buildDemoSellerBundle, DEMO_STORES, type DemoSellerBundle } from '@/lib/demo-studio-data';
import { formatMoneyCents, sellerApi } from '@/lib/studio-api';
import { CreateStoreWizard } from './CreateStoreWizard';
import {
  CustomersLeadsModule,
  DiscountsModule,
  MarketsShippingModule,
  OrdersModule,
  ProductsModule,
} from './SellerCommerceModules';
import {
  AgenticAiModule,
  AnalyticsModule,
  ChatsModule,
  ContentsModule,
  GrowthSeoModule,
  NotificationsModule,
  OnlineStoreModule,
} from './SellerGrowthAndAiModules';

export type SellerTab =
  | 'home'
  | 'orders'
  | 'products'
  | 'customers'
  | 'chats'
  | 'growth'
  | 'discounts'
  | 'contents'
  | 'analytics'
  | 'notifications'
  | 'markets'
  | 'agentic'
  | 'online-store';

const SIDEBAR_ITEMS: Array<{
  id: SellerTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'home', label: 'Home', icon: Home },
  { id: 'orders', label: 'Orders', icon: ShoppingBag },
  { id: 'products', label: 'Products', icon: Box },
  { id: 'customers', label: 'Customers & Leads', icon: Users },
  { id: 'chats', label: 'Chats & Handoff', icon: MessageSquare },
  { id: 'growth', label: 'Growth & SEO', icon: TrendingUp },
  { id: 'discounts', label: 'Discounts', icon: Percent },
  { id: 'contents', label: 'Contents', icon: FileText },
  { id: 'analytics', label: 'Analytics', icon: BarChart3 },
  { id: 'notifications', label: 'Notifications', icon: Bell },
  { id: 'markets', label: 'Markets & Shipping', icon: Globe },
  { id: 'agentic', label: 'Agentic AI', icon: Bot },
  { id: 'online-store', label: 'Online Store', icon: Paintbrush },
];

export function SellerStudioShell({
  initialStoreId,
  initialTab = 'home',
  demoMode = false,
}: {
  initialStoreId?: string;
  initialTab?: SellerTab;
  demoMode?: boolean;
}) {
  const { user, loading: authLoading, signIn, signUp, resetPassword } = useAuth();
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authName, setAuthName] = useState('');
  const [isSignup, setIsSignup] = useState(false);
  const [showAuthPassword, setShowAuthPassword] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const authInFlightRef = useRef(false);

  const [stores, setStores] = useState<StoreDTO[]>(demoMode ? DEMO_STORES : []);
  const [activeStoreId, setActiveStoreId] = useState<string>(
    initialStoreId || (demoMode ? DEMO_STORES[0]!.id : '')
  );
  const [activeTab, setActiveTab] = useState<SellerTab>(initialTab);
  const [bundle, setBundle] = useState<DemoSellerBundle | null>(
    demoMode ? buildDemoSellerBundle(initialStoreId || DEMO_STORES[0]!.id) : null
  );
  const [loadingStudio, setLoadingStudio] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [partialWarning, setPartialWarning] = useState<string | null>(null);
  const [wizardOpen, setWizardOpen] = useState(false);

  const isAuthenticated = Boolean(user || demoMode);
  const activeStore = stores.find((s) => s.id === activeStoreId) ?? stores[0] ?? null;

  const loadStoreBundle = useCallback(
    async (storeId: string) => {
      if (!storeId) return;
      if (demoMode && !user) {
        setBundle(buildDemoSellerBundle(storeId));
        return;
      }
      setLoadingStudio(true);
      setLoadError(null);
      setPartialWarning(null);
      try {
        const results = await Promise.allSettled([
          sellerApi.getOverview(storeId),
          sellerApi.getWebsite(storeId),
          sellerApi.listProducts(storeId),
          sellerApi.listCollections(storeId),
          sellerApi.listOrders(storeId),
          sellerApi.listReturns(storeId),
          sellerApi.listQuotes(storeId),
          sellerApi.listAbandonedCarts(storeId),
          sellerApi.getCustomersAndLeads(storeId),
          sellerApi.listChats(storeId),
          sellerApi.listDiscounts(storeId),
          sellerApi.getShipping(storeId),
          sellerApi.listContents(storeId),
          sellerApi.getAiConfig(storeId),
          sellerApi.getAnalytics(storeId),
          sellerApi.listNotifications(),
        ]);

        const failedSections: string[] = [];
        const take = <T,>(idx: number, label: string, fallback: T): T => {
          const r = results[idx];
          if (r && r.status === 'fulfilled') return r.value as T;
          failedSections.push(label);
          return fallback;
        };

        const overview = take(0, 'Overview', {
          kpis: {
            revenueCents: 0,
            ordersCount: 0,
            productsCount: 0,
            activeChatsCount: 0,
            escalatedChatsCount: 0,
            openLeadsCount: 0,
            liveVisitorsCount: 0,
          },
          checklist: [],
          recentOrders: [],
        });
        const fallbackAst = createDefaultAst({ storeName: 'Storefront', tagline: '' });
        const website = take(1, 'Website', {
          id: storeId,
          storeId,
          templateId: fallbackAst.templateId,
          draftAst: fallbackAst,
          publishedAst: fallbackAst,
          publishedAt: null,
          version: 1,
        });
        const products = take(2, 'Products', []);
        const collections = take(3, 'Collections', []);
        const orders = take(4, 'Orders', []);
        const returns = take(5, 'Returns', []);
        const quotes = take(6, 'Quotes', []);
        const abandonedCarts = take(7, 'Abandoned Carts', []);
        const custLeads = take(8, 'Customers & Leads', { customers: [], leads: [] });
        const chatList = take(9, 'Chats', [] as Awaited<ReturnType<typeof sellerApi.listChats>>);
        const discounts = take(10, 'Discounts', []);
        const shipping = take(11, 'Shipping', {
          name: 'Standard Shipping',
          region: 'GLOBAL',
          flatRateCents: 0,
          freeShippingThresholdCents: null,
          localPickupEnabled: false,
          estimatedDays: '3-5 business days',
          taxRateBps: 0,
        });
        const contents = take(12, 'Contents', []);
        const aiConfig = take(13, 'AI Config', {
          enabled: true,
          personaName: 'Store Concierge',
          tone: 'warm, helpful, concise',
          systemRules: '',
          faqs: [],
          capabilities: {
            checkStock: true,
            recommendProducts: true,
            checkOrderStatus: true,
            prepareCartActions: true,
          },
          autoEscalateOnUncertainty: true,
        });
        const analytics = take(14, 'Analytics', {
          liveVisitorsCount: 0,
          conversionRatePct: 0,
          revenueCents30d: 0,
          ordersCount30d: 0,
          funnel: { pageViews: 0, productViews: 0, addToCarts: 0, checkoutStarts: 0, ordersCompleted: 0 },
          timeseries: [],
          topProducts: [],
        });
        const notifications = take(15, 'Notifications', []);

        const chatResults = await Promise.allSettled(
          chatList.slice(0, 12).map((conv) => sellerApi.getChatMessages(storeId, conv.id))
        );
        const hydratedChats = chatResults
          .filter((r): r is PromiseFulfilledResult<Awaited<ReturnType<typeof sellerApi.getChatMessages>>> => r.status === 'fulfilled')
          .map((r) => r.value);

        if (failedSections.length === results.length) {
          const firstErr = results.find((r): r is PromiseRejectedResult => r.status === 'rejected');
          setLoadError(firstErr?.reason instanceof Error ? firstErr.reason.message : 'Unable to load Seller Dashboard');
        } else {
          if (failedSections.length > 0) {
            setPartialWarning(`Some feeds could not be loaded right now: ${failedSections.join(', ')}.`);
          }
          setBundle({
            overview,
            website,
            products,
            collections,
            orders,
            returns,
            quotes,
            abandonedCarts,
            customers: custLeads.customers,
            leads: custLeads.leads,
            chats: hydratedChats,
            discounts,
            shipping,
            contents,
            aiConfig,
            analytics,
            notifications,
          });
        }
      } catch (err) {
        setLoadError(err instanceof Error ? err.message : 'Unable to load Seller Dashboard');
      } finally {
        setLoadingStudio(false);
      }
    },
    [demoMode, user]
  );

  useEffect(() => {
    if (!isAuthenticated) return;
    if (demoMode && !user) {
      setStores(DEMO_STORES);
      const target = initialStoreId || DEMO_STORES[0]!.id;
      setActiveStoreId(target);
      void loadStoreBundle(target);
      return;
    }

    setLoadingStudio(true);
    sellerApi
      .listStores()
      .then((list) => {
        setStores(list);
        const chosen =
          list.find((s) => s.id === initialStoreId)?.id ?? list[0]?.id ?? '';
        setActiveStoreId(chosen);
        if (chosen) {
          return loadStoreBundle(chosen);
        }
        setLoadingStudio(false);
        return undefined;
      })
      .catch((err) => {
        setLoadError(err instanceof Error ? err.message : 'Could not list your stores');
        setLoadingStudio(false);
      });
  }, [isAuthenticated, demoMode, user, initialStoreId, loadStoreBundle]);

  const handleSelectStore = (storeId: string) => {
    setActiveStoreId(storeId);
    void loadStoreBundle(storeId);
  };

  const handleAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    if (authInFlightRef.current) return;
    setAuthError(null);
    setAuthNotice(null);

    const validationError = isSignup
      ? validateSignUpInput({
          email: authEmail,
          password: authPassword,
          fullName: authName,
          minNameLength: 2,
        })
      : validateSignInInput(authEmail, authPassword);
    if (validationError) {
      setAuthError(validationError);
      return;
    }

    authInFlightRef.current = true;
    setAuthBusy(true);
    try {
      const res = isSignup
        ? await signUp(authEmail, authPassword, authName)
        : await signIn(authEmail, authPassword);
      if (res.error) setAuthError(mapAuthError(res.error));
    } finally {
      authInFlightRef.current = false;
      setAuthBusy(false);
    }
  };

  const handleForgotPassword = async () => {
    if (authInFlightRef.current) return;
    const cleanEmail = normalizeAuthEmail(authEmail);
    if (!cleanEmail || !/^\S+@\S+\.\S+$/.test(cleanEmail)) {
      setAuthError('Enter your email address first, then click "Forgot password?".');
      return;
    }
    authInFlightRef.current = true;
    setAuthBusy(true);
    setAuthError(null);
    setAuthNotice(null);
    try {
      const res = await resetPassword(cleanEmail);
      if (res.error) {
        setAuthError(mapAuthError(res.error));
      } else {
        setAuthNotice(`If an account exists for ${cleanEmail}, a reset link has been sent.`);
      }
    } finally {
      authInFlightRef.current = false;
      setAuthBusy(false);
    }
  };

  if (authLoading && !demoMode) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-stone-50 text-xs text-stone-500">
        Verifying session...
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-stone-100 p-4">
        <div className="w-full max-w-md rounded-2xl border border-stone-200 bg-white p-8 shadow-sm space-y-6">
          <div className="space-y-2">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-stone-900 text-white">
              <Lock className="h-5 w-5" />
            </div>
            <h1 className="text-2xl font-semibold tracking-tight text-stone-900">
              EasyShop Seller Studio
            </h1>
            <p className="text-xs text-stone-600">
              Sign in to manage your storefronts, customize pages in the Visual Editor, and reply to escalated Store AI chats.
            </p>
          </div>

          <div className="flex rounded-xl border border-stone-200 p-1 text-xs font-medium">
            <button
              type="button"
              onClick={() => { setIsSignup(false); setAuthError(null); setAuthNotice(null); }}
              className={`flex-1 rounded-lg py-2 ${!isSignup ? 'bg-stone-900 text-white' : 'text-stone-600'}`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => { setIsSignup(true); setAuthError(null); setAuthNotice(null); }}
              className={`flex-1 rounded-lg py-2 ${isSignup ? 'bg-stone-900 text-white' : 'text-stone-600'}`}
            >
              Create Account
            </button>
          </div>

          <form onSubmit={handleAuth} className="space-y-3" noValidate>
            {isSignup ? (
              <input
                required
                autoComplete="name"
                value={authName}
                onChange={(e) => setAuthName(e.target.value)}
                placeholder="Merchant or full name"
                className="w-full rounded-xl border border-stone-300 px-3.5 py-2.5 text-sm outline-none focus:border-stone-900"
              />
            ) : null}
            <input
              required
              type="email"
              autoComplete="email"
              value={authEmail}
              onChange={(e) => setAuthEmail(e.target.value)}
              placeholder="Email address"
              className="w-full rounded-xl border border-stone-300 px-3.5 py-2.5 text-sm outline-none focus:border-stone-900"
            />
            <div className="relative">
              <input
                required
                type={showAuthPassword ? 'text' : 'password'}
                autoComplete={isSignup ? 'new-password' : 'current-password'}
                value={authPassword}
                onChange={(e) => setAuthPassword(e.target.value)}
                placeholder={isSignup ? 'Password (at least 8 characters)' : 'Password'}
                className="w-full rounded-xl border border-stone-300 pr-10 pl-3.5 py-2.5 text-sm outline-none focus:border-stone-900"
              />
              <button
                type="button"
                onClick={() => setShowAuthPassword((prev) => !prev)}
                className="absolute inset-y-0 right-0 flex w-10 items-center justify-center text-stone-400 hover:text-stone-700"
                aria-label={showAuthPassword ? 'Hide password' : 'Show password'}
              >
                {showAuthPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
            {authError ? (
              <div className="rounded-xl bg-rose-50 px-3 py-2 text-xs text-rose-700" role="alert">
                <p>{authError}</p>
                {isSignup && isEmailExistsError(authError) ? (
                  <button
                    type="button"
                    onClick={() => {
                      setIsSignup(false);
                      setAuthError(null);
                    }}
                    className="mt-1 font-semibold underline underline-offset-2"
                  >
                    Switch to Sign In →
                  </button>
                ) : null}
              </div>
            ) : null}
            {authNotice ? (
              <p className="rounded-xl bg-emerald-50 px-3 py-2 text-xs text-emerald-700">{authNotice}</p>
            ) : null}
            <button
              type="submit"
              disabled={authBusy}
              className="w-full rounded-xl bg-stone-950 py-3 text-sm font-semibold text-white hover:bg-stone-800 disabled:opacity-50 cursor-pointer"
            >
              {authBusy
                ? isSignup
                  ? 'Creating seller account…'
                  : 'Signing in…'
                : isSignup
                  ? 'Create Seller Account'
                  : 'Enter Seller Studio'}
            </button>
            {!isSignup ? (
              <div className="text-center">
                <button
                  type="button"
                  disabled={authBusy}
                  onClick={() => void handleForgotPassword()}
                  className="text-xs font-medium text-stone-500 hover:text-stone-900 disabled:opacity-50"
                >
                  Forgot password?
                </button>
              </div>
            ) : null}
          </form>

          <div className="border-t border-stone-100 pt-4 flex items-center justify-between text-xs">
            <a href="/" className="text-stone-500 hover:text-stone-900">
              Back to Marketplace
            </a>
            <a href="/seller?demo=1" className="font-semibold text-stone-900 underline">
              Explore Studio Preview
            </a>
          </div>
        </div>
      </div>
    );
  }

  const unreadCount = bundle?.notifications.filter((n) => !n.isRead).length ?? 0;

  return (
    <div className="flex min-h-screen bg-stone-50 text-stone-900">
      {/* Left Sidebar Navigation */}
      <aside className="hidden lg:flex w-64 shrink-0 flex-col border-r border-stone-200 bg-white">
        <div className="flex h-16 items-center gap-2.5 border-b border-stone-200 px-5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-stone-900 text-white">
            <StoreIcon className="h-4 w-4" />
          </div>
          <div>
            <div className="text-sm font-semibold">EasyShop Studio</div>
            <div className="text-[11px] text-stone-500">Multi-Shop Seller OS</div>
          </div>
        </div>

        <nav className="flex-1 overflow-y-auto p-3 space-y-0.5" aria-label="Seller modules">
          {SIDEBAR_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs font-medium transition-colors cursor-pointer ${
                  active ? 'bg-stone-900 text-white' : 'text-stone-600 hover:bg-stone-100 hover:text-stone-900'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{item.label}</span>
                </span>
                {item.id === 'notifications' && unreadCount > 0 ? (
                  <span
                    className={`rounded-md px-1.5 py-0.5 text-[10px] font-semibold tabular-nums ${
                      active ? 'bg-white text-stone-900' : 'bg-stone-900 text-white'
                    }`}
                  >
                    {unreadCount}
                  </span>
                ) : null}
              </button>
            );
          })}
        </nav>

        <div className="border-t border-stone-200 p-4 text-xs">
          <a href="/" className="text-stone-500 hover:text-stone-900">
            ← Return to Marketplace
          </a>
        </div>
      </aside>

      {/* Main Studio Shell */}
      <div className="flex flex-1 flex-col min-w-0">
        {/* Top 3-Zone Header with Store Switcher */}
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-2 sm:gap-4 border-b border-stone-200 bg-white px-3 sm:px-6">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1">
            {stores.length > 0 ? (
              <select
                aria-label="Switch active store"
                value={activeStore?.id ?? ''}
                onChange={(e) => handleSelectStore(e.target.value)}
                className="min-w-0 max-w-[155px] sm:max-w-[260px] truncate rounded-xl border border-stone-300 bg-stone-50 px-2.5 sm:px-3 py-1.5 text-xs font-semibold text-stone-900 outline-none"
              >
                {stores.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.slug})
                  </option>
                ))}
              </select>
            ) : null}

            <button
              type="button"
              onClick={() => setWizardOpen(true)}
              aria-label="Create Store"
              title="Create Store"
              className="inline-flex items-center gap-1.5 rounded-xl border border-stone-300 bg-white px-2.5 sm:px-3 py-1.5 text-xs font-semibold text-stone-800 hover:bg-stone-50 cursor-pointer shrink-0 whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Create Store</span>
            </button>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setActiveTab('notifications')}
              className="relative rounded-xl border border-stone-200 p-2 text-stone-700 hover:bg-stone-50 cursor-pointer shrink-0"
              aria-label="Notifications"
            >
              <Bell className="h-4 w-4" />
              {unreadCount > 0 ? (
                <span className="absolute -right-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full bg-rose-600 text-[10px] font-bold text-white">
                  {unreadCount}
                </span>
              ) : null}
            </button>

            {activeStore ? (
              <>
                <a
                  href={`/store/${activeStore.slug}${demoMode ? '?demo=1' : ''}`}
                  target="_blank"
                  rel="noreferrer"
                  className="hidden sm:inline-flex items-center gap-1.5 rounded-xl border border-stone-200 px-3 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-50 whitespace-nowrap"
                >
                  <span>Live Store</span>
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
                <a
                  href={`/seller/editor?storeId=${activeStore.id}${demoMode ? '&demo=1' : ''}`}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-stone-950 px-3 sm:px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-stone-800 whitespace-nowrap"
                >
                  <Paintbrush className="h-3.5 w-3.5" />
                  <span className="sm:hidden">Editor</span>
                  <span className="hidden sm:inline">Visual Editor</span>
                </a>
              </>
            ) : null}
          </div>
        </header>

        {/* Mobile Tab Selector Strip */}
        <div className="flex lg:hidden gap-1.5 overflow-x-auto border-b border-stone-200 bg-white px-4 py-2">
          {SIDEBAR_ITEMS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`shrink-0 rounded-lg px-2.5 py-1.5 text-xs font-medium ${
                activeTab === item.id ? 'bg-stone-900 text-white' : 'bg-stone-100 text-stone-600'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        {/* Workspace Content */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">
          {stores.length === 0 && !loadingStudio ? (
            <div className="mx-auto max-w-xl rounded-2xl border border-stone-200 bg-white p-10 text-center space-y-4">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-stone-900 text-white">
                <Sparkles className="h-6 w-6" />
              </div>
              <h2 className="text-2xl font-semibold text-stone-900">Launch Your First Storefront</h2>
              <p className="text-sm text-stone-600">
                Choose from 13 business verticals and 26 agency templates, customize every section and element with our Visual Storefront Editor, and unlock your built-in Store AI concierge.
              </p>
              <button
                type="button"
                onClick={() => setWizardOpen(true)}
                className="inline-flex items-center gap-2 rounded-xl bg-stone-950 px-6 py-3 text-sm font-semibold text-white hover:bg-stone-800 cursor-pointer"
              >
                <Plus className="h-4 w-4" />
                <span>Create First Storefront</span>
              </button>
            </div>
          ) : loadingStudio && !bundle ? (
            <div className="py-16 text-center text-xs text-stone-500">
              Loading {activeStore?.name ?? 'storefront'} workspace...
            </div>
          ) : loadError ? (
            <div className="rounded-2xl border border-rose-200 bg-rose-50 p-6 text-sm text-rose-800">
              {loadError}
            </div>
          ) : activeStore && bundle ? (
            <>
              {partialWarning ? (
                <div
                  role="alert"
                  className="mb-5 flex items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-900"
                >
                  <span>{partialWarning}</span>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => void loadStoreBundle(activeStore.id)}
                      className="rounded-lg border border-amber-300 bg-white px-2.5 py-1 font-medium hover:bg-amber-100 cursor-pointer"
                    >
                      Retry
                    </button>
                    <button
                      type="button"
                      onClick={() => setPartialWarning(null)}
                      aria-label="Dismiss warning"
                      className="text-amber-700 hover:text-amber-950 cursor-pointer"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ) : null}
              {activeTab === 'home' ? (
                <div className="space-y-6">
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <h1 className="text-2xl font-semibold text-stone-900">{activeStore.name} Overview</h1>
                      <p className="text-xs text-stone-500">{activeStore.tagline}</p>
                    </div>
                    <div className="inline-flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-medium text-emerald-900">
                      <Activity className="h-3.5 w-3.5 text-emerald-600" />
                      <span className="tabular-nums">{bundle.overview.kpis.liveVisitorsCount} Live Shoppers</span>
                    </div>
                  </div>

                  {/* KPI Strip */}
                  <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                    <KpiCard
                      label="Total Revenue"
                      value={formatMoneyCents(bundle.overview.kpis.revenueCents, activeStore.currency)}
                    />
                    <KpiCard label="Orders" value={String(bundle.overview.kpis.ordersCount)} />
                    <KpiCard label="Catalog Items" value={String(bundle.products.length)} />
                    <KpiCard
                      label="Escalated Chats / Leads"
                      value={`${bundle.overview.kpis.escalatedChatsCount} / ${bundle.leads.length}`}
                    />
                  </div>

                  <div className="grid gap-6 lg:grid-cols-12">
                    <div className="lg:col-span-5 rounded-2xl border border-stone-200 bg-white p-5 space-y-3">
                      <h2 className="text-sm font-semibold text-stone-900">Launch Checklist</h2>
                      <div className="space-y-2">
                        {bundle.overview.checklist.map((chk) => (
                          <button
                            key={chk.id}
                            type="button"
                            onClick={() => setActiveTab((chk.targetTab as SellerTab) || 'home')}
                            className="flex w-full items-center justify-between rounded-xl border border-stone-100 bg-stone-50 px-3.5 py-2.5 text-left text-xs hover:bg-stone-100 cursor-pointer"
                          >
                            <span className="flex items-center gap-2 font-medium text-stone-800">
                              <CheckCircle2
                                className={`h-4 w-4 ${chk.done ? 'text-emerald-600' : 'text-stone-300'}`}
                              />
                              <span>{chk.label}</span>
                            </span>
                            <span className="text-[11px] font-semibold text-stone-500">Open</span>
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="lg:col-span-7 rounded-2xl border border-stone-200 bg-white p-5 space-y-3">
                      <div className="flex items-center justify-between">
                        <h2 className="text-sm font-semibold text-stone-900">Recent Orders</h2>
                        <button
                          type="button"
                          onClick={() => setActiveTab('orders')}
                          className="text-xs font-medium text-stone-600 underline cursor-pointer"
                        >
                          View All
                        </button>
                      </div>
                      <div className="divide-y divide-stone-100">
                        {bundle.orders.slice(0, 4).map((ord) => (
                          <div key={ord.id} className="flex items-center justify-between py-2.5 text-xs">
                            <div>
                              <span className="font-mono font-semibold">{ord.orderNumber}</span>
                              <span className="ml-2 rounded bg-stone-100 px-2 py-0.5 capitalize text-stone-600">
                                {ord.status}
                              </span>
                            </div>
                            <span className="font-semibold tabular-nums">
                              {formatMoneyCents(ord.totalCents, activeStore.currency)}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              ) : null}

              {activeTab === 'orders' ? (
                <OrdersModule
                  key={activeStore.id}
                  store={activeStore}
                  orders={bundle.orders}
                  returns={bundle.returns}
                  quotes={bundle.quotes}
                  abandonedCarts={bundle.abandonedCarts}
                  demoMode={demoMode && !user}
                  onOrdersChange={(orders) => setBundle((prev) => (prev ? { ...prev, orders } : prev))}
                  onReturnsChange={(returns) => setBundle((prev) => (prev ? { ...prev, returns } : prev))}
                  onQuotesChange={(quotes) => setBundle((prev) => (prev ? { ...prev, quotes } : prev))}
                  onAbandonedChange={(abandonedCarts) => setBundle((prev) => (prev ? { ...prev, abandonedCarts } : prev))}
                />
              ) : null}

              {activeTab === 'products' ? (
                <ProductsModule
                  key={activeStore.id}
                  store={activeStore}
                  products={bundle.products}
                  collections={bundle.collections}
                  demoMode={demoMode && !user}
                  onProductsChange={(products) => setBundle((prev) => (prev ? { ...prev, products } : prev))}
                  onCollectionsChange={(collections) => setBundle((prev) => (prev ? { ...prev, collections } : prev))}
                />
              ) : null}

              {activeTab === 'customers' ? (
                <CustomersLeadsModule
                  key={activeStore.id}
                  store={activeStore}
                  customers={bundle.customers}
                  leads={bundle.leads}
                  demoMode={demoMode && !user}
                  onLeadsChange={(leads) => setBundle((prev) => (prev ? { ...prev, leads } : prev))}
                />
              ) : null}

              {activeTab === 'chats' ? (
                <ChatsModule
                  key={activeStore.id}
                  store={activeStore}
                  chats={bundle.chats}
                  demoMode={demoMode && !user}
                  onChatsChange={(chats) => setBundle((prev) => (prev ? { ...prev, chats } : prev))}
                />
              ) : null}

              {activeTab === 'growth' ? (
                <GrowthSeoModule
                  key={activeStore.id}
                  store={activeStore}
                  demoMode={demoMode && !user}
                  onStoreUpdate={(updated) =>
                    setStores((prev) => prev.map((s) => (s.id === updated.id ? updated : s)))
                  }
                />
              ) : null}

              {activeTab === 'discounts' ? (
                <DiscountsModule
                  key={activeStore.id}
                  store={activeStore}
                  discounts={bundle.discounts}
                  demoMode={demoMode && !user}
                  onDiscountsChange={(discounts) => setBundle((prev) => (prev ? { ...prev, discounts } : prev))}
                />
              ) : null}

              {activeTab === 'contents' ? (
                <ContentsModule
                  key={activeStore.id}
                  store={activeStore}
                  contents={bundle.contents}
                  demoMode={demoMode && !user}
                  onContentsChange={(contents) => setBundle((prev) => (prev ? { ...prev, contents } : prev))}
                />
              ) : null}

              {activeTab === 'analytics' ? (
                <AnalyticsModule key={activeStore.id} store={activeStore} analytics={bundle.analytics} />
              ) : null}

              {activeTab === 'notifications' ? (
                <NotificationsModule
                  key={activeStore.id}
                  notifications={bundle.notifications}
                  demoMode={demoMode && !user}
                  onNotificationsChange={(notifications) => setBundle((prev) => (prev ? { ...prev, notifications } : prev))}
                />
              ) : null}

              {activeTab === 'markets' ? (
                <MarketsShippingModule
                  key={activeStore.id}
                  store={activeStore}
                  shipping={bundle.shipping}
                  demoMode={demoMode && !user}
                  onShippingChange={(shipping) => setBundle((prev) => (prev ? { ...prev, shipping } : prev))}
                />
              ) : null}

              {activeTab === 'agentic' ? (
                <AgenticAiModule
                  key={activeStore.id}
                  store={activeStore}
                  aiConfig={bundle.aiConfig}
                  demoMode={demoMode && !user}
                  onAiConfigChange={(aiConfig) => setBundle((prev) => (prev ? { ...prev, aiConfig } : prev))}
                  onAstUpdatedFromAi={(draftAst) =>
                    setBundle((prev) => (prev ? { ...prev, website: { ...prev.website, draftAst } } : prev))
                  }
                  onProductCreatedFromAi={(prod) =>
                    setBundle((prev) =>
                      prev ? { ...prev, products: [prod, ...prev.products.filter((p) => p.id !== prod.id)] } : prev
                    )
                  }
                  onDiscountCreatedFromAi={(disc) =>
                    setBundle((prev) =>
                      prev ? { ...prev, discounts: [disc, ...prev.discounts.filter((d) => d.id !== disc.id)] } : prev
                    )
                  }
                />
              ) : null}

              {activeTab === 'online-store' ? (
                <OnlineStoreModule
                  key={activeStore.id}
                  store={activeStore}
                  website={bundle.website}
                  demoMode={demoMode && !user}
                  onWebsiteUpdated={(website) => setBundle((prev) => (prev ? { ...prev, website } : prev))}
                />
              ) : null}
            </>
          ) : null}
        </main>
      </div>

      <CreateStoreWizard
        isOpen={wizardOpen}
        onClose={() => setWizardOpen(false)}
        demoMode={demoMode && !user}
        onCreated={(newStore) => {
          setStores((prev) => [newStore, ...prev]);
          setActiveStoreId(newStore.id);
          void loadStoreBundle(newStore.id);
          setActiveTab('online-store');
        }}
      />
    </div>
  );
}

function KpiCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl border border-stone-200 bg-white p-5">
      <div className="text-xs font-medium text-stone-500">{label}</div>
      <div className="mt-1.5 text-2xl font-semibold tracking-tight tabular-nums text-stone-900">
        {value}
      </div>
    </div>
  );
}
