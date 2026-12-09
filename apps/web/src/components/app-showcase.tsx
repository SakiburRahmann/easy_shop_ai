'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  ArrowRight,
  Bot,
  CheckCircle2,
  Download,
  ExternalLink,
  MessageCircle,
  Package,
  Search,
  ShieldCheck,
  ShoppingBag,
  Smartphone,
  Sparkles,
  Store,
  TrendingUp,
  Wifi,
} from 'lucide-react';
import { Reveal } from '@/components/motion/reveal';

export const APK_URL =
  'https://github.com/SakiburRahmann/easy_shop_ai/releases/latest/download/easyshop-ai.apk';
export const RELEASES_URL = 'https://github.com/SakiburRahmann/easy_shop_ai/releases';

type PreviewTabId = 'feed' | 'search' | 'storefront' | 'seller';

interface PreviewTab {
  id: PreviewTabId;
  label: string;
  eyebrow: string;
  headline: string;
  caption: string;
}

const PREVIEW_TABS: PreviewTab[] = [
  {
    id: 'feed',
    label: 'Shop Feed',
    eyebrow: 'Marketplace Discovery',
    headline: 'Curated stores & verified stock',
    caption: 'Browse physical goods, digital downloads, and bookable services in one unified cart.',
  },
  {
    id: 'search',
    label: 'AI Search',
    eyebrow: 'Platform AI Concierge',
    headline: 'Natural-language product matching',
    caption: 'Ask for gift ideas, spec comparisons, or price ceilings across all 13 business categories.',
  },
  {
    id: 'storefront',
    label: 'Live Storefront',
    eyebrow: 'Branded Store Themes',
    headline: 'Every merchant theme, native on Android',
    caption: 'Switch seamlessly into each merchant’s editorial storefront and chat with their Store AI.',
  },
  {
    id: 'seller',
    label: 'Seller Studio',
    eyebrow: 'Merchant Command Center',
    headline: 'Manage orders, chats & themes anywhere',
    caption: 'Track daily revenue, take over escalated customer threads, and ship orders on the go.',
  },
];

const INSTALL_STEPS = [
  {
    title: 'Download the APK',
    body: 'Tap Download for Android above. The latest signed APK ships directly from this project’s official GitHub Releases.',
  },
  {
    title: 'Allow installs from your browser',
    body: 'On first install, Android prompts you to allow “Install unknown apps” for Chrome or your file manager.',
  },
  {
    title: 'Install and sign in',
    body: 'Open the APK and sign in with your EasyShop AI account — cart, orders, wishlists, and store chats sync automatically.',
  },
];

const CAPABILITY_CARDS = [
  {
    icon: Search,
    title: '13 verticals & AI search',
    body: 'Filter by price, fulfillment type, and category with semantic ranking and the built-in Platform AI concierge.',
  },
  {
    icon: Package,
    title: 'Orders & live fulfillment',
    body: 'Physical tracking, instant digital download delivery, and service booking schedules in one unified timeline.',
  },
  {
    icon: MessageCircle,
    title: 'Store AIs with human handoff',
    body: 'Ask any storefront’s AI assistant about sizing, shipping, or stock — and escalate directly to the store owner.',
  },
  {
    icon: ShieldCheck,
    title: 'Synced account & security',
    body: 'Shared Supabase authentication with the web storefront. Signing out clears local tokens without touching your order history.',
  },
];

function PhoneScreenContent({ tab }: { tab: PreviewTabId }) {
  if (tab === 'feed') {
    return (
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <div className="text-[10px] font-semibold uppercase tracking-wider text-accent">
              Curated today
            </div>
            <div className="text-sm font-semibold text-zinc-900">Featured Marketplace</div>
          </div>
          <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-zinc-100 text-zinc-700">
            <ShoppingBag className="h-3.5 w-3.5" aria-hidden />
          </span>
        </div>

        <div className="flex gap-1.5 overflow-hidden">
          {['All', 'Apparel', 'Electronics', 'Home'].map((cat, idx) => (
            <span
              key={cat}
              className={`rounded-md px-2 py-1 text-[10px] font-semibold ${
                idx === 0
                  ? 'bg-ink text-white'
                  : 'border border-zinc-200 bg-zinc-50 text-zinc-600'
              }`}
            >
              {cat}
            </span>
          ))}
        </div>

        <div className="space-y-2">
          {[
            {
              store: 'Kuro Audio Lab',
              title: 'ANC Studio Headphones',
              price: '$299',
              badge: 'Free Express',
            },
            {
              store: 'Atelier Kuro',
              title: 'Merino Wool Overcoat',
              price: '$340',
              badge: '4 left',
            },
          ].map((item) => (
            <div
              key={item.title}
              className="rounded-xl border border-zinc-200 bg-zinc-50/70 p-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-medium text-zinc-500">{item.store}</span>
                <span className="rounded bg-accent-soft px-1.5 py-0.5 text-[9px] font-semibold text-accent">
                  {item.badge}
                </span>
              </div>
              <div className="mt-1 flex items-baseline justify-between gap-2">
                <span className="truncate text-xs font-semibold text-zinc-900">{item.title}</span>
                <span className="text-xs font-semibold text-zinc-900 tabular-nums">
                  {item.price}
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (tab === 'search') {
    return (
      <div className="space-y-3">
        <div className="rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 py-2 text-[11px] text-zinc-700">
          &ldquo;Minimalist ceramic mug set under $60&rdquo;
        </div>
        <div className="rounded-xl border border-accent-border bg-accent-soft p-2.5">
          <div className="flex items-center gap-1.5 text-[10px] font-semibold text-accent">
            <Sparkles className="h-3 w-3" aria-hidden />
            Platform AI Match
          </div>
          <p className="mt-1 text-[11px] leading-relaxed text-zinc-700">
            Found 3 stoneware makers shipping within 48h. Top match has a 4.9★ store rating.
          </p>
        </div>
        <div className="space-y-1.5">
          {[
            { name: 'Kiln Matte Espresso Trio', price: '$48', rating: '4.9 ★' },
            { name: 'Kyoto Pour-Over Carafe', price: '$56', rating: '4.8 ★' },
          ].map((match) => (
            <div
              key={match.name}
              className="flex items-center justify-between rounded-lg border border-zinc-200 bg-white px-2.5 py-2"
            >
              <div>
                <div className="text-[11px] font-semibold text-zinc-900">{match.name}</div>
                <div className="text-[10px] text-zinc-500">{match.rating}</div>
              </div>
              <span className="text-xs font-semibold text-accent tabular-nums">{match.price}</span>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (tab === 'storefront') {
    return (
      <div className="space-y-3">
        <div className="rounded-xl bg-ink p-3 text-white">
          <div className="text-[9px] font-semibold uppercase tracking-widest text-zinc-400">
            Obsidian Atelier Theme
          </div>
          <div className="mt-1 font-display text-sm font-semibold">
            Autumn Tailoring Capsule
          </div>
          <p className="mt-1 text-[10px] leading-relaxed text-zinc-300">
            Small-batch Japanese wool & structured silhouettes.
          </p>
          <span className="mt-2 inline-flex items-center gap-1 rounded bg-white px-2 py-1 text-[10px] font-semibold text-zinc-900">
            Shop Collection <ArrowRight className="h-2.5 w-2.5" aria-hidden />
          </span>
        </div>
        <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-2.5">
          <div className="flex items-center gap-1.5 text-[10px] font-semibold text-zinc-800">
            <Bot className="h-3.5 w-3.5 text-accent" aria-hidden />
            Store AI Concierge Online
          </div>
          <p className="mt-1 text-[10px] text-zinc-600">
            &ldquo;Ask about chest measurements or express courier cutoffs.&rdquo;
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2">
        <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-2.5">
          <div className="text-[9px] font-semibold uppercase tracking-wider text-zinc-500">
            30d Revenue
          </div>
          <div className="mt-1 text-sm font-semibold text-zinc-900 tabular-nums">$14,820</div>
          <div className="mt-0.5 flex items-center gap-1 text-[9px] font-semibold text-accent">
            <TrendingUp className="h-2.5 w-2.5" aria-hidden /> +18.4%
          </div>
        </div>
        <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-2.5">
          <div className="text-[9px] font-semibold uppercase tracking-wider text-zinc-500">
            Needs Reply
          </div>
          <div className="mt-1 text-sm font-semibold text-amber-700 tabular-nums">2 chats</div>
          <div className="mt-0.5 text-[9px] text-zinc-500">Escalated by AI</div>
        </div>
      </div>
      <div className="rounded-xl border border-zinc-200 bg-white p-2.5 space-y-1.5">
        <div className="flex items-center justify-between text-[10px] font-semibold text-zinc-900">
          <span>Active Theme</span>
          <span className="text-accent">Live</span>
        </div>
        <div className="text-[11px] text-zinc-600">
          Obsidian Atelier · Desktop &amp; Mobile verified
        </div>
      </div>
    </div>
  );
}

export function AppShowcase() {
  const prefersReducedMotion = useReducedMotion();
  const [activeTab, setActiveTab] = useState<PreviewTabId>('feed');

  const currentTabMeta =
    PREVIEW_TABS.find((t) => t.id === activeTab) ?? PREVIEW_TABS[0]!;

  return (
    <div className="py-6 space-y-12">
      {/* Hero section — Ink & Teal editorial showcase with live Android interactive preview */}
      <section className="overflow-hidden rounded-2xl bg-ink px-6 py-10 text-white sm:px-10 sm:py-12 lg:px-12">
        <div className="grid items-center gap-10 lg:grid-cols-[1.15fr_0.85fr]">
          <div>
            <p className="inline-flex items-center gap-2 rounded-full border border-zinc-700 bg-zinc-900/80 px-3 py-1 text-xs font-medium tracking-wide text-zinc-200">
              <Smartphone className="h-3.5 w-3.5 text-teal-400" aria-hidden />
              Official Android App · Signed CI Release
            </p>

            <h1 className="mt-5 font-display text-3xl font-semibold tracking-tight text-white sm:text-5xl leading-[1.08]">
              EasyShop AI, in your pocket.
            </h1>

            <p className="mt-4 max-w-xl text-base leading-relaxed text-zinc-300">
              Shop curated storefronts, compare specifications side-by-side, track fulfillment, chat
              with AI concierges, and run your Seller Studio from Android — free and synced with
              your web account.
            </p>

            <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
              <a
                href={APK_URL}
                className="press inline-flex h-12 items-center justify-center gap-2 rounded-lg bg-accent px-6 text-sm font-semibold text-white transition-colors hover:bg-accent-strong focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
              >
                <Download className="h-4 w-4" aria-hidden />
                Download for Android
              </a>
              <a
                href={RELEASES_URL}
                className="press inline-flex h-12 items-center justify-center gap-2 rounded-lg border border-zinc-600 px-5 text-sm font-semibold text-zinc-200 transition-colors hover:border-zinc-400 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
              >
                All releases
                <ExternalLink className="h-3.5 w-3.5" aria-hidden />
              </a>
            </div>

            <div className="mt-8 hidden items-center gap-4 rounded-xl border border-zinc-800 bg-zinc-900/70 p-3.5 sm:inline-flex">
              <span className="shrink-0 rounded-xl bg-white p-2 shadow-md">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/app-qr.svg"
                  alt="QR code — scan with your phone camera to open this download page"
                  className="h-24 w-24"
                  loading="lazy"
                  decoding="async"
                />
              </span>
              <div className="max-w-[14rem] space-y-1">
                <div className="text-xs font-semibold text-white">Scan from desktop</div>
                <p className="text-xs leading-relaxed text-zinc-400">
                  Point your phone camera at the QR code to open this page and install the APK
                  directly.
                </p>
              </div>
            </div>

            <p className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-zinc-400">
              <span className="inline-flex items-center gap-1">
                <CheckCircle2 className="h-3.5 w-3.5 text-teal-400" aria-hidden />
                Android 8.0+
              </span>
              <span className="inline-flex items-center gap-1">
                <CheckCircle2 className="h-3.5 w-3.5 text-teal-400" aria-hidden />
                GitHub Actions signed build
              </span>
              <span className="inline-flex items-center gap-1">
                <CheckCircle2 className="h-3.5 w-3.5 text-teal-400" aria-hidden />
                Zero app-store delay
              </span>
            </p>
          </div>

          {/* Interactive animated Android Device Preview */}
          <div className="flex flex-col items-center">
            <div
              role="tablist"
              aria-label="Mobile app screen previews"
              className="mb-4 grid w-full max-w-[320px] grid-cols-2 gap-1.5 rounded-xl border border-zinc-800 bg-zinc-900/90 p-1 sm:flex sm:w-auto sm:max-w-none sm:flex-wrap sm:justify-center"
            >
              {PREVIEW_TABS.map((tab) => {
                const active = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setActiveTab(tab.id)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                      active
                        ? 'bg-accent text-white'
                        : 'text-zinc-300 hover:bg-zinc-800 hover:text-white'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            <div className="w-full max-w-[320px] rounded-[2rem] border border-zinc-700 bg-zinc-900 p-2.5 shadow-2xl">
              <div className="overflow-hidden rounded-[1.55rem] bg-white text-zinc-900">
                {/* Phone status bar */}
                <div className="flex items-center justify-between border-b border-zinc-100 bg-zinc-50 px-4 py-2 text-[10px] font-semibold text-zinc-600">
                  <span>9:41</span>
                  <span className="h-1.5 w-10 rounded-full bg-zinc-300" aria-hidden />
                  <span className="inline-flex items-center gap-1">
                    <Wifi className="h-3 w-3" aria-hidden />
                    5G
                  </span>
                </div>

                {/* Screen body with AnimatePresence transition */}
                <div className="min-h-[250px] p-4">
                  <AnimatePresence mode="wait">
                    <motion.div
                      key={activeTab}
                      initial={prefersReducedMotion ? false : { opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={prefersReducedMotion ? undefined : { opacity: 0, y: -6 }}
                      transition={{ duration: prefersReducedMotion ? 0 : 0.18 }}
                    >
                      <PhoneScreenContent tab={activeTab} />
                    </motion.div>
                  </AnimatePresence>
                </div>

                {/* Interactive phone bottom nav */}
                <div className="grid grid-cols-4 border-t border-zinc-200 bg-zinc-50 px-2 py-2">
                  {[
                    { id: 'feed' as const, label: 'Home', icon: ShoppingBag },
                    { id: 'search' as const, label: 'AI', icon: Sparkles },
                    { id: 'storefront' as const, label: 'Stores', icon: Store },
                    { id: 'seller' as const, label: 'Seller', icon: TrendingUp },
                  ].map(({ id, label, icon: Icon }) => {
                    const active = activeTab === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => setActiveTab(id)}
                        className={`flex flex-col items-center gap-0.5 rounded-md py-1 text-[10px] font-semibold cursor-pointer ${
                          active ? 'text-accent' : 'text-zinc-500 hover:text-zinc-800'
                        }`}
                      >
                        <Icon className="h-3.5 w-3.5" aria-hidden />
                        <span>{label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="mt-3 max-w-[320px] text-center">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-teal-400">
                {currentTabMeta.eyebrow}
              </div>
              <div className="mt-0.5 text-sm font-semibold text-white">
                {currentTabMeta.headline}
              </div>
              <p className="mt-1 text-xs leading-relaxed text-zinc-400">
                {currentTabMeta.caption}
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* 3-step install strip */}
      <section aria-labelledby="install-steps-heading">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-accent">
              60-second setup
            </p>
            <h2
              id="install-steps-heading"
              className="mt-1 font-display text-2xl font-semibold tracking-tight text-zinc-900"
            >
              Three steps from download to shopping
            </h2>
          </div>
        </div>

        <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-3">
          {INSTALL_STEPS.map((s, i) => (
            <Reveal key={s.title} index={i} className="rounded-xl border border-zinc-200 bg-white p-6">
              <p className="font-display text-2xl font-semibold text-accent" aria-hidden>
                {String(i + 1).padStart(2, '0')}
              </p>
              <h3 className="mt-2 text-base font-semibold text-zinc-900">{s.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-zinc-600">{s.body}</p>
            </Reveal>
          ))}
        </div>
      </section>

      {/* Feature parity section */}
      <section aria-labelledby="mobile-features-heading">
        <h2
          id="mobile-features-heading"
          className="font-display text-2xl font-semibold tracking-tight text-zinc-900"
        >
          Everything the website does, in your hand
        </h2>
        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
          {CAPABILITY_CARDS.map((f, idx) => (
            <Reveal
              key={f.title}
              index={idx}
              className="card-lift rounded-xl border border-zinc-200 bg-white p-6"
            >
              <div className="inline-flex h-10 w-10 items-center justify-center rounded-lg bg-accent-soft text-accent">
                <f.icon className="h-5 w-5" aria-hidden />
              </div>
              <h3 className="mt-3.5 text-base font-semibold text-zinc-900">{f.title}</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-zinc-600">{f.body}</p>
            </Reveal>
          ))}
        </div>
      </section>

      {/* Verification & web continuity banner */}
      <section className="rounded-xl border border-zinc-200 bg-white p-6 sm:p-8">
        <div className="flex flex-col justify-between gap-6 md:flex-row md:items-center">
          <div className="max-w-2xl">
            <h2 className="text-base font-semibold text-zinc-900">Is sideloading safe here?</h2>
            <p className="mt-2 text-sm leading-relaxed text-zinc-600">
              The APK is compiled cleanly by this project&rsquo;s own GitHub Actions pipeline from
              source and published only to our official Releases feed — never through third-party
              mirrors. The stable link above always serves the newest signed release.
            </p>
          </div>
          <div className="flex shrink-0 flex-wrap gap-2.5">
            <Link
              href="/"
              className="press inline-flex items-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-4 py-2.5 text-xs font-semibold text-zinc-800 hover:bg-zinc-50"
            >
              Explore marketplace
            </Link>
            <Link
              href="/seller"
              className="press inline-flex items-center gap-1.5 rounded-lg bg-ink px-4 py-2.5 text-xs font-semibold text-white hover:bg-ink-strong"
            >
              Open Seller Studio
              <ArrowRight className="h-3.5 w-3.5" aria-hidden />
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
