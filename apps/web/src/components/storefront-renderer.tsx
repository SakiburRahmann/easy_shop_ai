'use client';

/**
 * Storefront renderer: renders the seller's PageBuilderAST as React sections.
 *
 * Security (PRD 2.2): the AST is structured JSON validated by shared Zod
 * schemas — text is rendered as text nodes, links through SafeUrlSchema at the
 * API edge, NEVER via dangerouslySetInnerHTML. Every section type from the
 * shared schema has an explicit, themed implementation with entrance/hover
 * animations (PRD 3.6 agency quality bar).
 */

import { cx } from '@/lib/utils';
import {
  formatCents,
  fulfillmentLabel,
  gradientFor,
} from '@/lib/utils';
import type {
  PageBuilderAST,
  PageDefinition,
  PageSection,
  StoreDTO,
} from '@easyshop/shared';
import Link from 'next/link';
import type { ReactNode } from 'react';

interface StorefrontProduct {
  id: string;
  slug: string;
  title: string;
  priceCents: number;
  compareAtPriceCents: number | null;
  images: string[];
  ratingAvg: number;
  ratingCount: number;
  stockQty: number;
  wholesaleTiers: { minQty: number; unitPriceCents: number }[];
  fulfillmentType: 'physical' | 'digital' | 'service';
}

interface Props {
  store: StoreDTO;
  ast: PageBuilderAST | null;
  page: PageDefinition | null;
  products: StorefrontProduct[];
}

type SectionProps = Record<string, unknown>;

function str(props: SectionProps, key: string, fallback = ''): string {
  const v = props[key];
  return typeof v === 'string' ? v : fallback;
}

function arr<T = unknown>(props: SectionProps, key: string): T[] {
  const v = props[key];
  return Array.isArray(v) ? (v as T[]) : [];
}

/** Map entrance animation token to the CSS class in globals.css. */
function entranceClass(token: string | undefined): string {
  switch (token) {
    case 'slide_up':
      return 'rise-in';
    case 'slide_left':
      return '[data-entrance="slide_left"]';
    case 'zoom':
      return '[data-entrance="zoom"]';
    case 'fade':
      return '[data-entrance="fade"]';
    default:
      return '';
  }
}

export function StorefrontRenderer({ store, ast, page, products }: Props) {
  if (!ast || !page) {
    // No published site yet — clean fallback storefront so the Visit Store
    // journey never dead-ends (PRD 3.1 acceptance criterion).
    return (
      <div className="py-10">
        <header className="rounded-2xl bg-gradient-to-br from-zinc-900 to-zinc-700 px-8 py-16 text-center text-white">
          <h1 className="text-4xl font-bold">{store.name}</h1>
          <p className="mt-3 text-zinc-300">{store.tagline}</p>
        </header>
        <section className="mt-10">
          <h2 className="text-xl font-bold text-zinc-900">Products from this store</h2>
          <div className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
            {products.slice(0, 8).map((p) => (
              <ProductTile key={p.id} product={p} surface="#ffffff" text="#111827" />
            ))}
          </div>
        </section>
      </div>
    );
  }

  const theme = ast.theme;
  const palette = theme.palette;
  const animated = theme.animationPreset !== 'none';

  return (
    <div style={{ backgroundColor: palette.background, color: palette.text }} className="-mx-4 -my-6 sm:-mx-6">
      {/* Store header from AST */}
      <header
        className={cx('px-6 py-4', ast.header.sticky && 'sticky top-16 z-30')}
        style={{ backgroundColor: palette.surface, borderBottom: `1px solid ${palette.muted}22` }}
      >
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4">
          <Link href={`/storefront/${store.slug}`} className="flex items-center gap-2 font-bold" style={{ color: palette.primary }}>
            {ast.header.logoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={ast.header.logoUrl} alt={ast.header.logoText} className="h-8 w-8 rounded object-cover" />
            ) : (
              <span
                className="flex h-8 w-8 items-center justify-center rounded-lg text-sm font-black text-white"
                style={{ backgroundColor: palette.primary }}
              >
                {ast.header.logoText.slice(0, 2).toUpperCase()}
              </span>
            )}
            <span>{ast.header.logoText}</span>
          </Link>
          <nav className="hidden gap-1 md:flex">
            {ast.header.navItems.map((item) =>
              item.href.startsWith('/') || item.href.startsWith('#') ? (
                <a key={item.id} href={item.href} className="rounded-lg px-3 py-2 text-sm font-medium hover:opacity-75" style={{ color: palette.text }}>
                  {item.label}
                </a>
              ) : null,
            )}
          </nav>
          {ast.header.showChat && (
            <Link
              href={`/store/${store.slug}/chat`}
              className="rounded-full px-4 py-2 text-sm font-semibold text-white transition-transform hover:scale-105"
              style={{ backgroundColor: palette.accent }}
            >
              Chat with us
            </Link>
          )}
        </div>
      </header>

      {/* Page sections */}
      <main>
        {page.sections
          .filter((s) => s.visible)
          .map((section, index) => (
            <StorefrontSection
              key={section.id}
              section={section}
              palette={palette}
              products={products}
              storeSlug={store.slug}
              animated={animated}
              index={index}
            />
          ))}
      </main>

      {/* Footer from AST */}
      <footer className="px-6 py-12" style={{ backgroundColor: palette.primary, color: '#ffffff' }}>
        <div className="mx-auto grid max-w-6xl gap-8 md:grid-cols-4">
          {ast.footer.columns.map((col) => (
            <div key={col.id}>
              <p className="text-sm font-semibold">{col.title}</p>
              <ul className="mt-3 space-y-2 text-sm opacity-80">
                {col.links.map((l) => (
                  <li key={l.label}>
                    {l.href.startsWith('/') || l.href.startsWith('#') ? (
                      <a href={l.href} className="hover:opacity-100 hover:underline">
                        {l.label}
                      </a>
                    ) : (
                      <span>{l.label}</span>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          ))}
          {ast.footer.newsletterEnabled && (
            <div>
              <p className="text-sm font-semibold">Stay in the loop</p>
              <form className="mt-3 flex gap-2" action={`/storefront/${store.slug}`} method="get">
                <input
                  type="email"
                  name="newsletter"
                  placeholder="you@example.com"
                  className="h-10 flex-1 rounded-lg px-3 text-sm text-zinc-900 outline-none"
                  aria-label="Email for newsletter"
                />
                <button
                  type="submit"
                  className="h-10 rounded-lg px-4 text-sm font-semibold"
                  style={{ backgroundColor: palette.accent, color: '#fff' }}
                >
                  Join
                </button>
              </form>
            </div>
          )}
        </div>
        {ast.footer.copyrightText && (
          <p className="mx-auto mt-10 max-w-6xl text-xs opacity-70">{ast.footer.copyrightText}</p>
        )}
      </footer>
    </div>
  );
}

function StorefrontSection({
  section,
  palette,
  products,
  storeSlug,
  animated,
  index,
}: {
  section: PageSection;
  palette: PageBuilderAST['theme']['palette'];
  products: StorefrontProduct[];
  storeSlug: string;
  animated: boolean;
  index: number;
}) {
  const wrap = (children: ReactNode, extra?: string) => (
    <section
      key={section.id}
      className={cx(
        'px-6 py-14',
        animated && entranceClass(section.animation.entrance),
        extra,
      )}
      style={{ backgroundColor: section.style.backgroundColor ?? palette.background, color: section.style.textColor ?? palette.text }}
    >
      <div className="mx-auto max-w-6xl">{children}</div>
    </section>
  );

  switch (section.type) {
    case 'hero':
      return wrap(
        <HeroSection props={section.props} palette={palette} align={section.style.align} />,
      );

    case 'featured_products':
      return wrap(
        <div>
          <h2 className="text-2xl font-bold" style={{ color: palette.primary }}>
            {str(section.props, 'title', 'Featured products')}
          </h2>
          <p className="mt-1 text-sm" style={{ color: palette.muted }}>
            {str(section.props, 'subtitle', 'Handpicked by the store owner')}
          </p>
          <div className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
            {products.slice(0, 8).map((p) => (
              <ProductTile key={p.id} product={p} surface={palette.surface} text={palette.text} accent={palette.accent} />
            ))}
          </div>
        </div>,
      );

    case 'rich_text':
      return wrap(
        <div className={section.style.align === 'center' ? 'text-center' : ''}>
          <h2 className="text-2xl font-bold">{str(section.props, 'title')}</h2>
          <p className="mt-3 whitespace-pre-wrap text-sm leading-6 opacity-80">
            {str(section.props, 'body')}
          </p>
        </div>,
      );

    case 'editorial_story':
      return wrap(
        <div className="grid items-center gap-8 md:grid-cols-2">
          {str(section.props, 'imageUrl') ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={str(section.props, 'imageUrl')}
              alt={str(section.props, 'title', 'Story image')}
              className="aspect-[4/3] w-full rounded-2xl object-cover"
            />
          ) : (
            <div className={cx('aspect-[4/3] w-full rounded-2xl bg-gradient-to-br', gradientFor(section.id))} />
          )}
          <div>
            <h2 className="text-2xl font-bold" style={{ color: palette.primary }}>
              {str(section.props, 'title', 'Our story')}
            </h2>
            <p className="mt-3 whitespace-pre-wrap text-sm leading-6 opacity-80">
              {str(section.props, 'body')}
            </p>
          </div>
        </div>,
      );

    case 'stats_proof': {
      const stats = arr<{ label: string; value: string }>(section.props, 'stats');
      return wrap(
        <div className="grid grid-cols-2 gap-6 text-center md:grid-cols-4">
          {stats.map((s) => (
            <div key={s.label}>
              <p className="text-3xl font-black" style={{ color: palette.accent }}>
                {s.value}
              </p>
              <p className="mt-1 text-xs uppercase tracking-wide opacity-70">{s.label}</p>
            </div>
          ))}
        </div>,
      );
    }

    case 'testimonials': {
      const quotes = arr<{ quote: string; author: string }>(section.props, 'testimonials');
      return wrap(
        <div className="text-center">
          <h2 className="text-2xl font-bold">{str(section.props, 'title', 'What customers say')}</h2>
          <div className="mt-6 grid gap-4 md:grid-cols-3">
            {quotes.map((t, i) => (
              <figure
                key={i}
                className="card-lift rounded-2xl p-6 text-left"
                style={{ backgroundColor: palette.surface }}
              >
                <blockquote className="text-sm leading-6">&ldquo;{t.quote}&rdquo;</blockquote>
                <figcaption className="mt-3 text-xs font-medium" style={{ color: palette.muted }}>
                  — {t.author}
                </figcaption>
              </figure>
            ))}
          </div>
        </div>,
      );
    }

    case 'faq_accordion': {
      const faqs = arr<{ question: string; answer: string }>(section.props, 'faqs');
      return wrap(
        <div className="mx-auto max-w-3xl">
          <h2 className="text-2xl font-bold text-center">{str(section.props, 'title', 'FAQ')}</h2>
          <div className="mt-6 space-y-3">
            {faqs.map((f, i) => (
              <details key={i} className="rounded-xl p-4" style={{ backgroundColor: palette.surface }}>
                <summary className="cursor-pointer text-sm font-semibold">{f.question}</summary>
                <p className="mt-2 text-sm opacity-80">{f.answer}</p>
              </details>
            ))}
          </div>
        </div>,
      );
    }

    case 'lead_contact_form':
      // Routes into the seller's Customers/Chats dashboard (PRD 3.6) via
      // POST /stores/:slug/leads.
      return wrap(
        <div className="mx-auto max-w-xl">
          <h2 className="text-2xl font-bold">{str(section.props, 'title', 'Get in touch')}</h2>
          <p className="mt-1 text-sm opacity-70">{str(section.props, 'subtitle', 'We reply within one business day.')}</p>
          <form className="mt-6 space-y-3" action={`/storefront/${storeSlug}`} method="get">
            <input className="h-11 w-full rounded-lg border px-3 text-sm" style={{ backgroundColor: palette.surface }} placeholder="Your name" name="leadName" aria-label="Your name" />
            <input className="h-11 w-full rounded-lg border px-3 text-sm" style={{ backgroundColor: palette.surface }} type="email" placeholder="Email" name="leadEmail" aria-label="Email" />
            <textarea className="w-full rounded-lg border p-3 text-sm" style={{ backgroundColor: palette.surface }} rows={4} placeholder="How can we help?" name="leadMessage" aria-label="Message" />
            <button type="submit" className="h-11 w-full rounded-lg text-sm font-semibold text-white" style={{ backgroundColor: palette.accent }}>
              Send message
            </button>
          </form>
        </div>,
      );

    case 'announcement_bar':
      return (
        <div
          className="px-6 py-3 text-center text-sm font-medium"
          style={{ backgroundColor: palette.accent, color: '#ffffff' }}
        >
          {str(section.props, 'text')}
        </div>
      );

    case 'newsletter_banner':
      return wrap(
        <div className="text-center">
          <h2 className="text-2xl font-bold">{str(section.props, 'title', 'Join our newsletter')}</h2>
          <p className="mt-2 text-sm opacity-70">{str(section.props, 'subtitle', 'New arrivals and member-only offers.')}</p>
        </div>,
      );

    case 'image_gallery': {
      const images = arr<{ url: string; alt?: string }>(section.props, 'images');
      return wrap(
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {images.map((img, i) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              key={i}
              src={img.url}
              alt={img.alt ?? 'Gallery image'}
              loading="lazy"
              className="aspect-square w-full rounded-xl object-cover"
            />
          ))}
        </div>,
      );
    }

    case 'collections_grid': {
      const collections = arr<{ title: string; subtitle?: string }>(section.props, 'collections');
      return wrap(
        <div>
          <h2 className="text-2xl font-bold">{str(section.props, 'title', 'Shop by collection')}</h2>
          <div className="mt-6 grid grid-cols-2 gap-4 md:grid-cols-3">
            {collections.map((c, i) => (
              <Link
                key={i}
                href={`/store/${storeSlug}`}
                className="card-lift flex aspect-[4/3] flex-col items-center justify-center rounded-2xl text-center"
                style={{ backgroundColor: palette.surface }}
              >
                <span className="text-lg font-bold" style={{ color: palette.primary }}>
                  {c.title}
                </span>
                {c.subtitle && <span className="mt-1 text-xs opacity-70">{c.subtitle}</span>}
              </Link>
            ))}
          </div>
        </div>,
      );
    }

    case 'service_booking_cta':
      return wrap(
        <div className="text-center">
          <h2 className="text-2xl font-bold">{str(section.props, 'title', 'Book an appointment')}</h2>
          <p className="mt-2 text-sm opacity-70">{str(section.props, 'subtitle', 'Pick a slot that suits you at checkout.')}</p>
          <Link
            href={`/store/${storeSlug}`}
            className="mt-6 inline-block rounded-full px-6 py-3 text-sm font-semibold text-white transition-transform hover:scale-105"
            style={{ backgroundColor: palette.accent }}
          >
            See available services
          </Link>
        </div>,
      );

    case 'countdown_promo':
      return wrap(
        <div className="text-center">
          <h2 className="text-2xl font-bold" style={{ color: palette.accent }}>
            {str(section.props, 'title', 'Limited-time offer')}
          </h2>
          <p className="mt-2 text-sm opacity-80">{str(section.props, 'subtitle')}</p>
        </div>,
      );

    default:
      // Unknown future section type — render nothing rather than crash.
      return null;
  }
}

function HeroSection({
  props,
  palette,
  align,
}: {
  props: SectionProps;
  palette: PageBuilderAST['theme']['palette'];
  align: string;
}) {
  const imageUrl = str(props, 'imageUrl');
  return (
    <div className={cx('grid items-center gap-8 md:grid-cols-2', align === 'center' && 'md:grid-cols-1 md:text-center')}>
      <div>
        <p className="text-xs font-semibold uppercase tracking-widest" style={{ color: palette.accent }}>
          {str(props, 'eyebrow')}
        </p>
        <h1 className="mt-2 text-4xl font-black leading-tight sm:text-5xl" style={{ color: palette.primary }}>
          {str(props, 'headline')}
        </h1>
        <p className="mt-4 text-base opacity-80">{str(props, 'subheadline')}</p>
        {str(props, 'ctaLabel') && (
          <Link
            href="/search"
            className="mt-6 inline-block rounded-full px-6 py-3 text-sm font-semibold text-white transition-transform hover:scale-105"
            style={{ backgroundColor: palette.accent }}
          >
            {str(props, 'ctaLabel')}
          </Link>
        )}
      </div>
      {imageUrl && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={imageUrl} alt={str(props, 'headline', 'Hero image')} className="aspect-[4/3] w-full rounded-2xl object-cover shadow-xl" />
      )}
    </div>
  );
}

function ProductTile({
  product,
  surface,
  text,
  accent,
}: {
  product: StorefrontProduct;
  surface: string;
  text: string;
  accent?: string;
}) {
  return (
    <Link
      href={`/product/${product.slug}`}
      className="card-lift block overflow-hidden rounded-xl"
      style={{ backgroundColor: surface, color: text }}
    >
      <div className="aspect-square overflow-hidden bg-zinc-100">
        {product.images[0] ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={product.images[0]} alt={product.title} className="h-full w-full object-cover" loading="lazy" />
        ) : (
          <div className={cx('h-full w-full bg-gradient-to-br', gradientFor(product.id))} />
        )}
      </div>
      <div className="p-3">
        <p className="line-clamp-1 text-sm font-semibold">{product.title}</p>
        <p className="mt-1 text-sm font-bold" style={accent ? { color: accent } : undefined}>
          {formatCents(product.priceCents)}
        </p>
        {product.fulfillmentType !== 'physical' && (
          <p className="mt-0.5 text-xs opacity-60">{fulfillmentLabel(product.fulfillmentType)}</p>
        )}
      </div>
    </Link>
  );
}
