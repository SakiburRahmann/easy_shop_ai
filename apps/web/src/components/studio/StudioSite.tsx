'use client';

/**
 * Studio site renderer.
 *
 * Renders a seller-authored `SiteDocument` (merged from the Mercato Studio
 * builder) using EasyShopAI's real shop, catalog and delivery data. Commerce is
 * never duplicated here: catalog sections read the live product list, "add to
 * cart" links go to the existing per-shop cart, and checkout is the server-side
 * COD endpoint. A section only ever shows copy the seller wrote or facts the
 * database returned.
 *
 * The same component renders the customer storefront and the editor canvas —
 * `editable` adds selection outlines and disables navigation.
 */
import { useMemo, useState, type CSSProperties } from 'react';
import Link from 'next/link';
import {
  contrastRatio,
  productAvailableStock,
  productSoldOut,
  type Category,
  type ProductPublic,
  type Shop,
  type SiteDocument,
  type SiteElement,
  type SiteElementStyle,
  type SiteItem,
  type SiteSection,
  type ThemeTokens,
} from '@easyshop/shared';
import { money } from '@/lib/api';
import { Icon } from '@/lib/icons';
import { ProductTile } from '@/components/market/product-tile';

export interface StudioSiteProps {
  shop: Shop;
  products: ProductPublic[];
  categories: Category[];
  doc: SiteDocument;
  page: string;
  onNavigate: (page: string) => void;
  onOpenAssistant?: () => void;
  cartUnits?: number;
  editable?: boolean;
  selectedSectionId?: string | null;
  onSelectSection?: (sectionId: string) => void;
}

const MAX_WIDTH = 'mx-auto w-full max-w-[1180px] px-5 sm:px-8';

/* ───────────────────────────────── palette ─────────────────────────────── */

function clampByte(value: number): number {
  return Math.max(0, Math.min(255, Math.round(value)));
}

function shade(hex: string, amount: number): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return hex;
  const channels = [0, 2, 4].map((offset) => parseInt(clean.slice(offset, offset + 2), 16));
  return `#${channels
    .map((channel) => clampByte(channel + (amount > 0 ? 255 - channel : channel) * amount))
    .map((channel) => channel.toString(16).padStart(2, '0'))
    .join('')}`;
}

interface Band {
  bg: string;
  fg: string;
  muted: string;
  border: string;
}

/** Black or white text for a given background, by contrast. */
function readableOn(hex: string): string {
  try {
    return contrastRatio(hex, '#ffffff') >= 3 ? '#ffffff' : '#111214';
  } catch {
    return '#111214';
  }
}

function band(tokens: ThemeTokens, value: SiteSection['background']): Band {
  const light = (hex: string) => {
    const clean = hex.replace('#', '');
    if (clean.length !== 6) return true;
    const [r, g, b] = [0, 2, 4].map((o) => parseInt(clean.slice(o, o + 2), 16)) as number[];
    return ((r ?? 0) * 299 + (g ?? 0) * 587 + (b ?? 0) * 114) / 1000 > 140;
  };
  if (value === 'accent') {
    const fg = readableOn(tokens.primary);
    return {
      bg: tokens.primary,
      fg,
      muted: fg === '#ffffff' ? 'rgba(255,255,255,.82)' : 'rgba(17,18,20,.7)',
      border: fg === '#ffffff' ? 'rgba(255,255,255,.28)' : 'rgba(17,18,20,.2)',
    };
  }
  if (value === 'ink') {
    return {
      bg: tokens.ink,
      fg: tokens.surface,
      muted: 'rgba(255,255,255,.72)',
      border: 'rgba(255,255,255,.22)',
    };
  }
  if (value === 'surface') {
    const bg = light(tokens.surface) ? shade(tokens.surface, -0.045) : shade(tokens.surface, 0.08);
    return { bg, fg: tokens.ink, muted: tokens.muted, border: shade(bg, light(bg) ? -0.12 : 0.16) };
  }
  return {
    bg: tokens.surface,
    fg: tokens.ink,
    muted: tokens.muted,
    border: shade(tokens.surface, -0.1),
  };
}

function radiusPx(tokens: ThemeTokens): number {
  return tokens.radius === 'sharp' ? 0 : tokens.radius === 'round' ? 18 : 10;
}

function fontFamily(tokens: ThemeTokens): string {
  return tokens.font === 'serif'
    ? 'var(--font-display), Georgia, "Times New Roman", serif'
    : 'var(--font-inter), system-ui, sans-serif';
}

/* ───────────────────────────────── buttons ─────────────────────────────── */

function Cta({
  label,
  page,
  onNavigate,
  primary,
  band: bandValue,
  variant = 'solid',
  editable,
}: {
  label: string;
  page?: string;
  onNavigate: (page: string) => void;
  primary: string;
  band: Band;
  variant?: 'solid' | 'outline';
  editable?: boolean;
}) {
  if (!label) return null;
  const solid = variant === 'solid';
  return (
    <button
      type="button"
      onClick={() => {
        if (editable) return;
        if (page) onNavigate(page);
      }}
      className="inline-flex h-10 items-center gap-1.5 px-4 text-[12.5px] font-semibold transition hover:opacity-90"
      style={{
        borderRadius: 999,
        backgroundColor: solid ? primary : 'transparent',
        color: solid ? readableOn(primary) : bandValue.fg,
        border: solid ? '1px solid transparent' : `1px solid ${bandValue.border}`,
      }}
    >
      {label}
      <Icon.ArrowRight size={13} />
    </button>
  );
}

function EmptyLine({ text, color }: { text: string; color: string }) {
  return (
    <p className="text-[12.5px]" style={{ color }}>
      {text}
    </p>
  );
}

/* ───────────────────────────────── elements ────────────────────────────── */

function elementStyle(style: SiteElementStyle | undefined, tokens: ThemeTokens): CSSProperties {
  if (!style) return {};
  return {
    color: style.textColor,
    backgroundColor: style.backgroundColor,
    fontFamily:
      style.fontFamily === 'serif'
        ? 'var(--font-display), Georgia, serif'
        : style.fontFamily === 'mono'
          ? 'ui-monospace, SFMono-Regular, monospace'
          : undefined,
    fontSize: style.fontSizePx ? `${style.fontSizePx}px` : undefined,
    fontWeight: style.fontWeight ? Number(style.fontWeight) : undefined,
    fontStyle: style.fontStyle,
    textAlign: style.textAlign,
    lineHeight: style.lineHeight,
    letterSpacing: style.letterSpacingEm != null ? `${style.letterSpacingEm}em` : undefined,
    textTransform: style.textTransform,
    paddingTop: style.paddingTopPx,
    paddingBottom: style.paddingBottomPx,
    paddingLeft: style.paddingXPx,
    paddingRight: style.paddingXPx,
    marginBottom: style.marginBottomPx,
    borderRadius: style.borderRadiusPx ?? radiusPx(tokens),
  };
}

function embedUrl(url: string): string | null {
  try {
    const parsed = new URL(url);
    if (parsed.hostname.includes('youtu')) {
      const id =
        parsed.searchParams.get('v') ??
        (parsed.hostname === 'youtu.be'
          ? parsed.pathname.slice(1)
          : parsed.pathname.split('/').pop());
      return id ? `https://www.youtube.com/embed/${id}` : null;
    }
    if (parsed.hostname.includes('vimeo')) {
      const id = parsed.pathname.split('/').filter(Boolean).pop();
      return id ? `https://player.vimeo.com/video/${id}` : null;
    }
    return null;
  } catch {
    return null;
  }
}

function ElementView({
  element,
  tokens,
  onNavigate,
  editable,
}: {
  element: SiteElement;
  tokens: ThemeTokens;
  onNavigate: (page: string) => void;
  editable?: boolean;
}) {
  const style = elementStyle(element.style, tokens);
  const hiddenOnMobile = element.style?.hideOnMobile ? 'hidden sm:block' : '';
  const hiddenOnDesktop = element.style?.hideOnDesktop ? 'sm:hidden' : '';

  switch (element.type) {
    case 'heading':
    case 'badge':
      return (
        <p
          className={`${element.type === 'badge' ? 'text-[11px] font-bold uppercase tracking-[0.16em]' : 'text-[28px] font-semibold leading-tight tracking-[-0.02em]'} ${hiddenOnMobile} ${hiddenOnDesktop}`}
          style={style}
        >
          {element.content}
        </p>
      );
    case 'text':
      return (
        <div
          className={`text-[13.5px] leading-[1.75] ${hiddenOnMobile} ${hiddenOnDesktop}`}
          style={style}
        >
          {(element.content ?? '').split('\n').map((line, index) => (
            <p key={index} className={index ? 'mt-2' : ''}>
              {line}
            </p>
          ))}
        </div>
      );
    case 'button':
      return (
        <Cta
          label={element.content ?? 'Shop now'}
          page={element.ctaPage}
          onNavigate={onNavigate}
          primary={tokens.primary}
          band={{ bg: 'transparent', fg: tokens.ink, muted: tokens.muted, border: tokens.muted }}
          variant={element.buttonVariant === 'outline' ? 'outline' : 'solid'}
          editable={editable}
        />
      );
    case 'image':
      return element.imageUrl ? (
        <img
          src={element.imageUrl}
          alt={element.content ?? ''}
          loading="lazy"
          className={`w-full object-cover ${hiddenOnMobile} ${hiddenOnDesktop}`}
          style={{ ...style, borderRadius: element.style?.borderRadiusPx ?? radiusPx(tokens) }}
        />
      ) : (
        <div
          className="flex aspect-[4/3] w-full items-center justify-center text-[11px]"
          style={{ backgroundColor: shade(tokens.surface, -0.06), color: tokens.muted }}
        >
          Image
        </div>
      );
    case 'divider':
      return (
        <hr
          className={`w-full border-0 border-t ${hiddenOnMobile} ${hiddenOnDesktop}`}
          style={{ ...style, borderColor: tokens.muted }}
        />
      );
    case 'spacer':
      return <div aria-hidden="true" style={{ height: element.spacerHeightPx ?? 48 }} />;
    case 'feature-card':
      return (
        <div
          className={`border p-5 ${hiddenOnMobile} ${hiddenOnDesktop}`}
          style={{
            ...style,
            borderColor: shade(tokens.surface, -0.12),
            borderRadius: element.style?.borderRadiusPx ?? radiusPx(tokens),
          }}
        >
          <p className="text-[14px] font-semibold">{element.content}</p>
          {element.subContent ? (
            <p className="mt-1.5 text-[12.5px] leading-relaxed" style={{ color: tokens.muted }}>
              {element.subContent}
            </p>
          ) : null}
        </div>
      );
    case 'pricing-tier':
      return (
        <div
          className={`flex flex-col gap-2 border p-5 ${hiddenOnMobile} ${hiddenOnDesktop}`}
          style={{
            ...style,
            borderColor: shade(tokens.surface, -0.12),
            borderRadius: element.style?.borderRadiusPx ?? radiusPx(tokens),
          }}
        >
          {element.badge ? (
            <span
              className="w-fit text-[10px] font-bold uppercase tracking-[0.14em]"
              style={{ color: tokens.primary }}
            >
              {element.badge}
            </span>
          ) : null}
          <p className="text-[15px] font-semibold">{element.content}</p>
          {element.subContent ? (
            <p className="text-[12.5px]" style={{ color: tokens.muted }}>
              {element.subContent}
            </p>
          ) : null}
        </div>
      );
    case 'video-embed': {
      const src = element.imageUrl
        ? embedUrl(element.imageUrl)
        : element.externalUrl
          ? embedUrl(element.externalUrl)
          : null;
      return src ? (
        <div
          className="aspect-video w-full overflow-hidden"
          style={{ borderRadius: element.style?.borderRadiusPx ?? radiusPx(tokens) }}
        >
          <iframe
            src={src}
            title={element.content ?? 'Video'}
            allowFullScreen
            className="h-full w-full border-0"
          />
        </div>
      ) : (
        <EmptyLine text="Add a YouTube or Vimeo link in the inspector." color={tokens.muted} />
      );
    }
    default:
      return null;
  }
}

/* ───────────────────────────────── sections ────────────────────────────── */

function ItemCard({ item, tokens }: { item: SiteItem; tokens: ThemeTokens }) {
  const radius = radiusPx(tokens);
  return (
    <div
      className="flex flex-col overflow-hidden border"
      style={{ borderColor: shade(tokens.surface, -0.12), borderRadius: radius }}
    >
      {item.imageUrl ? (
        <img
          src={item.imageUrl}
          alt={item.title}
          loading="lazy"
          className="aspect-[4/3] w-full object-cover"
        />
      ) : null}
      <div className="flex flex-1 flex-col gap-1.5 p-4">
        <div className="flex items-baseline justify-between gap-2">
          <p className="text-[13.5px] font-semibold leading-snug">{item.title}</p>
          {item.badge ? (
            <span
              className="shrink-0 text-[10px] font-bold uppercase tracking-[0.12em]"
              style={{ color: tokens.primary }}
            >
              {item.badge}
            </span>
          ) : null}
        </div>
        {item.subtitle ? (
          <p className="text-[11.5px]" style={{ color: tokens.muted }}>
            {item.subtitle}
          </p>
        ) : null}
        {item.body ? (
          <p className="text-[12.5px] leading-[1.7]" style={{ color: tokens.muted }}>
            {item.body}
          </p>
        ) : null}
      </div>
    </div>
  );
}

function CatalogGrid({
  products,
  columns,
  slug,
}: {
  products: ProductPublic[];
  columns: number;
  slug: string;
}) {
  return (
    <div
      className={`grid gap-x-4 gap-y-6 ${
        columns >= 4
          ? 'grid-cols-2 sm:grid-cols-4'
          : columns === 3
            ? 'grid-cols-2 sm:grid-cols-3'
            : 'grid-cols-1 sm:grid-cols-2'
      }`}
    >
      {products.map((product) => (
        <ProductTile
          key={product.id}
          product={product}
          href={`/product?id=${product.id}&shop=${slug}`}
        />
      ))}
    </div>
  );
}

function ShopCatalog({
  products,
  categories,
  columns,
  slug,
  tokens,
  band: bandValue,
}: {
  products: ProductPublic[];
  categories: Category[];
  columns: number;
  slug: string;
  tokens: ThemeTokens;
  band: Band;
}) {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('all');
  const [sort, setSort] = useState('newest');

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const list = products.filter((product) => {
      const inCategory = category === 'all' || product.categoryId === category;
      const matches =
        !needle ||
        product.name.toLowerCase().includes(needle) ||
        (product.description ?? '').toLowerCase().includes(needle);
      return inCategory && matches;
    });
    if (sort === 'price_asc') list.sort((a, b) => a.price - b.price);
    else if (sort === 'price_desc') list.sort((a, b) => b.price - a.price);
    return list;
  }, [products, query, category, sort]);

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center gap-2">
        <label
          className="flex h-10 min-w-[180px] flex-1 items-center gap-2 border px-3"
          style={{ borderColor: bandValue.border, borderRadius: radiusPx(tokens) }}
        >
          <Icon.Search size={14} className="shrink-0" />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search this shop"
            aria-label="Search products"
            className="min-w-0 flex-1 bg-transparent text-[12.5px] outline-none"
          />
        </label>
        <select
          value={category}
          onChange={(event) => setCategory(event.target.value)}
          aria-label="Filter by category"
          className="h-10 cursor-pointer border bg-transparent px-3 text-[12.5px] font-medium outline-none"
          style={{ borderColor: bandValue.border, borderRadius: radiusPx(tokens) }}
        >
          <option value="all">All categories</option>
          {categories.map((entry) => (
            <option key={entry.id} value={entry.id}>
              {entry.name}
            </option>
          ))}
        </select>
        <select
          value={sort}
          onChange={(event) => setSort(event.target.value)}
          aria-label="Sort products"
          className="h-10 cursor-pointer border bg-transparent px-3 text-[12.5px] font-medium outline-none"
          style={{ borderColor: bandValue.border, borderRadius: radiusPx(tokens) }}
        >
          <option value="newest">Newest</option>
          <option value="price_asc">Price: low to high</option>
          <option value="price_desc">Price: high to low</option>
        </select>
      </div>

      {visible.length ? (
        <CatalogGrid products={visible} columns={columns} slug={slug} />
      ) : (
        <EmptyLine text="No products match that filter yet." color={bandValue.muted} />
      )}
    </div>
  );
}

function SectionBody({
  section,
  shop,
  products,
  categories,
  tokens,
  band: bandValue,
  onNavigate,
  editable,
}: {
  section: SiteSection;
  shop: Shop;
  products: ProductPublic[];
  categories: Category[];
  tokens: ThemeTokens;
  band: Band;
  onNavigate: (page: string) => void;
  editable?: boolean;
}) {
  const columns = section.columns ?? 3;
  const items = (section.items ?? []).filter((item) => item.title || item.body || item.imageUrl);

  switch (section.type) {
    case 'hero': {
      const heroImage =
        section.imageUrl ?? products.find((product) => product.images[0])?.images[0];
      return (
        <div
          className={`${MAX_WIDTH} grid items-center gap-8 ${heroImage ? 'md:grid-cols-[1.05fr_0.95fr]' : ''}`}
        >
          <div className="flex flex-col items-start gap-3">
            {section.eyebrow ? (
              <span
                className="text-[10.5px] font-bold uppercase tracking-[0.2em]"
                style={{ color: bandValue.muted }}
              >
                {section.eyebrow}
              </span>
            ) : null}
            <h1 className="text-[34px] font-extrabold leading-[1.04] tracking-[-0.04em] sm:text-[46px]">
              {section.heading ?? shop.name}
            </h1>
            {section.subheading ? (
              <p
                className="max-w-[46ch] text-[13.5px] leading-[1.7]"
                style={{ color: bandValue.muted }}
              >
                {section.subheading}
              </p>
            ) : null}
            <div className="mt-2 flex flex-wrap gap-2.5">
              <Cta
                label={section.ctaLabel ?? ''}
                page={section.ctaPage}
                onNavigate={onNavigate}
                primary={section.background === 'accent' ? tokens.ink : tokens.primary}
                band={bandValue}
                editable={editable}
              />
              <Cta
                label={section.secondaryCtaLabel ?? ''}
                page={section.secondaryCtaPage}
                onNavigate={onNavigate}
                primary={tokens.primary}
                band={bandValue}
                variant="outline"
                editable={editable}
              />
            </div>
          </div>
          {heroImage ? (
            <img
              src={heroImage}
              alt=""
              className="aspect-[4/3] w-full object-cover"
              style={{ borderRadius: radiusPx(tokens) }}
            />
          ) : null}
        </div>
      );
    }

    case 'featured-catalog':
      return (
        <div className={MAX_WIDTH}>
          <SectionHead section={section} band={bandValue} />
          {products.length ? (
            <CatalogGrid
              products={products.slice(0, columns * 2)}
              columns={columns}
              slug={shop.slug}
            />
          ) : (
            <EmptyLine
              text="Add products to your catalog to fill this section."
              color={bandValue.muted}
            />
          )}
          {section.ctaLabel ? (
            <div className="mt-6">
              <Cta
                label={section.ctaLabel}
                page={section.ctaPage}
                onNavigate={onNavigate}
                primary={tokens.primary}
                band={bandValue}
                editable={editable}
              />
            </div>
          ) : null}
        </div>
      );

    case 'shop-catalog':
      return (
        <div className={MAX_WIDTH}>
          <SectionHead section={section} band={bandValue} />
          <ShopCatalog
            products={products}
            categories={categories}
            columns={columns}
            slug={shop.slug}
            tokens={tokens}
            band={bandValue}
          />
        </div>
      );

    case 'editorial-banner':
      return (
        <div className={`${MAX_WIDTH} grid items-center gap-8 md:grid-cols-2`}>
          <img
            src={section.imageUrl ?? products.find((product) => product.images[0])?.images[0] ?? ''}
            alt=""
            className="aspect-[5/4] w-full object-cover"
            style={{
              borderRadius: radiusPx(tokens),
              backgroundColor: shade(tokens.surface, -0.05),
            }}
          />
          <div className="flex flex-col items-start gap-3">
            {section.eyebrow ? (
              <span
                className="text-[10.5px] font-bold uppercase tracking-[0.18em]"
                style={{ color: bandValue.muted }}
              >
                {section.eyebrow}
              </span>
            ) : null}
            <h2 className="text-[27px] font-bold leading-tight tracking-[-0.03em]">
              {section.heading}
            </h2>
            {section.body ? (
              <div className="text-[13px] leading-[1.75]" style={{ color: bandValue.muted }}>
                {section.body.split('\n').map((line, index) => (
                  <p key={index} className={index ? 'mt-2' : ''}>
                    {line}
                  </p>
                ))}
              </div>
            ) : null}
            <Cta
              label={section.ctaLabel ?? ''}
              page={section.ctaPage}
              onNavigate={onNavigate}
              primary={tokens.primary}
              band={bandValue}
              editable={editable}
            />
          </div>
        </div>
      );

    case 'collage-gallery': {
      const images = items.length
        ? items.map((item) => item.imageUrl).filter((url): url is string => Boolean(url))
        : products
            .map((product) => product.images[0])
            .filter((url): url is string => Boolean(url))
            .slice(0, 4);
      return (
        <div className={MAX_WIDTH}>
          <SectionHead section={section} band={bandValue} />
          {images.length ? (
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              {images.slice(0, 4).map((src, index) => (
                <img
                  key={`${src}-${index}`}
                  src={src}
                  alt=""
                  loading="lazy"
                  className={`w-full object-cover ${index === 0 ? 'col-span-2 aspect-[16/10]' : 'aspect-square'}`}
                  style={{ borderRadius: radiusPx(tokens) }}
                />
              ))}
            </div>
          ) : (
            <EmptyLine text="Add photos to the collage in the inspector." color={bandValue.muted} />
          )}
        </div>
      );
    }

    case 'feature-highlights':
      return (
        <div className={MAX_WIDTH}>
          <SectionHead section={section} band={bandValue} />
          <div
            className={`grid gap-x-8 gap-y-5 ${columns >= 3 ? 'md:grid-cols-3' : 'md:grid-cols-2'}`}
          >
            {items.map((item) => (
              <div
                key={item.id}
                className="border-t pt-3"
                style={{ borderColor: bandValue.border }}
              >
                <p className="text-[13.5px] font-semibold">{item.title}</p>
                {item.subtitle ? (
                  <p
                    className="mt-1 text-[12.5px] leading-relaxed"
                    style={{ color: bandValue.muted }}
                  >
                    {item.subtitle}
                  </p>
                ) : null}
                {item.body ? (
                  <p
                    className="mt-1 text-[12.5px] leading-relaxed"
                    style={{ color: bandValue.muted }}
                  >
                    {item.body}
                  </p>
                ) : null}
              </div>
            ))}
          </div>
        </div>
      );

    case 'testimonials':
    case 'pricing-table':
    case 'blog-feed':
      return (
        <div className={MAX_WIDTH}>
          <SectionHead section={section} band={bandValue} />
          {items.length ? (
            <div
              className={`grid gap-4 ${columns >= 3 ? 'sm:grid-cols-2 lg:grid-cols-3' : 'sm:grid-cols-2'}`}
            >
              {items.map((item) => (
                <ItemCard key={item.id} item={item} tokens={tokens} />
              ))}
            </div>
          ) : (
            <EmptyLine
              text={
                section.type === 'blog-feed'
                  ? 'No posts yet — add one in the inspector.'
                  : 'Add a card in the inspector.'
              }
              color={bandValue.muted}
            />
          )}
        </div>
      );

    case 'faq-accordion':
      return (
        <div className={`${MAX_WIDTH} max-w-[820px]`}>
          <SectionHead section={section} band={bandValue} />
          <div className="divide-y border-y" style={{ borderColor: bandValue.border }}>
            {items.map((item) => (
              <details key={item.id} className="group py-3.5">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-3 text-[13.5px] font-semibold">
                  {item.title}
                  <Icon.Chevron size={14} className="shrink-0 transition group-open:rotate-180" />
                </summary>
                {item.body ? (
                  <p
                    className="mt-2 whitespace-pre-line text-[12.5px] leading-[1.75]"
                    style={{ color: bandValue.muted }}
                  >
                    {item.body}
                  </p>
                ) : null}
              </details>
            ))}
          </div>
        </div>
      );

    case 'rich-text':
      return (
        <div className={`${MAX_WIDTH} max-w-[760px] text-center`}>
          {section.eyebrow ? (
            <p
              className="text-[10.5px] font-bold uppercase tracking-[0.2em]"
              style={{ color: bandValue.muted }}
            >
              {section.eyebrow}
            </p>
          ) : null}
          <h2 className="mt-2 text-[28px] font-bold leading-tight tracking-[-0.03em]">
            {section.heading}
          </h2>
          {section.body ? (
            <div className="mt-3 text-[13.5px] leading-[1.8]" style={{ color: bandValue.muted }}>
              {section.body.split('\n').map((line, index) => (
                <p key={index} className={index ? 'mt-2' : ''}>
                  {line}
                </p>
              ))}
            </div>
          ) : null}
          {section.ctaLabel ? (
            <div className="mt-5 flex justify-center">
              <Cta
                label={section.ctaLabel}
                page={section.ctaPage}
                onNavigate={onNavigate}
                primary={tokens.primary}
                band={bandValue}
                editable={editable}
              />
            </div>
          ) : null}
        </div>
      );

    case 'stats-bar':
      return (
        <div className={MAX_WIDTH}>
          <SectionHead section={section} band={bandValue} />
          <div
            className={`grid gap-5 ${items.length >= 4 || columns >= 4 ? 'grid-cols-2 md:grid-cols-4' : 'grid-cols-2 md:grid-cols-3'}`}
          >
            {items.map((item) => (
              <div key={item.id}>
                <p className="text-[26px] font-extrabold tracking-[-0.03em]">{item.title}</p>
                <p className="mt-0.5 text-[11.5px]" style={{ color: bandValue.muted }}>
                  {item.subtitle}
                </p>
              </div>
            ))}
          </div>
        </div>
      );

    case 'video-showcase': {
      const src = section.videoUrl ? embedUrl(section.videoUrl) : null;
      return (
        <div className={`${MAX_WIDTH} max-w-[900px]`}>
          <SectionHead section={section} band={bandValue} />
          {src ? (
            <div
              className="aspect-video w-full overflow-hidden"
              style={{ borderRadius: radiusPx(tokens) }}
            >
              <iframe
                src={src}
                title={section.heading ?? 'Video'}
                allowFullScreen
                className="h-full w-full border-0"
              />
            </div>
          ) : (
            <EmptyLine
              text="Paste a YouTube or Vimeo link in the inspector."
              color={bandValue.muted}
            />
          )}
        </div>
      );
    }

    case 'about-story':
      return (
        <div
          className={`${MAX_WIDTH} grid gap-8 ${section.imageUrl ? 'md:grid-cols-[0.9fr_1.1fr]' : ''}`}
        >
          {section.imageUrl ? (
            <img
              src={section.imageUrl}
              alt=""
              className="aspect-[4/5] w-full object-cover"
              style={{ borderRadius: radiusPx(tokens) }}
            />
          ) : null}
          <div>
            <SectionHead section={section} band={bandValue} align="left" />
            {section.body ? (
              <div className="text-[13.5px] leading-[1.8]" style={{ color: bandValue.muted }}>
                {section.body.split('\n').map((line, index) => (
                  <p key={index} className={index ? 'mt-2.5' : ''}>
                    {line}
                  </p>
                ))}
              </div>
            ) : null}
            {items.length ? (
              <dl className="mt-6 divide-y border-t" style={{ borderColor: bandValue.border }}>
                {items.map((item) => (
                  <div key={item.id} className="flex items-start justify-between gap-4 py-2.5">
                    <dt
                      className="text-[11.5px] font-semibold uppercase tracking-[0.1em]"
                      style={{ color: bandValue.muted }}
                    >
                      {item.title}
                    </dt>
                    <dd className="text-right text-[12.5px]">{item.subtitle ?? item.body}</dd>
                  </div>
                ))}
              </dl>
            ) : null}
          </div>
        </div>
      );

    case 'contact-panel': {
      const zones = shop.deliveryRules.zones;
      return (
        <div className={`${MAX_WIDTH} grid gap-8 md:grid-cols-2`}>
          <div>
            <SectionHead section={section} band={bandValue} align="left" />
            <ul className="flex flex-col gap-2.5 text-[13px]">
              {shop.contact.phone ? (
                <li className="flex items-center gap-2">
                  <Icon.Phone size={13} /> {shop.contact.phone}
                </li>
              ) : null}
              {shop.contact.email ? (
                <li className="flex items-center gap-2">
                  <Icon.Globe size={13} /> {shop.contact.email}
                </li>
              ) : null}
              {shop.contact.facebook ? (
                <li className="flex items-center gap-2">
                  <Icon.Globe size={13} /> {shop.contact.facebook}
                </li>
              ) : null}
              {!shop.contact.phone && !shop.contact.email && !shop.contact.facebook ? (
                <li style={{ color: bandValue.muted }}>Add a phone or email in Store settings.</li>
              ) : null}
            </ul>
          </div>
          <div
            className="border-t pt-4 md:border-l md:border-t-0 md:pl-8 md:pt-0"
            style={{ borderColor: bandValue.border }}
          >
            <p
              className="text-[11px] font-bold uppercase tracking-[0.14em]"
              style={{ color: bandValue.muted }}
            >
              Delivery
            </p>
            {zones.length ? (
              <ul className="mt-2 flex flex-col gap-1.5 text-[12.5px]">
                {zones.map((zone) => (
                  <li key={zone.name} className="flex justify-between gap-3">
                    <span>{zone.name}</span>
                    <span style={{ color: bandValue.muted }}>
                      {money(zone.charge)} · {zone.etaDays}d
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-2 text-[12.5px]" style={{ color: bandValue.muted }}>
                Charges are confirmed by the shop.
              </p>
            )}
            {shop.policies.returnPolicy ? (
              <p
                className="mt-4 border-t pt-3 text-[12px] leading-relaxed"
                style={{ borderColor: bandValue.border, color: bandValue.muted }}
              >
                {shop.policies.returnPolicy}
              </p>
            ) : null}
          </div>
        </div>
      );
    }

    case 'element-canvas': {
      const elements = section.elements ?? [];
      return (
        <div className={MAX_WIDTH}>
          <SectionHead section={section} band={bandValue} />
          <div className={`grid gap-5 ${columns >= 3 ? 'md:grid-cols-3' : 'md:grid-cols-2'}`}>
            {elements.map((element) => (
              <div key={element.id}>
                <ElementView
                  element={element}
                  tokens={tokens}
                  onNavigate={onNavigate}
                  editable={editable}
                />
              </div>
            ))}
          </div>
          {!elements.length ? (
            <EmptyLine text="Add elements in the inspector." color={bandValue.muted} />
          ) : null}
        </div>
      );
    }

    default:
      return null;
  }
}

function SectionHead({
  section,
  band: bandValue,
  align = 'left',
}: {
  section: SiteSection;
  band: Band;
  align?: 'left' | 'center';
}) {
  if (!section.eyebrow && !section.heading && !section.subheading) return null;
  return (
    <div className={`mb-6 ${align === 'center' ? 'text-center' : ''}`}>
      {section.eyebrow ? (
        <p
          className="text-[10.5px] font-bold uppercase tracking-[0.18em]"
          style={{ color: bandValue.muted }}
        >
          {section.eyebrow}
        </p>
      ) : null}
      {section.heading ? (
        <h2 className="mt-1.5 text-[26px] font-bold leading-tight tracking-[-0.03em] sm:text-[30px]">
          {section.heading}
        </h2>
      ) : null}
      {section.subheading ? (
        <p
          className={`mt-2 max-w-[62ch] text-[13px] leading-[1.7] ${align === 'center' ? 'mx-auto' : ''}`}
          style={{ color: bandValue.muted }}
        >
          {section.subheading}
        </p>
      ) : null}
    </div>
  );
}

/* ───────────────────────────────── chrome ──────────────────────────────── */

function SiteChrome({
  shop,
  doc,
  page,
  onNavigate,
  onOpenAssistant,
  cartUnits,
  editable,
}: {
  shop: Shop;
  doc: SiteDocument;
  page: string;
  onNavigate: (page: string) => void;
  onOpenAssistant?: () => void;
  cartUnits?: number;
  editable?: boolean;
}) {
  const tokens = doc.tokens;
  const header = doc.header;
  const nav = header.nav.filter((link) => link.label && link.page);
  const centered = header.layout === 'centered';
  const minimal = header.layout === 'minimal';
  const radius = radiusPx(tokens);

  const brand = (
    <button
      type="button"
      onClick={() => !editable && onNavigate('home')}
      className="flex min-w-0 items-center gap-2.5"
    >
      {shop.logoUrl ? (
        <img
          src={shop.logoUrl}
          alt=""
          className="h-8 w-8 object-cover"
          style={{ borderRadius: radius }}
        />
      ) : (
        <span
          className="flex h-8 w-8 items-center justify-center text-[12px] font-bold"
          style={{
            backgroundColor: tokens.primary,
            color: readableOn(tokens.primary),
            borderRadius: radius,
          }}
        >
          {shop.name.slice(0, 1).toUpperCase()}
        </span>
      )}
      <span className="truncate text-[14.5px] font-bold tracking-[-0.02em]">{shop.name}</span>
    </button>
  );

  const navLinks = nav.map((link) => (
    <button
      key={`${link.page}-${link.label}`}
      type="button"
      onClick={() => !editable && onNavigate(link.page)}
      className="whitespace-nowrap transition hover:opacity-70"
      style={{
        fontWeight: link.page === page ? 700 : 500,
        textDecoration: link.page === page ? 'underline' : 'none',
        textUnderlineOffset: 6,
      }}
    >
      {link.label}
    </button>
  ));

  const actions = (
    <div className="flex shrink-0 items-center gap-1.5">
      {header.showAi && onOpenAssistant ? (
        <button
          type="button"
          onClick={() => !editable && onOpenAssistant()}
          className="flex h-8 items-center gap-1.5 px-2.5 text-[11.5px] font-semibold"
          style={{
            color: tokens.primary,
            border: `1px solid ${shade(tokens.surface, -0.14)}`,
            borderRadius: 999,
          }}
        >
          <Icon.Spark size={12} />
          Ask AI
        </button>
      ) : null}
      {header.showCart ? (
        <Link
          href={editable ? '#' : `/cart?shop=${shop.slug}`}
          onClick={(event) => editable && event.preventDefault()}
          className="flex h-8 items-center gap-1.5 px-2.5 text-[11.5px] font-semibold"
          style={{
            backgroundColor: tokens.primary,
            color: readableOn(tokens.primary),
            borderRadius: 999,
          }}
        >
          <Icon.Bag size={12} />
          Cart{typeof cartUnits === 'number' && cartUnits > 0 ? ` (${cartUnits})` : ''}
        </Link>
      ) : null}
    </div>
  );

  return (
    <>
      {doc.announcement?.enabled && doc.announcement.text ? (
        <div
          className="w-full px-4 py-2 text-center text-[11.5px] font-medium"
          style={{ backgroundColor: tokens.ink, color: tokens.surface }}
        >
          {doc.announcement.text}
        </div>
      ) : null}

      <header
        className={`z-30 w-full border-b ${header.sticky ? 'sticky top-0' : ''}`}
        style={{
          backgroundColor: tokens.surface,
          color: tokens.ink,
          borderColor: shade(tokens.surface, -0.1),
        }}
      >
        {/* Centered layout stacks the brand row above a centered nav; the other
            layouts keep one row with the nav pushed to the middle. */}
        {centered ? (
          <div className={`${MAX_WIDTH} flex flex-col gap-2 py-3.5`}>
            <div className="flex items-center justify-between gap-4">
              {brand}
              {!minimal ? actions : null}
            </div>
            <nav className="flex flex-wrap items-center justify-center gap-5 text-[12.5px] font-medium">
              {navLinks}
            </nav>
          </div>
        ) : (
          <div className={`${MAX_WIDTH} flex h-[62px] items-center gap-4`}>
            {brand}
            <nav className="mx-auto hidden items-center gap-5 text-[12.5px] font-medium sm:flex">
              {navLinks}
            </nav>
            {!minimal ? actions : null}
          </div>
        )}
      </header>
    </>
  );
}

/* ───────────────────────────────── root ────────────────────────────────── */

export function StudioSite({
  shop,
  products,
  categories,
  doc,
  page,
  onNavigate,
  onOpenAssistant,
  cartUnits,
  editable = false,
  selectedSectionId,
  onSelectSection,
}: StudioSiteProps) {
  const tokens = doc.tokens;
  const sections = (doc.pages[page] ?? []).filter((section) => section.visible);
  const customPage = doc.customPages.find((entry) => entry.slug === page);
  const known = page in doc.pages || Boolean(customPage);

  return (
    <div
      className="flex min-h-full flex-col"
      style={{ backgroundColor: tokens.surface, color: tokens.ink, fontFamily: fontFamily(tokens) }}
    >
      <SiteChrome
        shop={shop}
        doc={doc}
        page={page}
        onNavigate={onNavigate}
        onOpenAssistant={onOpenAssistant}
        cartUnits={cartUnits}
        editable={editable}
      />

      <main className="flex-1">
        {!known ? (
          <div className={`${MAX_WIDTH} py-24 text-center`}>
            <p className="text-[15px] font-semibold">This page is not on the site yet</p>
            <p className="mt-1 text-[12.5px]" style={{ color: tokens.muted }}>
              {editable ? 'Add it in the page tabs.' : 'Use the navigation above.'}
            </p>
          </div>
        ) : sections.length === 0 ? (
          <div className={`${MAX_WIDTH} py-24 text-center`}>
            <p className="text-[13px]" style={{ color: tokens.muted }}>
              This page has no visible sections.
            </p>
          </div>
        ) : (
          sections.map((section) => {
            const palette = band(tokens, section.background);
            const selected = editable && selectedSectionId === section.id;
            return (
              <section
                key={section.id}
                onClick={(event) => {
                  if (!editable) return;
                  event.stopPropagation();
                  onSelectSection?.(section.id);
                }}
                className={`relative py-14 transition ${editable ? 'cursor-pointer hover:outline hover:outline-1 hover:outline-blue-400/60' : ''} ${selected ? 'outline outline-2 -outline-offset-2 outline-blue-500' : ''}`}
                style={{ backgroundColor: palette.bg, color: palette.fg }}
              >
                {editable ? (
                  <span className="pointer-events-none absolute left-2 top-2 z-20 bg-blue-600 px-1.5 py-0.5 text-[9.5px] font-bold uppercase tracking-wider text-white">
                    {section.label}
                  </span>
                ) : null}
                <SectionBody
                  section={section}
                  shop={shop}
                  products={products}
                  categories={categories}
                  tokens={tokens}
                  band={palette}
                  onNavigate={onNavigate}
                  editable={editable}
                />
              </section>
            );
          })
        )}
      </main>

      <footer
        className="border-t py-10"
        style={{ backgroundColor: tokens.surface, borderColor: shade(tokens.surface, -0.1) }}
      >
        <div
          className={`${MAX_WIDTH} ${doc.footer.layout === 'minimal' ? 'text-center' : 'grid gap-8 sm:grid-cols-[1.2fr_1fr_1fr]'}`}
        >
          <div>
            <p className="text-[14px] font-bold">{shop.name}</p>
            <p
              className="mt-1.5 max-w-[38ch] text-[12px] leading-relaxed"
              style={{ color: tokens.muted }}
            >
              {doc.footer.note ||
                shop.description ||
                'Cash on delivery. Ask the shop assistant about stock, sizes and delivery.'}
            </p>
          </div>
          {doc.footer.layout !== 'minimal' ? (
            <>
              <div>
                <p
                  className="text-[10.5px] font-bold uppercase tracking-[0.14em]"
                  style={{ color: tokens.muted }}
                >
                  Pages
                </p>
                <ul className="mt-2 flex flex-col gap-1.5 text-[12.5px]">
                  {doc.header.nav.map((link) => (
                    <li key={`footer-${link.page}-${link.label}`}>
                      <button
                        type="button"
                        onClick={() => !editable && onNavigate(link.page)}
                        className="hover:underline"
                      >
                        {link.label}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
              <div>
                <p
                  className="text-[10.5px] font-bold uppercase tracking-[0.14em]"
                  style={{ color: tokens.muted }}
                >
                  Contact
                </p>
                <ul
                  className="mt-2 flex flex-col gap-1.5 text-[12.5px]"
                  style={{ color: tokens.muted }}
                >
                  {shop.contact.phone ? <li>{shop.contact.phone}</li> : null}
                  {shop.contact.email ? <li>{shop.contact.email}</li> : null}
                  {!shop.contact.phone && !shop.contact.email ? (
                    <li>Set contact details in the dashboard.</li>
                  ) : null}
                </ul>
              </div>
            </>
          ) : null}
        </div>
        <div
          className={`${MAX_WIDTH} mt-8 flex flex-wrap items-center justify-between gap-2 border-t pt-5 text-[11px]`}
          style={{ borderColor: shade(tokens.surface, -0.1), color: tokens.muted }}
        >
          <span>{doc.footer.copyright || `© ${new Date().getFullYear()} ${shop.name}`}</span>
          <span className="flex items-center gap-1.5">
            <Icon.Spark size={11} /> Powered by EasyShopAI
          </span>
        </div>
      </footer>
    </div>
  );
}

/** True when a product can be shown as purchasable (used by editor hints). */
export function purchasableCount(products: ProductPublic[]): number {
  return products.filter(
    (product) => productAvailableStock(product) > 0 && !productSoldOut(product),
  ).length;
}
