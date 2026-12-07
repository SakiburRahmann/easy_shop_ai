import type { Metadata } from 'next';
import Link from 'next/link';
import {
  Download,
  Search,
  MessageCircle,
  Package,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';

export const metadata: Metadata = {
  title: 'Get the app — EasyShop AI for Android',
  description:
    'Download the official EasyShop AI Android app: shop the marketplace, track orders, chat with store AIs and compare products on the go.',
  alternates: { canonical: '/app' },
};

/**
 * Mobile app download page (owner directive 2026-12-06: "make a downloadable
 * mobile app and add that on our website from where I can download it").
 * Static page — the APK is published to the repo's GitHub Releases by
 * .github/workflows/mobile-apk.yml under the rolling tag `mobile-latest`,
 * which keeps the download URL below stable across builds.
 */
const APK_URL =
  'https://github.com/SakiburRahmann/easy_shop_ai/releases/latest/download/easyshop-ai.apk';
const RELEASES_URL = 'https://github.com/SakiburRahmann/easy_shop_ai/releases';

const steps = [
  {
    title: 'Download the APK',
    body: 'Tap the download button above. The latest official build comes straight from this project\u2019s GitHub Releases.',
  },
  {
    title: 'Allow installs from your browser',
    body: 'Android asks for permission the first time: Settings \u2192 allow \u201CInstall unknown apps\u201D for the browser or file manager you used.',
  },
  {
    title: 'Install and sign in',
    body: 'Open the APK and install. Sign in with your EasyShop AI account \u2014 cart, orders and wishlists stay in sync with the website.',
  },
];

const features = [
  {
    icon: Search,
    title: 'Search 13 categories',
    body: 'Filter by price, condition and category, with autocomplete and the Platform AI assistant built in.',
  },
  {
    icon: Package,
    title: 'Orders & tracking',
    body: 'Physical, digital and service orders with a live status timeline — from confirmation to delivery.',
  },
  {
    icon: MessageCircle,
    title: 'Talk to store AIs',
    body: 'Ask any store\u2019s AI assistant about products, shipping and returns. Escalate to the human owner anytime.',
  },
  {
    icon: ShieldCheck,
    title: 'Your account, secured',
    body: 'Same Supabase auth as the website. Sign out wipes your session on the device, not your history.',
  },
];

export default function AppPage() {
  return (
    <div className="py-6">
      <section className="rounded-2xl bg-ink px-6 py-14 text-center text-white sm:px-12">
        <p className="mx-auto flex max-w-max items-center justify-center gap-2 rounded-full border border-zinc-700 px-3 py-1 text-xs font-medium tracking-wide text-zinc-300">
          <Smartphone className="h-3.5 w-3.5" aria-hidden />
          Android app
        </p>
        <h1 className="mx-auto mt-5 max-w-2xl font-display text-3xl font-semibold tracking-tight sm:text-4xl">
          EasyShop AI, in your pocket.
        </h1>
        <p className="mx-auto mt-4 max-w-xl text-zinc-300">
          The full marketplace as a native app: browse stores, compare products, track orders and
          chat with AI assistants on the go. Free, no app-store gatekeeping, updated straight from
          our build pipeline.
        </p>
        <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
          <a
            href={APK_URL}
            className="inline-flex h-12 items-center gap-2 rounded-lg bg-accent px-6 text-base font-medium text-white transition-colors hover:bg-accent-strong focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
          >
            <Download className="h-5 w-5" aria-hidden />
            Download for Android
          </a>
          <a
            href={RELEASES_URL}
            className="inline-flex h-12 items-center rounded-lg border border-zinc-600 px-6 text-base font-medium text-zinc-200 transition-colors hover:border-zinc-400 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
          >
            All releases
          </a>
        </div>
        <div className="mt-8 hidden items-center justify-center gap-4 sm:flex">
          <span className="rounded-2xl bg-white p-3 shadow-lg">
            {/* Static asset generated from this page's URL (public/app-qr.svg) —
                zero runtime cost; regenerate only if the /app route ever moves. */}
            <img
              src="/app-qr.svg"
              alt="QR code — scan with your phone camera to open this download page"
              className="h-28 w-28"
              loading="lazy"
              decoding="async"
            />
          </span>
          <p className="max-w-[13rem] text-left text-sm leading-relaxed text-zinc-300">
            On desktop right now? Point your phone camera here to grab the app.
          </p>
        </div>
        <p className="mt-4 text-xs text-zinc-400">
          Requires Android 8.0 or newer &middot; signed build from CI &middot; direct APK install
        </p>
      </section>

      <div className="mt-10 grid grid-cols-1 gap-4 sm:grid-cols-3">
        {steps.map((s, i) => (
          <div key={s.title} className="rounded-xl border border-zinc-200 bg-white p-6">
            <p className="font-display text-2xl font-semibold text-accent" aria-hidden>
              {String(i + 1).padStart(2, '0')}
            </p>
            <h2 className="mt-2 text-base font-semibold text-zinc-900">{s.title}</h2>
            <p className="mt-2 text-sm leading-relaxed text-zinc-600">{s.body}</p>
          </div>
        ))}
      </div>

      <h2 className="mt-12 font-display text-2xl font-semibold tracking-tight text-zinc-900">
        Everything the website does, in your hand
      </h2>
      <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
        {features.map((f) => (
          <div
            key={f.title}
            className="card-lift rounded-xl border border-zinc-200 bg-white p-6"
          >
            <f.icon className="h-5 w-5 text-accent" aria-hidden />
            <h3 className="mt-3 text-base font-semibold text-zinc-900">{f.title}</h3>
            <p className="mt-1.5 text-sm leading-relaxed text-zinc-600">{f.body}</p>
          </div>
        ))}
      </div>

      <section className="mt-10 rounded-xl border border-zinc-200 bg-white p-6 sm:p-8">
        <h2 className="text-base font-semibold text-zinc-900">Is sideloading safe here?</h2>
        <p className="mt-2 max-w-3xl text-sm leading-relaxed text-zinc-600">
          The APK is built by this project&rsquo;s own CI from the source at
          github.com/SakiburRahmann/easy_shop_ai and published only to its official Releases page.
          We never distribute the app through third-party mirrors. If a build ever needs replacing,
          the same link above always serves the newest signed release. Prefer browsing first? The{' '}
          <Link href="/" className="font-medium text-accent hover:text-accent-strong">
            full marketplace
          </Link>{' '}
          works identically on the web.
        </p>
      </section>
    </div>
  );
}
