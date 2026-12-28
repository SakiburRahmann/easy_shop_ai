'use client';

import React, { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  ArrowLeft,
  ArrowRight,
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
  Menu,
  MessageSquare,
  Newspaper,
  Paintbrush,
  Percent,
  Plus,
  Search,
  Settings,
  ShoppingBag,
  Sparkles,
  Store as StoreIcon,
  TrendingUp,
  Users,
  X,
} from 'lucide-react';
import { createDefaultAst, type OrderDTO, type ProductDTO, type StoreDTO } from '@easyshop/shared';
import { useAuth } from '@/lib/auth-context';
import { Wordmark } from '../wordmark';
import {
  isEmailExistsError,
  mapAuthError,
  normalizeAuthEmail,
  validateSignInInput,
  validateSignUpInput,
} from '@/lib/auth-utils';
import { buildDemoSellerBundle, DEMO_STORES, type DemoSellerBundle } from '@/lib/demo-studio-data';
import { guardUnsavedNavigation } from '@/lib/unsaved-guard';
import { computeOrderPipeline } from '@/lib/seller-dashboard-helpers';
import {
  groupAbandonedCartRows,
  mergeUniqueById,
  sellerApi,
  type LoadMoreHandle,
  type QuoteRequestDTO,
  type StorePostDTO,
} from '@/lib/studio-api';
import { CreateStoreWizard } from './CreateStoreWizard';
import { SellerOverviewPanel } from './SellerOverviewPanel';

// RFC-004 bundle-budget follow-up (task dea4dc3f): the shell previously
// statically imported ~5.3k lines across the 13 non-home tab modules
// (SellerCommerceModules + SellerGrowthAndAiModules), so every seller route
// visit paid for all of them while only ONE tab renders at a time. Each is
// now a lazy chunk loaded on first tab activation, with the shell's own
// StudioSkeleton as the Suspense fallback. SellerOverviewPanel stays eager:
// it is the home tab's first paint (LCP) — do not move it behind Suspense.
const OrdersModule = lazy(() =>
  import('./SellerCommerceModules').then((m) => ({ default: m.OrdersModule })),
);
const ProductsModule = lazy(() =>
  import('./SellerCommerceModules').then((m) => ({ default: m.ProductsModule })),
);
const CustomersLeadsModule = lazy(() =>
  import('./SellerCommerceModules').then((m) => ({ default: m.CustomersLeadsModule })),
);
const DiscountsModule = lazy(() =>
  import('./SellerCommerceModules').then((m) => ({ default: m.DiscountsModule })),
);
const MarketsShippingModule = lazy(() =>
  import('./SellerCommerceModules').then((m) => ({ default: m.MarketsShippingModule })),
);
const StoreSettingsModule = lazy(() =>
  import('./SellerCommerceModules').then((m) => ({ default: m.StoreSettingsModule })),
);
const AgenticAiModule = lazy(() =>
  import('./SellerGrowthAndAiModules').then((m) => ({ default: m.AgenticAiModule })),
);
const AnalyticsModule = lazy(() =>
  import('./SellerGrowthAndAiModules').then((m) => ({ default: m.AnalyticsModule })),
);
const ChatsModule = lazy(() =>
  import('./SellerGrowthAndAiModules').then((m) => ({ default: m.ChatsModule })),
);
const ContentsModule = lazy(() =>
  import('./SellerGrowthAndAiModules').then((m) => ({ default: m.ContentsModule })),
);

const PostsModule = lazy(
  () =>
    import('./SellerGrowthAndAiModules').then((m) => ({ default: m.PostsModule })),
);
const GrowthSeoModule = lazy(() =>
  import('./SellerGrowthAndAiModules').then((m) => ({ default: m.GrowthSeoModule })),
);
const NotificationsModule = lazy(() =>
  import('./SellerGrowthAndAiModules').then((m) => ({ default: m.NotificationsModule })),
);
const OnlineStoreModule = lazy(() =>
  import('./SellerGrowthAndAiModules').then((m) => ({ default: m.OnlineStoreModule })),
);

export type SellerTab =
  | 'home'
  | 'orders'
  | 'products'
  | 'customers'
  | 'chats'
  | 'growth'
  | 'discounts'
  | 'contents'
  | 'posts'
  | 'analytics'
  | 'notifications'
  | 'markets'
  | 'settings'
  | 'agentic'
  | 'online-store';

interface SidebarItem {
  id: SellerTab;
  label: string;
  group: 'command' | 'growth' | 'channels';
  keywords: string;
  icon: React.ComponentType<{ className?: string }>;
}

const SIDEBAR_ITEMS: SidebarItem[] = [
  { id: 'home', label: 'Home', group: 'command', keywords: 'overview kpi revenue checklist', icon: Home },
  { id: 'orders', label: 'Orders', group: 'command', keywords: 'fulfillment shipping returns quotes', icon: ShoppingBag },
  { id: 'products', label: 'Products', group: 'command', keywords: 'catalog inventory collections variants', icon: Box },
  { id: 'customers', label: 'Customers & Leads', group: 'command', keywords: 'crm buyers inquiries', icon: Users },
  { id: 'chats', label: 'Chats & Handoff', group: 'command', keywords: 'support escalations messages', icon: MessageSquare },
  { id: 'analytics', label: 'Analytics', group: 'growth', keywords: 'funnel conversion metrics', icon: BarChart3 },
  { id: 'discounts', label: 'Discounts', group: 'growth', keywords: 'coupons promos codes', icon: Percent },
  { id: 'growth', label: 'Growth & SEO', group: 'growth', keywords: 'meta tags search visibility', icon: TrendingUp },
  { id: 'contents', label: 'Contents', group: 'growth', keywords: 'policies announcements media', icon: FileText },
  { id: 'posts', label: 'Blog Posts', group: 'growth', keywords: 'blog news articles posts publish draft', icon: Newspaper },
  { id: 'online-store', label: 'Online Store', group: 'channels', keywords: 'theme template storefront', icon: Paintbrush },
  { id: 'agentic', label: 'Agentic AI', group: 'channels', keywords: 'concierge persona rules faq', icon: Bot },
  { id: 'markets', label: 'Markets & Shipping', group: 'channels', keywords: 'tax shipping region delivery', icon: Globe },
  { id: 'settings', label: 'Store Settings', group: 'channels', keywords: 'settings preferences brand name tagline description category currency logo cover close store', icon: Settings },
  { id: 'notifications', label: 'Notifications', group: 'channels', keywords: 'alerts inbox activity', icon: Bell },
];

const SIDEBAR_GROUPS: Array<{ key: SidebarItem['group']; heading: string }> = [
  { key: 'command', heading: 'Commerce Command' },
  { key: 'growth', heading: 'Marketing & Insights' },
  { key: 'channels', heading: 'Channels & Operations' },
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
  const prefersReducedMotion = useReducedMotion();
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
    initialStoreId || (demoMode ? DEMO_STORES[0]!.id : ''),
  );
  const [activeTab, setActiveTab] = useState<SellerTab>(initialTab);
  const [bundle, setBundle] = useState<DemoSellerBundle | null>(
    demoMode ? buildDemoSellerBundle(initialStoreId || DEMO_STORES[0]!.id) : null,
  );
  const [loadingStudio, setLoadingStudio] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [partialWarning, setPartialWarning] = useState<string | null>(null);
  const [wizardOpen, setWizardOpen] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [jumpQuery, setJumpQuery] = useState('');
  const [jumpOpen, setJumpOpen] = useState(false);
  const jumpBoxRef = useRef<HTMLDivElement>(null);

  // Server-side list pagination (PRD §5.3-3): cursors for the "Load more"
  // continuation of each dashboard feed. Null cursor = no further pages.
  const [pageCursors, setPageCursors] = useState<{
    products: string | null;
    orders: string | null;
    quotes: string | null;
    abandoned: string | null;
    customers: string | null;
    leads: string | null;
    posts: string | null;
  }>({ products: null, orders: null, quotes: null, abandoned: null, customers: null, leads: null, posts: null });
  // Raw abandoned-cart rows are accumulated here (not in the bundle) so a cart
  // whose items span a page boundary still groups into a single card.
  // RFC-001 gate: only the setter is used — accumulation happens inside the updater.
  const [, setAbandonedRawRows] = useState<Array<Record<string, unknown> & { id: string }>>([]);
  const [loadingMoreKey, setLoadingMoreKey] = useState<
    'products' | 'orders' | 'quotes' | 'abandoned' | 'customers' | 'leads' | 'posts' | null
  >(null);
  // Unsaved-changes protection: the Products module reports
  // whether its form has drifted from its opening baseline; the shell uses
  // this to gate sidebar navigation and the store switcher.
  const [productFormDirty, setProductFormDirty] = useState(false);

  const isAuthenticated = Boolean(user || demoMode);
  const activeStore = stores.find((s) => s.id === activeStoreId) ?? stores[0] ?? null;

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (jumpBoxRef.current && !jumpBoxRef.current.contains(e.target as Node)) {
        setJumpOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const jumpMatches = useMemo(() => {
    const q = jumpQuery.trim().toLowerCase();
    if (!q) return SIDEBAR_ITEMS;
    return SIDEBAR_ITEMS.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        item.keywords.toLowerCase().includes(q),
    );
  }, [jumpQuery]);

  const loadStoreBundle = useCallback(
    async (storeId: string) => {
      if (!storeId) return;
      if (demoMode && !user) {
        setBundle(buildDemoSellerBundle(storeId));
        setAbandonedRawRows([]);
        setPageCursors({ products: null, orders: null, quotes: null, abandoned: null, customers: null, leads: null, posts: null });
        return;
      }
      setLoadingStudio(true);
      setLoadError(null);
      setPartialWarning(null);
      try {
        const results = await Promise.allSettled([
          sellerApi.getOverview(storeId),
          sellerApi.getWebsite(storeId),
          sellerApi.listProductsPage(storeId),
          sellerApi.listCollections(storeId),
          sellerApi.listOrdersPage(storeId),
          sellerApi.listReturns(storeId),
          sellerApi.listQuotesPage(storeId),
          sellerApi.listAbandonedCartsPage(storeId),
          sellerApi.getCustomersAndLeadsPage(storeId),
          sellerApi.listChats(storeId),
          sellerApi.listDiscounts(storeId),
          sellerApi.getShipping(storeId),
          sellerApi.listContents(storeId),
          sellerApi.listPostsPage(storeId),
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
        const productsPage = take(2, 'Products', { items: [] as ProductDTO[] | never[], nextCursor: null as string | null });
        const products = productsPage.items;
        const collections = take(3, 'Collections', []);
        const ordersPage = take(4, 'Orders', { items: [] as OrderDTO[] | never[], nextCursor: null as string | null });
        const orders = ordersPage.items;
        const returns = take(5, 'Returns', []);
        const quotesPage = take(6, 'Quotes', { items: [] as QuoteRequestDTO[] | never[], nextCursor: null as string | null });
        const quotes = quotesPage.items;
        const abandonedPage = take(7, 'Abandoned Carts', { items: [] as Array<Record<string, unknown> & { id: string }>, nextCursor: null as string | null });
        const abandonedCarts = groupAbandonedCartRows(abandonedPage.items as Parameters<typeof groupAbandonedCartRows>[0]);
        const custLeadsPage = take(8, 'Customers & Leads', {
          customers: { items: [] as never[], nextCursor: null as string | null },
          leads: { items: [] as never[], nextCursor: null as string | null },
        });
        const custLeads = { customers: custLeadsPage.customers.items, leads: custLeadsPage.leads.items };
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
        const postsPage = take(13, 'Blog Posts', { items: [] as StorePostDTO[] | never[], nextCursor: null as string | null });
        const posts = postsPage.items;
        const aiConfig = take(14, 'AI Config', {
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
        const analytics = take(15, 'Analytics', {
          liveVisitorsCount: 0,
          conversionRatePct: 0,
          revenueCents30d: 0,
          ordersCount30d: 0,
          funnel: { pageViews: 0, productViews: 0, addToCarts: 0, checkoutStarts: 0, ordersCompleted: 0 },
          chatMetrics: { totalConversations: 0, aiHandled: 0, humanOrEscalated: 0 },
          timeseries: [],
          topProducts: [],
        });
        const notifications = take(16, 'Notifications', []);

        const chatResults = await Promise.allSettled(
          chatList.slice(0, 12).map((conv) => sellerApi.getChatMessages(storeId, conv.id)),
        );
        const hydratedChats = chatResults
          .filter(
            (r): r is PromiseFulfilledResult<Awaited<ReturnType<typeof sellerApi.getChatMessages>>> =>
              r.status === 'fulfilled',
          )
          .map((r) => r.value);

        if (failedSections.length === results.length) {
          const firstErr = results.find((r): r is PromiseRejectedResult => r.status === 'rejected');
          setLoadError(
            firstErr?.reason instanceof Error ? firstErr.reason.message : 'Unable to load Seller Dashboard',
          );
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
            posts,
            aiConfig,
            analytics,
            notifications,
          });
          setAbandonedRawRows(abandonedPage.items);
          setPageCursors({
            products: productsPage.nextCursor,
            orders: ordersPage.nextCursor,
            quotes: quotesPage.nextCursor,
            abandoned: abandonedPage.nextCursor,
            customers: custLeadsPage.customers.nextCursor,
            leads: custLeadsPage.leads.nextCursor,
            posts: postsPage.nextCursor,
          });
        }
      } catch (err) {
        setLoadError(err instanceof Error ? err.message : 'Unable to load Seller Dashboard');
      } finally {
        setLoadingStudio(false);
      }
    },
    [demoMode, user],
  );

  /** Fetch the next page of a paginated dashboard feed and append it. */
  const loadMoreFeed = useCallback(
    async (kind: 'products' | 'orders' | 'quotes' | 'abandoned' | 'customers' | 'leads' | 'posts') => {
      if (!activeStoreId || (demoMode && !user)) return;
      const cursor = pageCursors[kind];
      if (!cursor || loadingMoreKey) return;
      const storeId = activeStoreId;
      setLoadingMoreKey(kind);
      try {
        if (kind === 'products') {
          const page = await sellerApi.listProductsPage(storeId, cursor);
          setBundle((prev) =>
            prev ? { ...prev, products: mergeUniqueById(prev.products, page.items) } : prev,
          );
          setPageCursors((prev) => ({ ...prev, products: page.nextCursor }));
        } else if (kind === 'orders') {
          const page = await sellerApi.listOrdersPage(storeId, cursor);
          setBundle((prev) =>
            prev ? { ...prev, orders: mergeUniqueById(prev.orders, page.items) } : prev,
          );
          setPageCursors((prev) => ({ ...prev, orders: page.nextCursor }));
        } else if (kind === 'quotes') {
          const page = await sellerApi.listQuotesPage(storeId, cursor);
          setBundle((prev) =>
            prev ? { ...prev, quotes: mergeUniqueById(prev.quotes, page.items) } : prev,
          );
          setPageCursors((prev) => ({ ...prev, quotes: page.nextCursor }));
        } else if (kind === 'posts') {
          const page = await sellerApi.listPostsPage(storeId, cursor);
          setBundle((prev) =>
            prev ? { ...prev, posts: mergeUniqueById(prev.posts, page.items) } : prev,
          );
          setPageCursors((prev) => ({ ...prev, posts: page.nextCursor }));
        } else if (kind === 'abandoned') {
          const page = await sellerApi.listAbandonedCartsPage(storeId, cursor);
          setAbandonedRawRows((prev) => {
            const rows = mergeUniqueById(
              prev,
              page.items as Array<Record<string, unknown> & { id: string }>,
            );
            setBundle((b) => (b ? { ...b, abandonedCarts: groupAbandonedCartRows(rows) } : b));
            return rows;
          });
          setPageCursors((prev) => ({ ...prev, abandoned: page.nextCursor }));
        } else if (kind === 'customers') {
          const page = await sellerApi.getCustomersAndLeadsPage(storeId, { customersCursor: cursor });
          setBundle((prev) =>
            prev
              ? { ...prev, customers: mergeUniqueById(prev.customers, page.customers.items) }
              : prev,
          );
          setPageCursors((prev) => ({ ...prev, customers: page.customers.nextCursor }));
        } else {
          const page = await sellerApi.getCustomersAndLeadsPage(storeId, { leadsCursor: cursor });
          setBundle((prev) =>
            prev ? { ...prev, leads: mergeUniqueById(prev.leads, page.leads.items) } : prev,
          );
          setPageCursors((prev) => ({ ...prev, leads: page.leads.nextCursor }));
        }
      } catch (err) {
        setPartialWarning(
          err instanceof Error
            ? `Could not load more (${err.message}). Try again shortly.`
            : 'Could not load more right now.',
        );
      } finally {
        setLoadingMoreKey(null);
      }
    },
    [activeStoreId, demoMode, user, pageCursors, loadingMoreKey],
  );

  const makeLoadMoreHandle = useCallback(
    (kind: 'products' | 'orders' | 'quotes' | 'abandoned' | 'customers' | 'leads' | 'posts'): LoadMoreHandle => ({
      available: pageCursors[kind] !== null,
      loading: loadingMoreKey === kind,
      onLoadMore: () => void loadMoreFeed(kind),
    }),
    [pageCursors, loadingMoreKey, loadMoreFeed],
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
        const chosen = list.find((s) => s.id === initialStoreId)?.id ?? list[0]?.id ?? '';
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
    // Unsaved-changes guard: switching stores remounts the
    // dashboard bundle (key={activeStore.id}-...) and silently destroys any
    // in-progress product form. Ask before discarding.
    if (
      !guardUnsavedNavigation(productFormDirty, () =>
        window.confirm(
          'You have unsaved product changes. Switching stores discards them. Switch anyway?',
        ),
      )
    ) {
      return;
    }
    setActiveStoreId(storeId);
    void loadStoreBundle(storeId);
  };

  const selectTab = (tab: SellerTab) => {
    // Unsaved-changes guard: tab content is conditionally
    // rendered, so leaving the Products tab unmounts the module and drops
    // the open product form. Ask before discarding.
    if (
      tab !== activeTab &&
      !guardUnsavedNavigation(productFormDirty, () =>
        window.confirm(
          'You have unsaved product changes. Leaving this tab discards them. Leave anyway?',
        ),
      )
    ) {
      return;
    }
    setActiveTab(tab);
    setMobileNavOpen(false);
    setJumpOpen(false);
    setJumpQuery('');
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
    if (!cleanEmail || !cleanEmail.includes('@')) {
      setAuthError('Enter your email address first, then click Forgot password.');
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
      <div className="flex min-h-screen items-center justify-center bg-mist p-6">
        <div className="w-full max-w-sm rounded-[28px] border border-line bg-paper p-6 text-center space-y-3">
          <div className="mx-auto h-7 w-7 animate-spin rounded-full border-2 border-line border-t-pine" />
          <p className="text-sm text-muted">Checking your seller session…</p>
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <div className="min-h-screen bg-mist grid lg:grid-cols-12">
        {/* Merchant story panel */}
        <div className="bg-dots-light relative hidden flex-col justify-between overflow-hidden bg-pine p-10 text-paper lg:col-span-5 lg:flex lg:p-12">
          <div className="flex items-center justify-between">
            <a href="/" aria-label="EasyShop AI home">
              <Wordmark tone="light" />
            </a>
            <span className="rounded-full border border-white/15 px-4 py-1.5 text-xs text-paper/80">
              Seller Studio
            </span>
          </div>

          <div className="max-w-md space-y-5">
            <h1 className="font-display text-[46px] leading-[0.98] font-semibold tracking-[-0.03em] text-paper [text-wrap:balance]">
              Run every storefront from <em className="font-normal text-butter italic">one place.</em>
            </h1>
            <p className="text-[15px] leading-relaxed text-paper/70">
              Manage orders, catalog, page layouts, discounts and your Store AI from one workspace.
            </p>
            <ul className="space-y-3 pt-2 text-sm text-paper/80">
              {[
                'Switch between stores with separate themes, catalogs and analytics',
                'Edit every storefront section in the visual editor',
                'Answer buyers with Store AI and take over chats yourself',
              ].map((bullet) => (
                <li key={bullet} className="flex items-start gap-2.5">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-butter" aria-hidden />
                  <span>{bullet}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="flex items-center justify-between border-t border-white/10 pt-6 text-sm text-paper/60">
            <a href="/" className="inline-flex items-center gap-1.5 hover:text-paper">
              <ArrowLeft className="h-4 w-4" aria-hidden />
              <span>Back to Marketplace</span>
            </a>
            <a href="/seller?demo=1" className="font-medium text-butter underline-offset-4 hover:underline">
              Try the demo
            </a>
          </div>
        </div>

        {/* Auth form */}
        <div className="flex items-center justify-center p-5 sm:p-8 lg:col-span-7">
          <div className="w-full max-w-[420px] space-y-6 rounded-[36px] border border-line bg-paper p-7 shadow-lift sm:p-9">
            <div className="space-y-2">
              <h2 className="font-display text-[32px] leading-tight font-semibold tracking-[-0.02em] text-ink">
                Seller Studio
              </h2>
              <p className="text-sm leading-relaxed text-muted">
                Sign in to manage your storefronts, edit pages and reply to Store AI chats.
              </p>
            </div>

            <div className="flex rounded-full border border-line bg-mist p-1 text-sm font-medium">
              <button
                type="button"
                onClick={() => {
                  setIsSignup(false);
                  setAuthError(null);
                  setAuthNotice(null);
                }}
                className={`flex-1 cursor-pointer rounded-full py-2 transition ${
                  !isSignup ? 'bg-ink text-paper' : 'text-muted hover:text-ink'
                }`}
              >
                Sign in
              </button>
              <button
                type="button"
                onClick={() => {
                  setIsSignup(true);
                  setAuthError(null);
                  setAuthNotice(null);
                }}
                className={`flex-1 cursor-pointer rounded-full py-2 transition ${
                  isSignup ? 'bg-ink text-paper' : 'text-muted hover:text-ink'
                }`}
              >
                Create account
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
                  className="w-full rounded-full border border-line-strong bg-paper px-4 py-3 text-sm text-ink outline-none transition-colors placeholder:text-muted/70 focus:border-ink focus:ring-2 focus:ring-ink/10"
                />
              ) : null}
              <input
                required
                type="email"
                autoComplete="email"
                value={authEmail}
                onChange={(e) => setAuthEmail(e.target.value)}
                placeholder="Email address"
                className="w-full rounded-full border border-line-strong bg-paper px-4 py-3 text-sm text-ink outline-none transition-colors placeholder:text-muted/70 focus:border-ink focus:ring-2 focus:ring-ink/10"
              />
              <div className="relative">
                <input
                  required
                  type={showAuthPassword ? 'text' : 'password'}
                  autoComplete={isSignup ? 'new-password' : 'current-password'}
                  value={authPassword}
                  onChange={(e) => setAuthPassword(e.target.value)}
                  placeholder={isSignup ? 'Password (at least 8 characters)' : 'Password'}
                  className="w-full rounded-full border border-line-strong bg-paper py-3 pr-11 pl-4 text-sm text-ink outline-none transition-colors placeholder:text-muted/70 focus:border-ink focus:ring-2 focus:ring-ink/10"
                />
                <button
                  type="button"
                  onClick={() => setShowAuthPassword((prev) => !prev)}
                  className="absolute inset-y-0 right-0 flex w-10 items-center justify-center text-muted hover:text-ink cursor-pointer"
                  aria-label={showAuthPassword ? 'Hide password' : 'Show password'}
                >
                  {showAuthPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              {authError ? (
                <div className="rounded-2xl border border-ember-border bg-ember-soft px-4 py-3 text-xs text-ember-strong" role="alert">
                  <p>{authError}</p>
                  {isSignup && isEmailExistsError(authError) ? (
                    <button
                      type="button"
                      onClick={() => {
                        setIsSignup(false);
                        setAuthError(null);
                      }}
                      className="mt-1 font-semibold underline underline-offset-2 cursor-pointer"
                    >
                      Switch to sign in
                    </button>
                  ) : null}
                </div>
              ) : null}
              {authNotice ? (
                <p className="rounded-2xl border border-line bg-mist px-4 py-3 text-xs text-ink">
                  {authNotice}
                </p>
              ) : null}
              <button
                type="submit"
                disabled={authBusy}
                className="btn-motion w-full cursor-pointer rounded-full bg-ink py-3.5 text-sm font-semibold text-paper transition hover:bg-ember disabled:opacity-50"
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
                    className="text-sm font-medium text-muted hover:text-ink disabled:opacity-50 cursor-pointer"
                  >
                    Forgot password?
                  </button>
                </div>
              ) : null}
            </form>

            <div className="border-t border-line pt-4 flex items-center justify-between text-sm">
              <a href="/" className="text-muted hover:text-ink">
                Back to Marketplace
              </a>
              <a href="/seller?demo=1" className="font-semibold text-ember hover:underline">
                Explore Studio preview
              </a>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const unreadCount = bundle?.notifications.filter((n) => !n.isRead).length ?? 0;
  const orderAttentionCount = bundle
    ? computeOrderPipeline(
        bundle.orders,
        bundle.returns,
        bundle.quotes,
        bundle.abandonedCarts,
      ).needsAttention
    : 0;
  const escalatedChatsCount = bundle?.overview.kpis.escalatedChatsCount ?? 0;

  const getBadgeForTab = (tab: SellerTab): number => {
    if (tab === 'notifications') return unreadCount;
    if (tab === 'orders') return orderAttentionCount;
    if (tab === 'chats') return escalatedChatsCount;
    return 0;
  };

  const renderSidebarNav = () => (
    <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5" aria-label="Seller modules">
      {SIDEBAR_GROUPS.map((group) => {
        const items = SIDEBAR_ITEMS.filter((it) => it.group === group.key);
        return (
          <div key={group.key} className="space-y-1">
            <div className="px-3 pb-1 text-[11px] font-semibold text-white/50">
              {group.heading}
            </div>
            {items.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              const badgeCount = getBadgeForTab(item.id);
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => selectTab(item.id)}
                  className={`relative flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-[13px] font-medium transition-colors cursor-pointer ${
                    active
                      ? 'text-white'
                      : 'text-white/65 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  {active ? (
                    <span className="absolute inset-0 rounded-lg bg-white/10 ring-1 ring-white/15" />
                  ) : null}
                  <span className="relative z-10 flex items-center gap-2.5">
                    <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-white' : 'text-white/55'}`} aria-hidden />
                    <span>{item.label}</span>
                  </span>
                  {badgeCount > 0 ? (
                    <span
                      className={`relative z-10 rounded px-1.5 py-0.5 text-[10px] font-semibold tabular-nums ${
                        active
                          ? 'bg-white text-pine'
                          : item.id === 'notifications'
                            ? 'bg-ember text-white'
                            : 'bg-white/15 text-white'
                      }`}
                    >
                      {badgeCount}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>
        );
      })}
    </nav>
  );

  return (
    <div className="flex min-h-screen bg-mist text-ink">
      {/* Desktop Merchant Sidebar */}
      <aside className="hidden lg:flex w-64 shrink-0 flex-col bg-pine text-white/80 border-r border-pine-strong">
        <div className="flex h-[72px] items-center justify-between border-b border-white/10 px-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white/10 text-white">
              <StoreIcon className="h-4 w-4" aria-hidden />
            </div>
            <div className="min-w-0">
              <div className="truncate font-display text-[22px] leading-none text-white">EasyShop Studio</div>
              <div className="mt-1 text-[11px] text-white/55">
                {demoMode ? 'Interactive demo mode' : 'Multi-shop seller workspace'}
              </div>
            </div>
          </div>
        </div>

        {renderSidebarNav()}

        <div className="border-t border-white/10 p-4 text-xs">
          <a
            href="/"
            className="inline-flex items-center gap-1.5 text-white/65 transition hover:text-white"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden />
            <span>Return to Marketplace</span>
          </a>
        </div>
      </aside>

      {/* Mobile Slide-Over Sidebar Drawer */}
      <AnimatePresence>
        {mobileNavOpen ? (
          <div className="fixed inset-0 z-50 lg:hidden">
            <motion.div
              initial={prefersReducedMotion ? false : { opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setMobileNavOpen(false)}
              className="fixed inset-0 bg-black/50"
            />
            <motion.aside
              initial={prefersReducedMotion ? false : { x: -264 }}
              animate={{ x: 0 }}
              exit={{ x: -264 }}
              transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
              className="fixed inset-y-0 left-0 flex w-64 flex-col bg-pine text-white/80 shadow-2xl"
            >
              <div className="flex h-[72px] items-center justify-between border-b border-white/10 px-4">
                <span className="font-display text-[22px] leading-none text-white">EasyShop Studio</span>
                <button
                  type="button"
                  onClick={() => setMobileNavOpen(false)}
                  aria-label="Close navigation menu"
                  className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-white cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              {renderSidebarNav()}
              <div className="border-t border-white/10 p-4 text-xs">
                <a href="/" className="text-white/65 hover:text-white">
                  Return to marketplace
                </a>
              </div>
            </motion.aside>
          </div>
        ) : null}
      </AnimatePresence>

      {/* Main Studio Shell */}
      <div className="flex flex-1 flex-col min-w-0 overflow-x-clip">
        {/* Top Command Bar */}
        <header className="sticky top-0 z-20 flex h-[72px] items-center justify-between gap-2 sm:gap-4 border-b border-line bg-paper px-3 sm:px-6">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open studio navigation"
              className="lg:hidden rounded-lg border border-line p-2 text-ink hover:bg-mist cursor-pointer shrink-0"
            >
              <Menu className="h-4 w-4" />
            </button>

            {stores.length > 0 ? (
              <select
                aria-label="Switch active store"
                value={activeStore?.id ?? ''}
                onChange={(e) => handleSelectStore(e.target.value)}
                className="min-w-0 max-w-[155px] sm:max-w-[240px] truncate rounded-lg border border-line-strong bg-paper px-2.5 sm:px-3 py-1.5 text-xs font-semibold text-ink outline-none focus:border-pine"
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
              className="inline-flex items-center gap-1.5 rounded-lg border border-line-strong bg-paper px-2.5 sm:px-3 py-1.5 text-xs font-semibold text-ink transition hover:bg-mist cursor-pointer shrink-0 whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden />
              <span className="hidden sm:inline">Create Store</span>
            </button>

            {/* Quick-Jump Command Filter */}
            <div ref={jumpBoxRef} className="relative hidden md:block flex-1 max-w-xs">
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400" aria-hidden />
                <input
                  type="search"
                  value={jumpQuery}
                  onFocus={() => setJumpOpen(true)}
                  onChange={(e) => {
                    setJumpQuery(e.target.value);
                    setJumpOpen(true);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && jumpMatches[0]) {
                      e.preventDefault();
                      selectTab(jumpMatches[0].id);
                    } else if (e.key === 'Escape') {
                      setJumpOpen(false);
                    }
                  }}
                  aria-label="Jump to studio module"
                  placeholder="Jump to orders, products, AI…"
                  className="w-full rounded-lg border border-line bg-mist pl-8 pr-3 py-1.5 text-xs text-ink placeholder:text-muted outline-none focus:border-pine focus:bg-paper"
                />
              </div>
              {jumpOpen ? (
                <div className="absolute left-0 right-0 top-full mt-1.5 max-h-64 overflow-y-auto rounded-xl border border-line bg-paper p-1.5 shadow-lg z-30">
                  {jumpMatches.length === 0 ? (
                    <div className="px-3 py-2 text-xs text-zinc-500">No matching modules</div>
                  ) : (
                    jumpMatches.map((item) => {
                      const Icon = item.icon;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => selectTab(item.id)}
                          className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-xs text-zinc-700 hover:bg-zinc-100 hover:text-zinc-950 cursor-pointer"
                        >
                          <span className="flex items-center gap-2 font-medium">
                            <Icon className="h-3.5 w-3.5 text-zinc-500" aria-hidden />
                            <span>{item.label}</span>
                          </span>
                          <ArrowRight className="h-3 w-3 text-muted" aria-hidden />
                        </button>
                      );
                    })
                  )}
                </div>
              ) : null}
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={() => selectTab('notifications')}
                                className="relative rounded-lg border border-line p-2 text-ink transition hover:bg-mist cursor-pointer shrink-0"
                  aria-label="Notifications"
            >
              <Bell className="h-4 w-4" aria-hidden />
              {unreadCount > 0 ? (
                <span className="absolute -right-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full bg-ember text-[10px] font-bold text-white tabular-nums">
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
                  className="hidden sm:inline-flex items-center gap-1.5 rounded-lg border border-line px-3 py-1.5 text-xs font-medium text-ink transition hover:bg-mist whitespace-nowrap"
                >
                  <span>Live Store</span>
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden />
                </a>
                <a
                  href={`/seller/editor?storeId=${activeStore.id}${demoMode ? '&demo=1' : ''}`}
                  className="btn-motion inline-flex items-center gap-1.5 rounded-lg bg-pine px-3 sm:px-3.5 py-2 text-xs font-semibold text-white hover:bg-pine-strong whitespace-nowrap"
                >
                  <Paintbrush className="h-3.5 w-3.5" aria-hidden />
                  <span className="sm:hidden">Editor</span>
                  <span className="hidden sm:inline">Visual Editor</span>
                </a>
              </>
            ) : null}
          </div>
        </header>

        {/* Mobile Tab Selector Strip */}
        <div className="flex lg:hidden gap-1.5 overflow-x-auto border-b border-zinc-200 bg-white px-4 py-2">
          {SIDEBAR_ITEMS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => selectTab(item.id)}
              className={`shrink-0 rounded-lg px-2.5 py-1.5 text-xs font-medium transition cursor-pointer ${
                activeTab === item.id
                  ? 'bg-zinc-900 text-white'
                  : 'bg-zinc-100 text-zinc-600 hover:text-zinc-900'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        {/* Workspace Content */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">
          {stores.length === 0 && !loadingStudio ? (
            <div className="mx-auto max-w-xl rounded-xl border border-zinc-200 bg-white p-10 text-center space-y-4">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-zinc-900 text-white">
                <Sparkles className="h-6 w-6" aria-hidden />
              </div>
              <h1 className="font-display text-[30px] leading-tight text-ink">
                Open your first storefront
              </h1>
              <p className="text-sm text-muted">
                Pick a business category and a ready design. Change every section in the visual editor, then start selling with Store AI on your side.
              </p>
              <button
                type="button"
                onClick={() => setWizardOpen(true)}
                className="btn-motion inline-flex items-center gap-2 rounded-lg bg-pine px-6 py-3 text-sm font-semibold text-white hover:bg-pine-strong cursor-pointer"
              >
                <Plus className="h-4 w-4" aria-hidden />
                <span>Create First Storefront</span>
              </button>
            </div>
          ) : loadingStudio && !bundle ? (
            <StudioSkeleton />
          ) : loadError ? (
            <div className="rounded-[24px] border border-ember/25 bg-ember-soft p-6 text-sm text-ember-strong">
              {loadError}
            </div>
          ) : activeStore && bundle ? (
            <>
              {partialWarning ? (
                <div
                  role="alert"
                  className="mb-5 flex items-center justify-between gap-3 rounded-[24px] border border-butter/60 bg-butter/15 px-4 py-2.5 text-xs text-ink"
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

              <AnimatePresence mode="wait">
                <motion.div
                  key={`${activeStore.id}-${activeTab}`}
                  initial={prefersReducedMotion ? false : { opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={prefersReducedMotion ? undefined : { opacity: 0 }}
                  transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
                >
                  <Suspense fallback={<StudioSkeleton />}>
                  {activeTab === 'home' ? (
                    <SellerOverviewPanel
                      store={activeStore}
                      bundle={bundle}
                      demoMode={demoMode && !user}
                      onNavigateTab={selectTab}
                    />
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
                      ordersLoadMore={makeLoadMoreHandle('orders')}
                      quotesLoadMore={makeLoadMoreHandle('quotes')}
                      abandonedLoadMore={makeLoadMoreHandle('abandoned')}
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
                      onCollectionsChange={(collections) =>
                        setBundle((prev) => (prev ? { ...prev, collections } : prev))
                      }
                      productsLoadMore={makeLoadMoreHandle('products')}
                      onProductFormDirtyChange={setProductFormDirty}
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
                      leadsLoadMore={makeLoadMoreHandle('leads')}
                      customersLoadMore={makeLoadMoreHandle('customers')}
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

                  {activeTab === 'posts' ? (
                    <PostsModule
                      key={activeStore.id}
                      store={activeStore}
                      posts={bundle.posts}
                      demoMode={demoMode && !user}
                      postsLoadMore={makeLoadMoreHandle('posts')}
                      onPostsChange={(posts) => setBundle((prev) => (prev ? { ...prev, posts } : prev))}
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
                      onNotificationsChange={(notifications) =>
                        setBundle((prev) => (prev ? { ...prev, notifications } : prev))
                      }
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

                  {activeTab === 'settings' ? (
                    <StoreSettingsModule
                      key={activeStore.id}
                      store={activeStore}
                      demoMode={demoMode && !user}
                      onStoreUpdate={(updated) =>
                        setStores((prev) => prev.map((s) => (s.id === updated.id ? updated : s)))
                      }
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
                          prev
                            ? { ...prev, products: [prod, ...prev.products.filter((p) => p.id !== prod.id)] }
                            : prev,
                        )
                      }
                      onProductUpdatedFromAi={(prod) =>
                        setBundle((prev) =>
                          prev
                            ? { ...prev, products: prev.products.map((p) => (p.id === prod.id ? prod : p)) }
                            : prev,
                        )
                      }
                      onDiscountCreatedFromAi={(disc) =>
                        setBundle((prev) =>
                          prev
                            ? { ...prev, discounts: [disc, ...prev.discounts.filter((d) => d.id !== disc.id)] }
                            : prev,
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
                  </Suspense>
                </motion.div>
              </AnimatePresence>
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

function StudioSkeleton() {
  return (
    <div className="space-y-6 animate-pulse" aria-busy="true" aria-label="Loading seller workspace">
      <div className="h-28 rounded-xl border border-zinc-200 bg-white p-6" />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="h-24 rounded-xl border border-zinc-200 bg-white p-5" />
        ))}
      </div>
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="lg:col-span-7 h-80 rounded-xl border border-zinc-200 bg-white p-6" />
        <div className="lg:col-span-5 h-80 rounded-xl border border-zinc-200 bg-white p-6" />
      </div>
    </div>
  );
}
