'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  AtSign,
  CalendarClock,
  Check,
  ChevronDown,
  Copy,
  Download,
  Eye,
  EyeOff,
  Facebook,
  Instagram,
  Link2,
  Mail,
  Package,
  Play,
  Plus,
  Search,
  ShoppingBag,
  Sparkles,
  Star,
  Store as StoreIcon,
  Trash2,
  Twitter,
  Youtube,
} from 'lucide-react';
import type {
  PageBuilderAST,
  PageSection,
  ProductDTO,
  SectionElement,
  StoreDTO,
  StoreFooter,
  StoreHeader,
} from '@easyshop/shared';
import { parseSizeGuideTable, parseSocialWallLinks, parseSocialWallPosts } from '@easyshop/shared';
import { EditableImage } from './EditableImage';
import { ElementBlocksRenderer, toVideoEmbedUrl } from './ElementBlocksRenderer';
import { InlineEditableText } from './InlineEditableText';
import { getPageBySlug } from '@easyshop/shared';
import {
  formatMoneyCents,
  submitStoreLead,
  type CollectionDTO,
  type StoreContentDTO,
  type StoreReviewDTO,
} from '@/lib/studio-api';
import { StoreBusinessInfo } from './StoreBusinessInfo';
import {
  buildNewsletterLeadPayload,
  buildStorefrontMobileNavItems,
  getCardHoverClass,
  resolveStorefrontNavAction,
  sanitizeStorefrontImageUrl,
  withStoreBlogNavItem,
} from '@/lib/storefront-helpers';
import { accentLabelNeedsDarkInk, pickHeadingTone } from '@/lib/color-contrast';
import { gridChildVariants, gridParentVariants, gridViewport } from '@/lib/storefront-motion';

export interface StorefrontRendererProps {
  store: StoreDTO;
  ast: PageBuilderAST;
  products: ProductDTO[];
  collections: CollectionDTO[];
  reviews?: StoreReviewDTO[];
  contents?: StoreContentDTO[];
  activePageSlug: string;
  onChangePage: (slug: string) => void;
  /** Blog page class (migration 2026): when set, the blog view REPLACES the
   * AST sections for this render — the route owns the blog data + SEO, the
   * renderer keeps providing header/footer chrome around it. */
  blogSlot?: React.ReactNode;
  /** Order tracking page slot (2026-12-23): rendered INSTEAD of the AST page
   * sections exactly like blogSlot — a utility page the route owns. */
  trackSlot?: React.ReactNode;
  onOpenChat?: () => void;
  onAddToCart?: (product: ProductDTO) => Promise<void> | void;
  cartCount?: number;
  demoMode?: boolean;
  interactiveEditorMode?: boolean;
  isMobilePreview?: boolean;
  selectedSectionId?: string | null;
  selectedElementId?: string | null;
  onSelectSection?: (sectionId: string) => void;
  onSelectElement?: (sectionId: string, elementId: string) => void;
  onMoveSection?: (sectionId: string, dir: 'up' | 'down') => void;
  onDuplicateSection?: (sectionId: string) => void;
  onDeleteSection?: (sectionId: string) => void;
  onToggleSectionVisibility?: (sectionId: string) => void;
  onUpdateSectionProps?: (sectionId: string, propPatch: Record<string, unknown>) => void;
  onUpdateHeader?: (patch: Partial<StoreHeader>) => void;
  onUpdateFooter?: (patch: Partial<StoreFooter>) => void;
  onUpdateElement?: (sectionId: string, elementId: string, patch: Partial<SectionElement>) => void;
  onMoveElement?: (sectionId: string, elementId: string, dir: 'up' | 'down') => void;
  onDuplicateElement?: (sectionId: string, elementId: string) => void;
  onDeleteElement?: (sectionId: string, elementId: string) => void;
  onRequestAddElement?: (sectionId: string) => void;
  onRequestAddSection?: () => void;
  onRequestImageEdit?: (title: string, currentUrl: string, onApply: (url: string) => void) => void;
}

const PADDING_Y: Record<string, string> = {
  none: 'py-2',
  sm: 'py-6',
  md: 'py-10',
  lg: 'py-14 md:py-18',
  xl: 'py-16 md:py-24',
};

const RADIUS_CLASS: Record<string, string> = {
  none: 'rounded-none',
  sm: 'rounded-md',
  md: 'rounded-xl',
  lg: 'rounded-2xl',
  full: 'rounded-3xl',
};

function SafeImage({
  src,
  alt,
  className = '',
  priority = false,
}: {
  src?: string | null;
  alt: string;
  className?: string;
  priority?: boolean;
}) {
  const [failed, setFailed] = useState(false);
  const safeSrc = sanitizeStorefrontImageUrl(src);
  if (!safeSrc || failed) {
    return (
      <div
        className={`flex items-center justify-center bg-black/5 text-current/40 ${className}`}
        aria-label={alt}
      >
        <Package className="h-7 w-7 opacity-40" />
      </div>
    );
  }
  return (
    <img
      src={safeSrc}
      alt={alt}
      referrerPolicy="no-referrer"
      loading={priority ? 'eager' : 'lazy'}
      decoding="async"
      fetchPriority={priority ? 'high' : undefined}
      onError={() => setFailed(true)}
      className={className}
    />
  );
}

function getMotionProps(
  section: PageSection,
  preset: PageBuilderAST['theme']['animationPreset'],
  reduced: boolean | null
) {
  if (reduced || preset === 'none' || section.animation.entrance === 'none') {
    return {};
  }
  const duration = Math.min(1.2, Math.max(0.2, (section.animation.durationMs || 450) / 1000));
  switch (section.animation.entrance) {
    case 'slide_up':
      return {
        initial: { opacity: 0, y: 20 },
        whileInView: { opacity: 1, y: 0 },
        viewport: { once: true, amount: 0.15 },
        transition: { duration, ease: [0.22, 1, 0.36, 1] as const },
      };
    case 'slide_left':
      return {
        initial: { opacity: 0, x: 24 },
        whileInView: { opacity: 1, x: 0 },
        viewport: { once: true, amount: 0.15 },
        transition: { duration, ease: [0.22, 1, 0.36, 1] as const },
      };
    case 'zoom':
      return {
        initial: { opacity: 0, scale: 0.96 },
        whileInView: { opacity: 1, scale: 1 },
        viewport: { once: true, amount: 0.15 },
        transition: { duration },
      };
    default:
      return {
        initial: { opacity: 0 },
        whileInView: { opacity: 1 },
        viewport: { once: true, amount: 0.12 },
        transition: { duration },
      };
  }
}

export function StorefrontRenderer({
  store,
  ast,
  products,
  collections,
  reviews = [],
  contents = [],
  activePageSlug,
  onChangePage,
  blogSlot,
  trackSlot,
  onOpenChat,
  onAddToCart,
  cartCount = 0,
  demoMode = false,
  interactiveEditorMode = false,
  isMobilePreview = false,
  selectedSectionId = null,
  selectedElementId = null,
  onSelectSection,
  onSelectElement,
  onMoveSection,
  onDuplicateSection,
  onDeleteSection,
  onToggleSectionVisibility,
  onUpdateSectionProps,
  onUpdateHeader,
  onUpdateFooter,
  onUpdateElement,
  onMoveElement,
  onDuplicateElement,
  onDeleteElement,
  onRequestAddElement,
  onRequestAddSection,
  onRequestImageEdit,
}: StorefrontRendererProps) {
  const prefersReducedMotion = useReducedMotion();
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCollectionId, setSelectedCollectionId] = useState<string | null>(null);
  const [addedProductId, setAddedProductId] = useState<string | null>(null);

  const page = useMemo(() => getPageBySlug(ast, activePageSlug), [ast, activePageSlug]);
  const radius = RADIUS_CLASS[ast.theme.radius] ?? 'rounded-xl';

  // Blog nav (migration 2026): ONE system "Blog" entry when the store has
  // published posts and no seller nav item already leads there. Purely
  // content-driven — a store without posts shows exactly the seller's nav.
  const effectiveNavItems = useMemo(
    () => withStoreBlogNavItem(ast.header.navItems, ast.pages, store.hasBlog ?? false),
    [ast, store.hasBlog]
  );

  useEffect(() => {
    const fonts = Array.from(
      new Set([ast.theme.typography.displayFont, ast.theme.typography.bodyFont].filter(Boolean))
    );
    if (fonts.length === 0) return;
    const families = fonts
      .map((f) => `family=${encodeURIComponent(f).replace(/%20/g, '+')}:wght@400;500;600;700`)
      .join('&');
    const href = `https://fonts.googleapis.com/css2?${families}&display=swap`;
    let link = document.querySelector<HTMLLinkElement>('link[data-storefront-fonts="true"]');
    if (!link) {
      link = document.createElement('link');
      link.rel = 'stylesheet';
      link.dataset.storefrontFonts = 'true';
      document.head.appendChild(link);
    }
    if (link.href !== href) link.href = href;
  }, [ast.theme.typography.displayFont, ast.theme.typography.bodyFont]);

  const filteredProducts = useMemo(() => {
    let list = products;
    if (selectedCollectionId) {
      const col = collections.find((c) => c.id === selectedCollectionId);
      if (col && Array.isArray(col.productIds) && col.productIds.length > 0) {
        list = list.filter((p) => col.productIds!.includes(p.id));
      }
    }
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      list = list.filter(
        (p) =>
          p.title.toLowerCase().includes(q) ||
          p.subtitle.toLowerCase().includes(q) ||
          p.tags.some((t) => t.toLowerCase().includes(q))
      );
    }
    return list;
  }, [products, collections, selectedCollectionId, searchQuery]);

  const mobileNavItems = useMemo(
    () => buildStorefrontMobileNavItems(ast, effectiveNavItems),
    [ast, effectiveNavItems]
  );

  const handleNavClick = (href: string) => {
    const action = resolveStorefrontNavAction(href, ast.pages);
    if (action.type === 'page') {
      onChangePage(action.slug);
      return;
    }
    if (action.type === 'scroll') {
      if (activePageSlug !== 'home') {
        onChangePage('home');
        setTimeout(() => {
          document.getElementById(action.sectionId)?.scrollIntoView({ behavior: 'smooth' });
        }, 80);
      } else {
        document.getElementById(action.sectionId)?.scrollIntoView({ behavior: 'smooth' });
      }
      return;
    }
    if (action.type === 'internal_route') {
      window.location.assign(action.href);
      return;
    }
    if (action.type === 'external_url') {
      window.open(action.href, '_blank', 'noopener,noreferrer');
    }
  };

  const handleQuickAdd = async (product: ProductDTO) => {
    if (!onAddToCart) return;
    await onAddToCart(product);
    setAddedProductId(product.id);
    setTimeout(() => setAddedProductId((curr) => (curr === product.id ? null : curr)), 1600);
  };

  const palette = ast.theme.palette;
  // Dark templates keep a dark CTA-capable primary; primary-colored headings
  // would vanish on the dark background, so derive a readable tone instead.
  const headingTone = pickHeadingTone(palette.primary, palette.text, palette.background, palette.surface);
  return (
    <div
      className="min-h-screen transition-colors duration-300"
      style={{
        backgroundColor: palette.background,
        color: palette.text,
        fontFamily: `"${ast.theme.typography.bodyFont}", system-ui, sans-serif`,
      }}
    >
      {/* Top 3-Zone Storefront Header */}
      <header
        className={`${
          ast.header.sticky && !interactiveEditorMode ? 'sticky top-0 z-30' : 'relative z-10'
        } border-b backdrop-blur-md transition-colors`}
        style={{
          backgroundColor: `${palette.surface}eb`,
          borderColor: `${palette.text}14`,
        }}
      >
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3 min-w-0">
            <a
              href="/"
              className={
                isMobilePreview
                  ? 'hidden'
                  : 'hidden sm:inline-flex items-center gap-1.5 text-xs font-medium opacity-60 hover:opacity-100 transition-opacity shrink-0'
              }
              title="Back to EasyShop Marketplace"
            >
              <StoreIcon className="h-3.5 w-3.5" />
              <span>Marketplace</span>
            </a>
            <span className={isMobilePreview ? 'hidden' : 'hidden sm:inline opacity-20'}>/</span>
            <div className="flex items-center gap-2.5 text-left min-w-0">
              {ast.header.logoUrl || store.logoUrl || interactiveEditorMode ? (
                <EditableImage
                  src={ast.header.logoUrl || store.logoUrl || ''}
                  alt={ast.header.logoText || store.name}
                  className="h-8 w-8 rounded-lg object-cover shrink-0 border border-black/10"
                  wrapperClassName="relative h-8 w-8 shrink-0 rounded-lg overflow-hidden"
                  editable={interactiveEditorMode}
                  priority
                  onRequestChange={
                    onRequestImageEdit
                      ? () =>
                          onRequestImageEdit(
                            'Store Logo',
                            ast.header.logoUrl || store.logoUrl || '',
                            (url) => onUpdateHeader?.({ logoUrl: url })
                          )
                      : undefined
                  }
                />
              ) : null}
              {interactiveEditorMode ? (
                <InlineEditableText
                  as="span"
                  value={ast.header.logoText || store.name}
                  editable
                  onCommit={(next) => onUpdateHeader?.({ logoText: next })}
                  className="truncate text-lg font-semibold tracking-tight"
                  style={{ fontFamily: `"${ast.theme.typography.displayFont}", Georgia, serif` }}
                />
              ) : (
                <button
                  type="button"
                  onClick={() => onChangePage('home')}
                  className="truncate text-lg font-semibold tracking-tight cursor-pointer"
                  style={{ fontFamily: `"${ast.theme.typography.displayFont}", Georgia, serif` }}
                >
                  {ast.header.logoText || store.name}
                </button>
              )}
            </div>
          </div>

          <nav className={isMobilePreview ? 'hidden' : 'hidden md:flex items-center gap-6'} aria-label="Storefront navigation">
            {effectiveNavItems.map((item) => {
              const action = resolveStorefrontNavAction(item.href, ast.pages);
              const isActive = action.type === 'page' && action.slug === activePageSlug;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-current={isActive ? 'page' : undefined}
                  onClick={() => handleNavClick(item.href)}
                  className={`text-sm font-medium transition-opacity cursor-pointer ${
                    isActive ? 'opacity-100 underline underline-offset-8' : 'opacity-70 hover:opacity-100'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            {ast.header.showSearch ? (
              <button
                type="button"
                aria-expanded={searchOpen}
                onClick={() => setSearchOpen((v) => !v)}
                className={`p-2 transition-colors hover:bg-black/5 ${radius} cursor-pointer`}
                aria-label="Search store catalog"
              >
                <Search className="h-4 w-4" />
              </button>
            ) : null}

            {ast.header.showCart ? (
              <a
                href="/cart"
                className={`relative inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border transition-colors hover:bg-black/5 ${radius}`}
                style={{ borderColor: `${palette.text}20` }}
              >
                <ShoppingBag className="h-4 w-4" />
                <span className="tabular-nums">{cartCount}</span>
              </a>
            ) : null}

          </div>
        </div>

        {/* Mobile nav strip + expandable inline catalog search */}
        <nav
          aria-label="Mobile storefront navigation"
          className={
            isMobilePreview
              ? 'flex items-center gap-4 overflow-x-auto border-t px-4 py-2 text-xs'
              : 'flex md:hidden items-center gap-4 overflow-x-auto border-t px-4 py-2 text-xs'
          }
          style={{ borderColor: `${palette.text}10` }}
        >
          <a
            href="/"
            className={
              isMobilePreview
                ? 'inline-flex items-center gap-1 shrink-0 font-medium opacity-70 hover:opacity-100 transition-opacity'
                : 'sm:hidden inline-flex items-center gap-1 shrink-0 font-medium opacity-70 hover:opacity-100 transition-opacity'
            }
          >
            <StoreIcon className="h-3 w-3" />
            <span>Marketplace</span>
          </a>
          {mobileNavItems.map((item) => {
            const isActive = item.pageSlug === activePageSlug;
            return (
              <button
                key={item.id}
                type="button"
                aria-current={isActive ? 'page' : undefined}
                onClick={() => handleNavClick(item.href)}
                className={`shrink-0 font-medium cursor-pointer ${
                  isActive ? 'opacity-100 underline underline-offset-4' : 'opacity-70 hover:opacity-100'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        {searchOpen ? (
          <div className="border-t px-4 py-3 sm:px-6 lg:px-8" style={{ borderColor: `${palette.text}14` }}>
            <div className="mx-auto flex max-w-3xl items-center gap-2">
              <Search className="h-4 w-4 opacity-50 shrink-0" />
              <input
                type="search"
                aria-label={`Search ${store.name} products`}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={`Search ${store.name} products...`}
                className="w-full bg-transparent text-sm outline-none placeholder:opacity-50"
                autoFocus
              />
              {searchQuery ? (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="text-xs opacity-60 hover:opacity-100"
                >
                  Clear
                </button>
              ) : null}
            </div>
          </div>
        ) : null}
      </header>

      {/* Page Sections */}
      <main>
        {blogSlot ?? trackSlot ??
          page.sections.map((section, idx) => {
          if (!section.visible && !interactiveEditorMode) return null;
          const isSelected = interactiveEditorMode && selectedSectionId === section.id;

          return (
            <div
              key={section.id}
              id={section.type === 'featured_products' ? 'featured-products' : section.id}
              onClick={(e) => {
                if (!interactiveEditorMode || !onSelectSection) return;
                e.stopPropagation();
                onSelectSection(section.id);
              }}
              className={`relative group transition-all ${
                interactiveEditorMode ? 'cursor-pointer' : ''
              } ${!section.visible && interactiveEditorMode ? 'opacity-40 grayscale' : ''} ${
                isSelected
                  ? 'ring-2 ring-inset ring-[#2563EB]'
                  : interactiveEditorMode
                    ? 'hover:outline hover:outline-1 hover:outline-dashed hover:outline-[#2563EB]/60'
                    : ''
              }`}
            >
              {interactiveEditorMode ? (
                <div
                  className={`absolute right-3 z-20 flex items-center gap-0.5 rounded-lg bg-[#141413] px-2 py-1 text-[11px] text-white shadow-lg transition-opacity ${
                    section.type === 'announcement_bar' ? 'top-full mt-1.5' : 'top-2.5'
                  } ${
                    isSelected ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
                  }`}
                  onClick={(e) => e.stopPropagation()}
                >
                  <span className="px-1.5 font-mono uppercase tracking-wider text-[10px] text-white/75">
                    {section.label || section.type.replace(/_/g, ' ')}
                  </span>
                  {onRequestAddElement ? (
                    <button
                      type="button"
                      onClick={() => onRequestAddElement(section.id)}
                      className="inline-flex items-center gap-1 rounded bg-white/15 px-1.5 py-0.5 text-[10px] font-medium text-white hover:bg-white/25 cursor-pointer mr-1"
                      title="Insert element into section"
                    >
                      <Plus className="h-3 w-3" />
                      <span>Element</span>
                    </button>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => onMoveSection?.(section.id, 'up')}
                    disabled={idx === 0}
                    className="rounded p-1 hover:bg-white/15 disabled:opacity-30 cursor-pointer"
                    title="Move section up"
                    aria-label="Move section up"
                  >
                    <ArrowUp className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onMoveSection?.(section.id, 'down')}
                    disabled={idx === page.sections.length - 1}
                    className="rounded p-1 hover:bg-white/15 disabled:opacity-30 cursor-pointer"
                    title="Move section down"
                    aria-label="Move section down"
                  >
                    <ArrowDown className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onToggleSectionVisibility?.(section.id)}
                    className="rounded p-1 hover:bg-white/15 cursor-pointer"
                    title={section.visible ? 'Hide section' : 'Show section'}
                    aria-label={section.visible ? 'Hide section' : 'Show section'}
                  >
                    {section.visible ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => onDuplicateSection?.(section.id)}
                    className="rounded p-1 hover:bg-white/15 cursor-pointer"
                    title="Duplicate section"
                    aria-label="Duplicate section"
                  >
                    <Copy className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteSection?.(section.id)}
                    className="rounded p-1 text-rose-300 hover:bg-rose-600/35 cursor-pointer"
                    title="Delete section"
                    aria-label="Delete section"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ) : null}

              <SectionBlock
                section={section}
                ast={ast}
                store={store}
                activePageSlug={page.slug}
                products={filteredProducts}
                collections={collections}
                reviews={reviews}
                radius={radius}
                reducedMotion={prefersReducedMotion}
                selectedCollectionId={selectedCollectionId}
                onSelectCollection={(colId) =>
                  setSelectedCollectionId((prev) => (prev === colId ? null : colId))
                }
                onNavigateHref={handleNavClick}
                onOpenChat={onOpenChat}
                onQuickAdd={handleQuickAdd}
                addedProductId={addedProductId}
                demoMode={demoMode}
                interactiveEditorMode={interactiveEditorMode}
                onUpdateProps={(patch) => onUpdateSectionProps?.(section.id, patch)}
                onRequestImageEdit={onRequestImageEdit}
              />

              {Array.isArray(section.elements) && section.elements.length > 0 ? (
                <div className="mx-auto max-w-7xl px-4 pb-10 sm:px-6 lg:px-8">
                  <ElementBlocksRenderer
                    ast={ast}
                    sectionId={section.id}
                    elements={section.elements}
                    columns={section.columns ?? 2}
                    isMobilePreview={isMobilePreview}
                    editable={interactiveEditorMode}
                    selectedElementId={selectedElementId}
                    onSelectElement={(elId) => onSelectElement?.(section.id, elId)}
                    onUpdateElement={(elId, patch) => onUpdateElement?.(section.id, elId, patch)}
                    onMoveElement={(elId, dir) => onMoveElement?.(section.id, elId, dir)}
                    onDuplicateElement={(elId) => onDuplicateElement?.(section.id, elId)}
                    onDeleteElement={(elId) => onDeleteElement?.(section.id, elId)}
                    onRequestImageEdit={onRequestImageEdit}
                    onNavigateHref={handleNavClick}
                  />
                </div>
              ) : null}

              {interactiveEditorMode && isSelected && onRequestAddElement ? (
                <div
                  className="mx-auto max-w-7xl px-4 pb-4 sm:px-6 lg:px-8 flex justify-end"
                  onClick={(e) => e.stopPropagation()}
                >
                  <button
                    type="button"
                    onClick={() => onRequestAddElement(section.id)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-dashed border-[#2563EB]/50 bg-white/95 px-3 py-1.5 text-[11px] font-medium text-[#2563EB] hover:bg-blue-50 cursor-pointer shadow-xs"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Add Element Block</span>
                  </button>
                </div>
              ) : null}
            </div>
          );
          })
        }

        {interactiveEditorMode && !blogSlot && onRequestAddSection ? (
          <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
            <button
              type="button"
              onClick={onRequestAddSection}
              className="flex w-full items-center justify-center gap-2 rounded-xl border-2 border-dashed border-[#D5D3CB] bg-white/70 py-5 text-xs font-semibold text-[#141413] hover:border-[#141413] hover:bg-white transition-colors cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              <span>Add Section to {page.title}</span>
            </button>
          </div>
        ) : null}
      </main>

      {contents.length > 0 ? (
        <section
          className="border-t py-8"
          style={{ borderColor: `${palette.text}12`, backgroundColor: `${palette.surface}90` }}
        >
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 grid gap-4 md:grid-cols-3">
            {contents.slice(0, 6).map((c) => (
              <div
                key={c.id}
                className={`border p-4 ${radius}`}
                style={{ borderColor: `${palette.text}14`, backgroundColor: palette.background }}
              >
                <span
                  className="inline-block rounded px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider mb-1.5"
                  style={{ backgroundColor: `${headingTone}15`, color: headingTone }}
                >
                  {c.kind}
                </span>
                <h3 className="text-sm font-semibold">{c.title}</h3>
                {c.body ? <p className="mt-1 text-xs opacity-75 leading-relaxed">{c.body}</p> : null}
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {/* Footer */}
      <footer
        className="border-t mt-10"
        style={{
          backgroundColor: palette.surface,
          borderColor: `${palette.text}14`,
        }}
      >
        <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
          <div className="grid gap-10 md:grid-cols-4">
            <div className="md:col-span-2 space-y-3">
              <div
                className="text-xl font-semibold"
                style={{ fontFamily: `"${ast.theme.typography.displayFont}", Georgia, serif` }}
              >
                {ast.header.logoText || store.name}
              </div>
              <p className="max-w-md text-sm opacity-70">{store.description || store.tagline}</p>
              <div className="flex items-center gap-4 text-xs opacity-70 pt-1">
                <span>Rating {store.ratingAvg.toFixed(1)} / 5 ({store.ratingCount})</span>
                <span>•</span>
                <span>{store.followerCount.toLocaleString()} followers</span>
              </div>
            </div>

            {ast.footer.columns.map((col) => (
              <div key={col.id} className="space-y-3">
                <h4 className="text-xs font-semibold uppercase tracking-wider opacity-60">
                  {col.title}
                </h4>
                <ul className="space-y-2 text-sm">
                  {col.links.map((lnk, i) => (
                    <li key={`${col.id}-${i}`}>
                      <button
                        type="button"
                        onClick={() => handleNavClick(lnk.href)}
                        className="opacity-75 hover:opacity-100 transition-opacity cursor-pointer"
                      >
                        {lnk.label}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>

          {/* Business info block (owner directive 09:28Z slice): renders only
              from fields the seller actually configured — the whole block
              returns null otherwise, so nothing fabricated can appear. */}
          <StoreBusinessInfo store={store} storeId={store.id} paletteText={palette.text} />

          <div
            className="mt-10 flex flex-col gap-3 border-t pt-6 text-xs opacity-65 sm:flex-row sm:items-center sm:justify-between"
            style={{ borderColor: `${palette.text}12` }}
          >
            {interactiveEditorMode ? (
              <InlineEditableText
                as="span"
                value={ast.footer.copyrightText || `© ${store.name}`}
                editable
                onCommit={(next) => onUpdateFooter?.({ copyrightText: next })}
              />
            ) : (
              <span>{ast.footer.copyrightText || `© ${store.name}`}</span>
            )}
            <div className="flex items-center gap-4">
              {/* Order tracking (2026-12-23): the standard storefront utility
                  link (WooCommerce/Shopify both ship one) — always honest, the
                  lookup answers with the constant no-match state when the pair
                  is wrong. */}
              <a href={`/store/${encodeURIComponent(store.slug)}/track`} className="hover:underline">
                Track Order
              </a>
              <a href="/stores" className="hover:underline">
                Browse All Stores
              </a>
              <a href="/seller" className="hover:underline">
                Seller Studio
              </a>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}

function SectionBlock({
  section,
  ast,
  store,
  activePageSlug,
  products,
  collections,
  reviews,
  radius,
  reducedMotion,
  selectedCollectionId,
  onSelectCollection,
  onNavigateHref,
  onOpenChat,
  onQuickAdd,
  addedProductId,
  demoMode,
  interactiveEditorMode,
  onUpdateProps,
  onRequestImageEdit,
}: {
  section: PageSection;
  ast: PageBuilderAST;
  store: StoreDTO;
  activePageSlug: string;
  products: ProductDTO[];
  collections: CollectionDTO[];
  reviews: StoreReviewDTO[];
  radius: string;
  reducedMotion: boolean | null;
  selectedCollectionId: string | null;
  onSelectCollection: (colId: string) => void;
  onNavigateHref: (href: string) => void;
  onOpenChat?: () => void;
  onQuickAdd: (product: ProductDTO) => void;
  addedProductId: string | null;
  demoMode: boolean;
  interactiveEditorMode: boolean;
  onUpdateProps: (patch: Record<string, unknown>) => void;
  onRequestImageEdit?: (title: string, currentUrl: string, onApply: (url: string) => void) => void;
}) {
  const palette = ast.theme.palette;
  // Dark templates keep a dark CTA-capable primary; primary-colored headings
  // would vanish on the dark background, so derive a readable tone instead.
  const headingTone = pickHeadingTone(palette.primary, palette.text, palette.background, palette.surface);
  // Light metallic accents on dark lookbooks cannot carry a white label.
  const accentInk = accentLabelNeedsDarkInk(palette.accent) ? palette.background : undefined;
  const props = section.props as Record<string, unknown>;
  const pyClass = PADDING_Y[section.style.paddingY] ?? 'py-14 md:py-18';
  const alignClass =
    section.style.align === 'center'
      ? 'text-center'
      : section.style.align === 'right'
        ? 'text-right'
        : 'text-left';

  const sectionColors = {
    backgroundColor: section.style.backgroundColor || undefined,
    color: section.style.textColor || undefined,
  };

  const motionProps = getMotionProps(section, ast.theme.animationPreset, reducedMotion);
  const hoverCardClass = getCardHoverClass(section.animation.hoverEffect, reducedMotion, ast.theme.animationPreset);
  const displayFont = `"${ast.theme.typography.displayFont}", Georgia, serif`;
  // Motion-design layer gate: store preset + user reduced-motion (WCAG 2.3.3).
  const motionAllowed = !reducedMotion && ast.theme.animationPreset !== 'none';

  switch (section.type) {
    case 'announcement_bar': {
      return (
        <div
          className="px-4 py-2.5 text-xs sm:text-sm font-medium"
          style={{
            backgroundColor: section.style.backgroundColor || palette.primary,
            color: section.style.textColor || '#FFFFFF',
          }}
        >
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-center gap-3 text-center">
            <InlineEditableText
              value={String(props.text ?? '')}
              editable={interactiveEditorMode}
              onCommit={(next) => onUpdateProps({ text: next })}
            />
            {props.ctaLabel ? (
              interactiveEditorMode ? (
                <InlineEditableText
                  value={String(props.ctaLabel)}
                  editable
                  onCommit={(next) => onUpdateProps({ ctaLabel: next })}
                  className="underline underline-offset-4 font-semibold"
                />
              ) : (
                <button
                  type="button"
                  onClick={() => onNavigateHref(String(props.ctaHref ?? '#featured-products'))}
                  className="underline underline-offset-4 font-semibold hover:opacity-80 cursor-pointer"
                >
                  {String(props.ctaLabel)}
                </button>
              )
            ) : null}
          </div>
        </div>
      );
    }

    case 'hero': {
      const headline = String(props.headline ?? store.name);
      const subheadline = String(props.subheadline ?? store.tagline);
      const badge = props.badge ? String(props.badge) : '';
      const imageUrl = props.imageUrl ? String(props.imageUrl) : store.coverUrl;
      const isOverlay = section.variant === 'overlay';
      const isCentered = section.variant === 'centered';

      if (isOverlay) {
        return (
          <motion.section {...motionProps} className="relative overflow-hidden">
            <div className="relative min-h-[460px] md:min-h-[540px] flex items-center">
              <SafeImage
                src={imageUrl}
                alt={headline}
                priority
                className={`absolute inset-0 h-full w-full object-cover ${motionAllowed ? 'sb-kenburns' : ''}`}
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/45 to-black/25" />
              <div className="relative z-10 mx-auto w-full max-w-7xl px-4 py-20 sm:px-6 lg:px-8 text-white">
                {badge || interactiveEditorMode ? (
                  <InlineEditableText
                    as="p"
                    value={badge}
                    placeholder="Add eyebrow badge..."
                    editable={interactiveEditorMode}
                    onCommit={(next) => onUpdateProps({ badge: next })}
                    className="text-xs font-semibold uppercase tracking-[0.2em] text-white/80 mb-3"
                  />
                ) : null}
                <InlineEditableText
                  as="h1"
                  value={headline}
                  editable={interactiveEditorMode}
                  onCommit={(next) => onUpdateProps({ headline: next })}
                  className="max-w-3xl text-4xl sm:text-5xl lg:text-6xl font-semibold leading-[1.05] tracking-tight"
                  style={{ fontFamily: displayFont }}
                />
                <InlineEditableText
                  as="p"
                  multiline
                  value={subheadline}
                  editable={interactiveEditorMode}
                  onCommit={(next) => onUpdateProps({ subheadline: next })}
                  className="mt-4 max-w-xl text-base sm:text-lg text-white/85"
                />
                <div className="mt-8 flex flex-wrap items-center gap-3">
                  {props.ctaPrimaryLabel ? (
                    <button
                      type="button"
                      onClick={() => onNavigateHref(String(props.ctaPrimaryHref ?? '#featured-products'))}
                      className={`sb-cta inline-flex items-center gap-2 px-6 py-3 text-sm font-semibold text-white transition-transform hover:-translate-y-0.5 ${radius} cursor-pointer`}
                      style={{ backgroundColor: palette.accent, color: accentInk }}
                    >
                      <span>{String(props.ctaPrimaryLabel)}</span>
                      <ArrowRight className="h-4 w-4" />
                    </button>
                  ) : null}
                  {props.ctaSecondaryLabel ? (
                    <button
                      type="button"
                      onClick={() => onNavigateHref(String(props.ctaSecondaryHref ?? '#about'))}
                      className={`inline-flex items-center gap-2 border border-white/40 bg-white/10 px-5 py-3 text-sm font-medium text-white backdrop-blur hover:bg-white/20 ${radius} cursor-pointer`}
                    >
                      {String(props.ctaSecondaryLabel)}
                    </button>
                  ) : null}
                </div>
              </div>
            </div>
          </motion.section>
        );
      }

      return (
        <motion.section {...motionProps} style={sectionColors} className={pyClass}>
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div
              className={`grid gap-10 items-center ${
                isCentered ? 'max-w-4xl mx-auto text-center' : 'lg:grid-cols-12'
              }`}
            >
              <div className={isCentered ? 'space-y-6' : 'lg:col-span-6 space-y-6'}>
                {badge || interactiveEditorMode ? (
                  <InlineEditableText
                    as="p"
                    value={badge}
                    placeholder="Add eyebrow label..."
                    editable={interactiveEditorMode}
                    onCommit={(next) => onUpdateProps({ badge: next })}
                    className="text-xs font-semibold uppercase tracking-[0.2em]"
                    style={{ color: palette.accent }}
                  />
                ) : null}
                <InlineEditableText
                  as="h1"
                  value={headline}
                  editable={interactiveEditorMode}
                  onCommit={(next) => onUpdateProps({ headline: next })}
                  className="text-4xl sm:text-5xl lg:text-[3.4rem] font-semibold leading-[1.06] tracking-tight"
                  style={{ fontFamily: displayFont }}
                />
                <InlineEditableText
                  as="p"
                  multiline
                  value={subheadline}
                  editable={interactiveEditorMode}
                  onCommit={(next) => onUpdateProps({ subheadline: next })}
                  className="text-base sm:text-lg opacity-80 leading-relaxed max-w-xl mx-auto lg:mx-0"
                />
                <div
                  className={`flex flex-wrap items-center gap-3 ${
                    isCentered ? 'justify-center' : 'justify-start'
                  }`}
                >
                  {props.ctaPrimaryLabel ? (
                    <button
                      type="button"
                      onClick={() => onNavigateHref(String(props.ctaPrimaryHref ?? '#featured-products'))}
                      className={`inline-flex items-center gap-2 px-6 py-3.5 text-sm font-semibold text-white transition-all hover:opacity-95 active:scale-[0.99] ${radius} cursor-pointer`}
                      style={{ backgroundColor: palette.primary }}
                    >
                      <span>{String(props.ctaPrimaryLabel)}</span>
                      <ArrowRight className="h-4 w-4" />
                    </button>
                  ) : null}
                  {props.ctaSecondaryLabel ? (
                    <button
                      type="button"
                      onClick={() => onNavigateHref(String(props.ctaSecondaryHref ?? '#about'))}
                      className={`inline-flex items-center gap-2 border px-5 py-3.5 text-sm font-medium transition-colors hover:bg-black/5 ${radius} cursor-pointer`}
                      style={{ borderColor: `${palette.text}25` }}
                    >
                      {String(props.ctaSecondaryLabel)}
                    </button>
                  ) : null}
                  {onOpenChat ? (
                    <button
                      type="button"
                      onClick={onOpenChat}
                      className={`inline-flex items-center gap-1.5 px-4 py-3.5 text-sm font-medium hover:opacity-80 ${radius} cursor-pointer`}
                      style={{ color: palette.accent }}
                    >
                      <Sparkles className="h-4 w-4" />
                      <span>Ask Store AI</span>
                    </button>
                  ) : null}
                </div>
              </div>

              <div className={isCentered ? 'mt-8' : 'lg:col-span-6'}>
                <div
                  className={`overflow-hidden border shadow-sm aspect-[4/3] ${radius}`}
                  style={{ borderColor: `${palette.text}14`, backgroundColor: palette.surface }}
                >
                  <EditableImage
                    src={imageUrl}
                    alt={headline}
                    priority
                    className="h-full w-full object-cover"
                    wrapperClassName="relative h-full w-full"
                    editable={interactiveEditorMode}
                    onRequestChange={
                      onRequestImageEdit
                        ? () =>
                            onRequestImageEdit('Hero Cover Photo', imageUrl ?? '', (url) =>
                              onUpdateProps({ imageUrl: url })
                            )
                        : undefined
                    }
                  />
                </div>
              </div>
            </div>
          </div>
        </motion.section>
      );
    }

    case 'stats_proof': {
      const items = Array.isArray(props.items)
        ? (props.items as Array<{ value: string; label: string }>)
        : [];
      return (
        <motion.section
          {...motionProps}
          style={{
            ...sectionColors,
            borderColor: `${palette.text}12`,
            backgroundColor: section.style.backgroundColor || palette.surface,
          }}
          className="border-y py-8"
        >
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="grid grid-cols-2 gap-6 md:grid-cols-4">
              {items.map((item, i) => (
                <div key={i} className="space-y-1 text-center md:text-left">
                  <InlineEditableText
                    as="div"
                    value={item.value}
                    editable={interactiveEditorMode}
                    onCommit={(next) => {
                      const nextItems = items.map((it, idx2) => (idx2 === i ? { ...it, value: next } : it));
                      onUpdateProps({ items: nextItems });
                    }}
                    className="text-2xl sm:text-3xl font-semibold tabular-nums tracking-tight"
                    style={{ fontFamily: displayFont, color: headingTone }}
                  />
                  <InlineEditableText
                    as="div"
                    value={item.label}
                    editable={interactiveEditorMode}
                    onCommit={(next) => {
                      const nextItems = items.map((it, idx2) => (idx2 === i ? { ...it, label: next } : it));
                      onUpdateProps({ items: nextItems });
                    }}
                    className="text-xs sm:text-sm opacity-70"
                  />
                </div>
              ))}
            </div>
          </div>
        </motion.section>
      );
    }

    case 'featured_products': {
      const limit = Number(props.limit ?? 8);
      const visibleProducts = products.slice(0, limit);
      const showQuickAdd = props.showQuickAdd !== false;
      const showPrice = props.showPrice !== false;
      const gridColsClass =
        section.variant === 'editorial_row'
          ? 'grid gap-6 md:grid-cols-2 lg:grid-cols-3'
          : section.variant === 'compact'
            ? 'grid gap-4 grid-cols-2 md:grid-cols-3 lg:grid-cols-5'
            : 'grid gap-6 sm:grid-cols-2 lg:grid-cols-4';
      return (
        <motion.section {...motionProps} style={sectionColors} className={pyClass}>
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className={`mb-8 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between ${alignClass}`}>
              <div>
                <InlineEditableText
                  as="h2"
                  value={String(props.title ?? 'Featured Products')}
                  editable={interactiveEditorMode}
                  onCommit={(next) => onUpdateProps({ title: next })}
                  className="text-2xl sm:text-3xl font-semibold tracking-tight"
                  style={{ fontFamily: displayFont }}
                />
                {motionAllowed ? (
                  <motion.span
                    aria-hidden
                    className="sb-underline"
                    style={{ backgroundColor: palette.accent }}
                    initial={{ scaleX: 0 }}
                    whileInView={{ scaleX: 1 }}
                    viewport={{ once: true }}
                  />
                ) : null}
                {props.subtitle || interactiveEditorMode ? (
                  <InlineEditableText
                    as="p"
                    value={String(props.subtitle ?? '')}
                    placeholder="Add subtitle..."
                    editable={interactiveEditorMode}
                    onCommit={(next) => onUpdateProps({ subtitle: next })}
                    className="mt-1.5 text-sm sm:text-base opacity-70"
                  />
                ) : null}
              </div>
              {selectedCollectionId ? (
                <button
                  type="button"
                  onClick={() => onSelectCollection(selectedCollectionId)}
                  className="text-xs font-semibold underline underline-offset-4 cursor-pointer"
                  style={{ color: palette.accent }}
                >
                  Show All Catalog Items
                </button>
              ) : null}
            </div>

            {visibleProducts.length === 0 ? (
              <div
                className={`border border-dashed p-10 text-center text-sm opacity-70 ${radius}`}
                style={{ borderColor: `${palette.text}25`, backgroundColor: palette.surface }}
              >
                No matching products yet. Clear filters or add products in Seller Dashboard.
              </div>
            ) : (
              <motion.div
                className={gridColsClass}
                variants={gridParentVariants(ast.theme.animationPreset, reducedMotion)}
                initial="hidden"
                whileInView="show"
                viewport={gridViewport}
              >
                {visibleProducts.map((product) => {
                  const isAdded = addedProductId === product.id;
                  const outOfStock = product.trackInventory && product.stockQty <= 0;
                  return (
                    <motion.article
                      key={product.id}
                      variants={gridChildVariants(ast.theme.animationPreset, reducedMotion)}
                      className={`group flex flex-col overflow-hidden border ${hoverCardClass} sb-card-lift ${radius}`}
                      style={{
                        backgroundColor: palette.surface,
                        borderColor: `${palette.text}14`,
                      }}
                    >
                      <a
                        href={`/product/${product.slug}`}
                        className="relative block aspect-[4/3] overflow-hidden bg-black/5"
                      >
                        <SafeImage
                          src={product.images[0]}
                          alt={product.title}
                          className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                        />
                        {product.fulfillmentType !== 'physical' ? (
                          <span
                            className="absolute left-3 top-3 inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium text-white"
                            style={{ backgroundColor: palette.primary }}
                          >
                            {product.fulfillmentType === 'digital' ? (
                              <>
                                <Download className="h-3 w-3" /> Digital
                              </>
                            ) : (
                              <>
                                <CalendarClock className="h-3 w-3" /> Bookable
                              </>
                            )}
                          </span>
                        ) : null}
                      </a>

                      <div className="flex flex-1 flex-col justify-between p-4">
                        <div className="space-y-1.5">
                          <a href={`/product/${product.slug}`} className="block">
                            <h3 className="font-semibold text-base leading-snug group-hover:underline">
                              {product.title}
                            </h3>
                          </a>
                          <p className="text-xs opacity-65 line-clamp-2">{product.subtitle}</p>
                        </div>

                        <div className="mt-4 pt-3 border-t flex items-center justify-between gap-2" style={{ borderColor: `${palette.text}10` }}>
                          {showPrice ? (
                            <div className="flex items-baseline gap-2">
                              <span className="text-base font-semibold tabular-nums">
                                {formatMoneyCents(product.priceCents, store.currency)}
                              </span>
                              {product.compareAtPriceCents && product.compareAtPriceCents > product.priceCents ? (
                                <span className="text-xs line-through opacity-45 tabular-nums">
                                  {formatMoneyCents(product.compareAtPriceCents, store.currency)}
                                </span>
                              ) : null}
                            </div>
                          ) : <span />}

                          {showQuickAdd ? (
                            <button
                              type="button"
                              disabled={outOfStock}
                              onClick={() => onQuickAdd(product)}
                              className={`sb-cta inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white transition-all disabled:opacity-40 ${radius} cursor-pointer`}
                              style={{ backgroundColor: isAdded ? '#15803D' : palette.primary }}
                            >
                              {isAdded ? <Check className="h-3.5 w-3.5" /> : <ShoppingBag className="h-3.5 w-3.5" />}
                              <span>{outOfStock ? 'Sold Out' : isAdded ? 'Added' : 'Add'}</span>
                            </button>
                          ) : null}
                        </div>
                      </div>
                    </motion.article>
                  );
                })}
              </motion.div>
            )}
          </div>
        </motion.section>
      );
    }

    case 'collections_grid': {
      return (
        <motion.section {...motionProps} style={sectionColors} className={pyClass}>
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className={`mb-8 ${alignClass}`}>
              <InlineEditableText
                as="h2"
                value={String(props.title ?? 'Shop by Collection')}
                editable={interactiveEditorMode}
                onCommit={(next) => onUpdateProps({ title: next })}
                className="text-2xl sm:text-3xl font-semibold tracking-tight"
                style={{ fontFamily: displayFont }}
              />
              {props.subtitle || interactiveEditorMode ? (
                <InlineEditableText
                  as="p"
                  value={String(props.subtitle ?? '')}
                  placeholder="Add collection intro..."
                  editable={interactiveEditorMode}
                  onCommit={(next) => onUpdateProps({ subtitle: next })}
                  className="mt-1.5 text-sm sm:text-base opacity-70"
                />
              ) : null}
            </div>

            {collections.length === 0 ? (
              <div
                className={`border border-dashed p-8 text-center text-sm opacity-65 ${radius}`}
                style={{ borderColor: `${palette.text}20`, backgroundColor: palette.surface }}
              >
                Collections you publish in Seller Studio will appear automatically here.
              </div>
            ) : (
              <motion.div
                className="grid gap-5 md:grid-cols-2 lg:grid-cols-3"
                variants={gridParentVariants(ast.theme.animationPreset, reducedMotion)}
                initial="hidden"
                whileInView="show"
                viewport={gridViewport}
              >
                {collections.map((col) => {
                  const active = selectedCollectionId === col.id;
                  const img = col.imageUrl || col.image_url || store.coverUrl;
                  return (
                    <motion.button
                      key={col.id}
                      variants={gridChildVariants(ast.theme.animationPreset, reducedMotion)}
                      type="button"
                      onClick={() => {
                        onSelectCollection(col.id);
                        document.getElementById('featured-products')?.scrollIntoView({ behavior: 'smooth' });
                      }}
                      className={`group relative overflow-hidden border text-left transition-all ${radius} ${
                        active ? 'ring-2 ring-offset-2' : ''
                      } cursor-pointer`}
                      style={{ borderColor: `${palette.text}16`, backgroundColor: palette.surface }}
                    >
                      <div className="aspect-[16/10] overflow-hidden bg-black/5">
                        <SafeImage
                          src={img}
                          alt={col.title}
                          className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                        />
                      </div>
                      <div className="p-5">
                        <div className="flex items-center justify-between gap-2">
                          <h3 className="text-lg font-semibold" style={{ fontFamily: displayFont }}>
                            {col.title}
                          </h3>
                          <ArrowRight className="h-4 w-4 opacity-50 group-hover:translate-x-1 transition-transform" />
                        </div>
                        <p className="mt-1 text-sm opacity-70 line-clamp-2">{col.description}</p>
                      </div>
                    </motion.button>
                  );
                })}
              </motion.div>
            )}
          </div>
        </motion.section>
      );
    }

    case 'editorial_story': {
      const imageLeft = section.variant === 'image_left';
      const centered = section.variant === 'centered';
      return (
        <motion.section {...motionProps} style={sectionColors} className={pyClass}>
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div
              className={`grid gap-10 items-center ${
                centered ? 'max-w-3xl mx-auto text-center' : 'lg:grid-cols-12'
              }`}
            >
              {!centered && imageLeft ? (
                <div className="lg:col-span-6">
                  <div className={`overflow-hidden border aspect-[4/3] ${radius}`} style={{ borderColor: `${palette.text}14` }}>
                    <EditableImage
                    src={String(props.imageUrl ?? '')}
                    alt={String(props.title ?? 'Editorial photograph')}
                    className="h-full w-full object-cover"
                    wrapperClassName="relative h-full w-full"
                    editable={interactiveEditorMode}
                    onRequestChange={
                      onRequestImageEdit
                        ? () =>
                            onRequestImageEdit(
                              'Editorial Photo',
                              String(props.imageUrl ?? ''),
                              (url) => onUpdateProps({ imageUrl: url })
                            )
                        : undefined
                    }
                  />
                  </div>
                </div>
              ) : null}

              <div className={centered ? 'space-y-4' : 'lg:col-span-6 space-y-4'}>
                {props.eyebrow || interactiveEditorMode ? (
                  <InlineEditableText
                    as="p"
                    value={String(props.eyebrow ?? '')}
                    placeholder="Add eyebrow..."
                    editable={interactiveEditorMode}
                    onCommit={(next) => onUpdateProps({ eyebrow: next })}
                    className="text-xs font-semibold uppercase tracking-[0.2em]"
                    style={{ color: palette.accent }}
                  />
                ) : null}
                <InlineEditableText
                  as="h2"
                  value={String(props.title ?? '')}
                  editable={interactiveEditorMode}
                  onCommit={(next) => onUpdateProps({ title: next })}
                  className="text-3xl sm:text-4xl font-semibold tracking-tight"
                  style={{ fontFamily: displayFont }}
                />
                <InlineEditableText
                  as="p"
                  multiline
                  value={String(props.body ?? '')}
                  editable={interactiveEditorMode}
                  onCommit={(next) => onUpdateProps({ body: next })}
                  className="text-base leading-relaxed opacity-80"
                />
                {props.ctaLabel ? (
                  <button
                    type="button"
                    onClick={() => onNavigateHref(String(props.ctaHref ?? '#about'))}
                    className="inline-flex items-center gap-2 pt-2 text-sm font-semibold underline underline-offset-4 cursor-pointer"
                    style={{ color: headingTone }}
                  >
                    <span>{String(props.ctaLabel)}</span>
                    <ArrowRight className="h-4 w-4" />
                  </button>
                ) : null}
              </div>

              {!centered && !imageLeft ? (
                <div className="lg:col-span-6">
                  <div className={`overflow-hidden border aspect-[4/3] ${radius}`} style={{ borderColor: `${palette.text}14` }}>
                    <EditableImage
                    src={String(props.imageUrl ?? '')}
                    alt={String(props.title ?? 'Editorial photograph')}
                    className="h-full w-full object-cover"
                    wrapperClassName="relative h-full w-full"
                    editable={interactiveEditorMode}
                    onRequestChange={
                      onRequestImageEdit
                        ? () =>
                            onRequestImageEdit(
                              'Editorial Photo',
                              String(props.imageUrl ?? ''),
                              (url) => onUpdateProps({ imageUrl: url })
                            )
                        : undefined
                    }
                  />
                  </div>
                </div>
              ) : null}
            </div>
          </div>
        </motion.section>
      );
    }

    case 'image_gallery': {
      const images = Array.isArray(props.images) ? (props.images as string[]) : [];
      return (
        <motion.section {...motionProps} style={sectionColors} className={pyClass}>
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className={`mb-8 ${alignClass}`}>
              <InlineEditableText
                as="h2"
                value={String(props.title ?? 'Lookbook Gallery')}
                editable={interactiveEditorMode}
                onCommit={(next) => onUpdateProps({ title: next })}
                className="text-2xl sm:text-3xl font-semibold"
                style={{ fontFamily: displayFont }}
              />
              {props.subtitle || interactiveEditorMode ? (
                <InlineEditableText
                  as="p"
                  value={String(props.subtitle ?? '')}
                  placeholder="Add gallery caption..."
                  editable={interactiveEditorMode}
                  onCommit={(next) => onUpdateProps({ subtitle: next })}
                  className="mt-1.5 text-sm opacity-70"
                />
              ) : null}
            </div>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {images.map((url, idx) => (
                <div
                  key={`${url}-${idx}`}
                  className={`overflow-hidden border aspect-[4/3] ${radius}`}
                  style={{ borderColor: `${palette.text}14` }}
                >
                  <EditableImage
                    src={url}
                    alt={`Gallery ${idx + 1}`}
                    className="h-full w-full object-cover"
                    wrapperClassName="relative h-full w-full"
                    editable={interactiveEditorMode}
                    onRequestChange={
                      onRequestImageEdit
                        ? () =>
                            onRequestImageEdit(`Gallery Tile ${idx + 1}`, url, (nextUrl) => {
                              const nextImgs = [...images];
                              nextImgs[idx] = nextUrl;
                              onUpdateProps({ images: nextImgs });
                            })
                        : undefined
                    }
                  />
                </div>
              ))}
            </div>
          </div>
        </motion.section>
      );
    }

    case 'testimonials': {
      const items = Array.isArray(props.items)
        ? (props.items as Array<{ quote: string; author: string; role?: string }>)
        : [];
      const fallbackReviews =
        items.length > 0
          ? items
          : reviews.map((r) => ({
              quote: r.body,
              author: r.profiles?.full_name || r.authorName || 'Verified Buyer',
              role: `${r.rating} / 5 Review`,
            }));

      return (
        <motion.section {...motionProps} style={sectionColors} className={pyClass}>
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <h2
              className={`mb-8 text-2xl sm:text-3xl font-semibold tracking-tight ${alignClass}`}
              style={{ fontFamily: displayFont }}
            >
              {String(props.title ?? 'Verified Customer Voices')}
            </h2>
            <motion.div
              className="grid gap-5 md:grid-cols-3"
              variants={gridParentVariants(ast.theme.animationPreset, reducedMotion)}
              initial="hidden"
              whileInView="show"
              viewport={gridViewport}
            >
              {fallbackReviews.map((item, i) => (
                <motion.div
                  key={i}
                  variants={gridChildVariants(ast.theme.animationPreset, reducedMotion)}
                  className={`flex flex-col justify-between border p-6 ${radius}`}
                  style={{ backgroundColor: palette.surface, borderColor: `${palette.text}14` }}
                >
                  <div>
                    <div className="mb-3 flex items-center gap-0.5" style={{ color: palette.accent }}>
                      {[...Array(5)].map((_, s) => (
                        <Star key={s} className="h-3.5 w-3.5 fill-current" />
                      ))}
                    </div>
                    <p className="text-sm leading-relaxed opacity-85">&ldquo;{item.quote}&rdquo;</p>
                  </div>
                  <div className="mt-5 pt-3 border-t text-xs" style={{ borderColor: `${palette.text}10` }}>
                    <span className="font-semibold">{item.author}</span>
                    {item.role ? <span className="opacity-60"> — {item.role}</span> : null}
                  </div>
                </motion.div>
              ))}
            </motion.div>
          </div>
        </motion.section>
      );
    }

    case 'faq_accordion': {
      const items = Array.isArray(props.items)
        ? (props.items as Array<{ question: string; answer: string }>)
        : [];
      return <FaqAccordionSection title={String(props.title ?? 'FAQ')} items={items} palette={palette} displayFont={displayFont} radius={radius} pyClass={pyClass} />;
    }

    case 'lead_contact_form': {
      return (
        <LeadContactSection
          storeSlug={store.slug}
          sourcePage={activePageSlug}
          props={props}
          palette={palette}
          displayFont={displayFont}
          radius={radius}
          pyClass={pyClass}
          demoMode={demoMode}
        />
      );
    }

    case 'service_booking_cta':
    case 'countdown_promo': {
      return (
        <motion.section {...motionProps} style={sectionColors} className={pyClass}>
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div
              className={`border p-8 sm:p-12 flex flex-col gap-6 md:flex-row md:items-center md:justify-between ${radius}`}
              style={{
                backgroundColor: palette.primary,
                color: '#FFFFFF',
                borderColor: 'transparent',
              }}
            >
              <div className="max-w-2xl space-y-2">
                {props.badge || props.eyebrow ? (
                  <p className="text-xs font-semibold uppercase tracking-[0.2em] text-white/75">
                    {String(props.badge ?? props.eyebrow)}
                  </p>
                ) : null}
                <h2 className="text-2xl sm:text-3xl font-semibold" style={{ fontFamily: displayFont }}>
                  {String(props.title ?? '')}
                </h2>
                <p className="text-sm sm:text-base text-white/80">
                  {String(props.body ?? props.subtitle ?? '')}
                </p>
                {props.code ? (
                  <div className="pt-2 flex flex-wrap items-center gap-3 text-xs">
                    <span className="rounded bg-white/15 px-3 py-1 font-mono font-semibold tracking-wider">
                      CODE: {String(props.code)}
                    </span>
                    {props.endsAtText ? <span className="text-white/75">{String(props.endsAtText)}</span> : null}
                  </div>
                ) : null}
              </div>

              <div className="flex flex-wrap gap-3 shrink-0">
                <button
                  type="button"
                  onClick={() => onNavigateHref(String(props.ctaHref ?? '#featured-products'))}
                  className={`inline-flex items-center gap-2 px-6 py-3 text-sm font-semibold text-white transition-opacity hover:opacity-90 ${radius} cursor-pointer`}
                  style={{ backgroundColor: palette.accent, color: accentInk }}
                >
                  <span>{String(props.ctaLabel ?? 'Explore')}</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            </div>
          </div>
        </motion.section>
      );
    }

    case 'newsletter_banner': {
      return (
        <NewsletterBannerSection
          storeSlug={store.slug}
          sourcePage={activePageSlug}
          demoMode={demoMode}
          props={props}
          palette={palette}
          displayFont={displayFont}
          radius={radius}
          pyClass={pyClass}
        />
      );
    }

    case 'element_canvas': {
      return (
        <motion.section {...motionProps} style={sectionColors} className={pyClass}>
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 space-y-6">
            {props.eyebrow || props.title || props.subtitle || interactiveEditorMode ? (
              <div className={alignClass}>
                {props.eyebrow || interactiveEditorMode ? (
                  <InlineEditableText
                    as="p"
                    value={String(props.eyebrow ?? '')}
                    placeholder="Add eyebrow..."
                    editable={interactiveEditorMode}
                    onCommit={(next) => onUpdateProps({ eyebrow: next })}
                    className="text-xs font-semibold uppercase tracking-[0.18em] mb-1.5"
                    style={{ color: palette.accent }}
                  />
                ) : null}
                <InlineEditableText
                  as="h2"
                  value={String(props.title ?? 'Custom Section')}
                  editable={interactiveEditorMode}
                  onCommit={(next) => onUpdateProps({ title: next })}
                  className="text-2xl sm:text-3xl font-semibold tracking-tight"
                  style={{ fontFamily: displayFont }}
                />
                {props.subtitle || interactiveEditorMode ? (
                  <InlineEditableText
                    as="p"
                    value={String(props.subtitle ?? '')}
                    placeholder="Add subtitle..."
                    editable={interactiveEditorMode}
                    onCommit={(next) => onUpdateProps({ subtitle: next })}
                    className="mt-1.5 text-sm sm:text-base opacity-75"
                  />
                ) : null}
              </div>
            ) : null}
          </div>
        </motion.section>
      );
    }

    case 'video_showcase': {
      const embedUrl = toVideoEmbedUrl(String(props.videoUrl ?? ''));
      return (
        <motion.section {...motionProps} style={sectionColors} className={pyClass}>
          <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 space-y-6">
            <div className={`max-w-2xl space-y-2 ${alignClass === 'text-center' ? 'mx-auto text-center' : ''}`}>
              {props.eyebrow || interactiveEditorMode ? (
                <InlineEditableText
                  as="p"
                  value={String(props.eyebrow ?? '')}
                  placeholder="Add eyebrow..."
                  editable={interactiveEditorMode}
                  onCommit={(next) => onUpdateProps({ eyebrow: next })}
                  className="text-xs font-semibold uppercase tracking-[0.2em]"
                  style={{ color: palette.accent }}
                />
              ) : null}
              <InlineEditableText
                as="h2"
                value={String(props.title ?? 'Film & Showcase')}
                editable={interactiveEditorMode}
                onCommit={(next) => onUpdateProps({ title: next })}
                className="text-2xl sm:text-3xl font-semibold tracking-tight"
                style={{ fontFamily: displayFont }}
              />
              {props.subtitle || interactiveEditorMode ? (
                <InlineEditableText
                  as="p"
                  multiline
                  value={String(props.subtitle ?? '')}
                  placeholder="Add description..."
                  editable={interactiveEditorMode}
                  onCommit={(next) => onUpdateProps({ subtitle: next })}
                  className="text-sm sm:text-base opacity-75"
                />
              ) : null}
            </div>
            <div
              className={`overflow-hidden border aspect-video bg-black/5 flex items-center justify-center ${radius}`}
              style={{ borderColor: `${palette.text}14` }}
            >
              {embedUrl ? (
                <iframe
                  src={embedUrl}
                  title={String(props.title ?? 'Store Film')}
                  loading="lazy"
                  referrerPolicy="strict-origin-when-cross-origin"
                  className="w-full h-full"
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                  allowFullScreen
                />
              ) : (
                <div className="flex flex-col items-center gap-2 p-8 text-center opacity-70">
                  <Play className="h-8 w-8" />
                  <p className="text-xs font-medium">Set a YouTube or Vimeo link in the inspector.</p>
                </div>
              )}
            </div>
          </div>
        </motion.section>
      );
    }

    case 'size_guide': {
      // OWNER-TEMPLATE-FEATURES residual (size-guide slice): seller-authored
      // fit table for apparel/footwear storefronts. The canonical shared
      // parser owns the caps; an empty or malformed table renders the
      // title/note only — never a fabricated grid.
      const table = parseSizeGuideTable(props.table);
      const note = typeof props.note === 'string' ? props.note : '';
      const unit = typeof props.unit === 'string' ? props.unit.trim() : '';
      return (
        <motion.section {...motionProps} style={sectionColors} className={pyClass}>
          <div className="mx-auto max-w-3xl px-4 sm:px-6 lg:px-8 space-y-4">
            <InlineEditableText
              as="h2"
              value={String(props.title ?? 'Size Guide')}
              editable={interactiveEditorMode}
              onCommit={(next) => onUpdateProps({ title: next })}
              className="text-2xl sm:text-3xl font-semibold text-center"
              style={{ fontFamily: displayFont }}
            />
            {typeof props.subtitle === 'string' && props.subtitle ? (
              <InlineEditableText
                as="p"
                value={props.subtitle}
                editable={interactiveEditorMode}
                onCommit={(next) => onUpdateProps({ subtitle: next })}
                className="text-sm opacity-70 text-center max-w-xl mx-auto"
              />
            ) : null}
            {table ? (
              <div
                className="overflow-x-auto rounded-xl border"
                style={{ backgroundColor: palette.surface, borderColor: `${palette.text}14` }}
              >
                <table className="w-full min-w-[420px] text-left text-sm">
                  <thead>
                    <tr
                      style={{
                        backgroundColor: `${palette.text}0A`,
                        color: palette.text,
                        fontFamily: displayFont,
                      }}
                    >
                      {table.header.map((cell, i) => (
                        <th key={i} scope="col" className="px-4 py-3 font-semibold whitespace-nowrap">
                          {unit && i > 0 ? `${cell} (${unit})` : cell}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody style={{ color: palette.text }}>
                    {table.rows.map((row, r) => (
                      <tr key={r} className="border-t" style={{ borderColor: `${palette.text}10` }}>
                        {row.map((cell, c) => (
                          <td
                            key={c}
                            className={`px-4 py-2.5 whitespace-nowrap ${c === 0 ? 'font-semibold' : 'opacity-80'}`}
                          >
                            {cell}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : null}
            {note ? <p className="text-sm opacity-60 text-center max-w-xl mx-auto">{note}</p> : null}
          </div>
        </motion.section>
      );
    }
    case 'social_wall': {
      // OWNER-TEMPLATE-FEATURES residual (social/UGC rail slice): the
      // seller-curated community wall. The canonical shared parser owns the
      // caps and the honesty rules — only sanitizer-valid images render, and
      // an empty wall degrades to header + real profile rail, never a
      // fabricated grid or invented handles.
      const wallPosts = parseSocialWallPosts(props.posts);
      const wallLinks = parseSocialWallLinks(props.links);
      const wallAspect = ['aspect-[4/5]', 'aspect-square', 'aspect-[4/3]', 'aspect-[3/4]', 'aspect-square', 'aspect-[4/5]'];
      const wallLinkIcon = (label: string) => {
        const l = label.toLowerCase();
        if (l.includes('instagram')) return <Instagram className="h-3.5 w-3.5" />;
        if (l.includes('twitter') || l === 'x') return <Twitter className="h-3.5 w-3.5" />;
        if (l.includes('facebook')) return <Facebook className="h-3.5 w-3.5" />;
        if (l.includes('youtube')) return <Youtube className="h-3.5 w-3.5" />;
        if (l.includes('tiktok')) return <AtSign className="h-3.5 w-3.5" />;
        return <Link2 className="h-3.5 w-3.5" />;
      };
      return (
        <motion.section {...motionProps} style={sectionColors} className={pyClass}>
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className={`mb-8 ${alignClass}`}>
              <InlineEditableText
                as="h2"
                value={String(props.title ?? 'From the Community')}
                editable={interactiveEditorMode}
                onCommit={(next) => onUpdateProps({ title: next })}
                className="text-2xl sm:text-3xl font-semibold"
                style={{ fontFamily: displayFont }}
              />
              {props.subtitle || interactiveEditorMode ? (
                <InlineEditableText
                  as="p"
                  value={String(props.subtitle ?? '')}
                  placeholder="Add a wall caption..."
                  editable={interactiveEditorMode}
                  onCommit={(next) => onUpdateProps({ subtitle: next })}
                  className="mt-1.5 text-sm opacity-70"
                />
              ) : null}
            </div>
            {wallPosts.length > 0 ? (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {wallPosts.map((post, i) => {
                  const tile = (
                    <>
                      <img
                        src={post.image}
                        alt={post.caption || 'Community wall photo'}
                        referrerPolicy="no-referrer"
                        loading="lazy"
                        className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                      />
                      {post.caption || post.credit ? (
                        <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/70 via-black/25 to-transparent p-3 opacity-0 transition-opacity duration-200 group-hover:opacity-100">
                          {post.caption ? (
                            <p className="text-xs font-medium text-white">{post.caption}</p>
                          ) : null}
                          {post.credit ? (
                            <p className="mt-0.5 text-[11px] text-white/80">{post.credit}</p>
                          ) : null}
                        </div>
                      ) : null}
                    </>
                  );
                  const tileClass = `group relative overflow-hidden border ${wallAspect[i % wallAspect.length]} ${radius}`;
                  return post.href ? (
                    <a
                      key={`${post.image}-${i}`}
                      href={post.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={tileClass}
                      style={{ borderColor: `${palette.text}14` }}
                    >
                      {tile}
                    </a>
                  ) : (
                    <div
                      key={`${post.image}-${i}`}
                      className={tileClass}
                      style={{ borderColor: `${palette.text}14` }}
                    >
                      {tile}
                    </div>
                  );
                })}
              </div>
            ) : null}
            {wallLinks.length > 0 ? (
              <div
                className={`mt-6 flex flex-wrap items-center gap-2 ${
                  alignClass === 'text-center' ? 'justify-center' : ''
                }`}
              >
                {wallLinks.map((link) => (
                  <a
                    key={link.href}
                    href={link.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={`inline-flex items-center gap-1.5 border px-3 py-1.5 text-xs font-medium transition-opacity hover:opacity-80 ${radius}`}
                    style={{ borderColor: `${palette.text}22`, color: palette.text }}
                  >
                    {wallLinkIcon(link.label)}
                    {link.label}
                  </a>
                ))}
              </div>
            ) : null}
          </div>
        </motion.section>
      );
    }
    case 'rich_text':
    default: {
      const paragraphs = Array.isArray(props.paragraphs)
        ? (props.paragraphs as string[])
        : [String(props.body ?? '')].filter(Boolean);
      return (
        <motion.section {...motionProps} style={sectionColors} className={pyClass}>
          <div className="mx-auto max-w-3xl px-4 sm:px-6 lg:px-8 space-y-4">
            <InlineEditableText
              as="h2"
              value={String(props.title ?? '')}
              editable={interactiveEditorMode}
              onCommit={(next) => onUpdateProps({ title: next })}
              className="text-2xl sm:text-3xl font-semibold"
              style={{ fontFamily: displayFont }}
            />
            {paragraphs.map((p, idx) => (
              <InlineEditableText
                key={idx}
                as="p"
                multiline
                value={p}
                editable={interactiveEditorMode}
                onCommit={(next) => {
                  const nextParas = paragraphs.map((row, j) => (j === idx ? next : row));
                  onUpdateProps({ paragraphs: nextParas });
                }}
                className="text-base leading-relaxed opacity-80"
              />
            ))}
          </div>
        </motion.section>
      );
    }
  }
}

function FaqAccordionSection({
  title,
  items,
  palette,
  displayFont,
  radius,
  pyClass,
}: {
  title: string;
  items: Array<{ question: string; answer: string }>;
  palette: PageBuilderAST['theme']['palette'];
  displayFont: string;
  radius: string;
  pyClass: string;
}) {
  const [openIdx, setOpenIdx] = useState<number | null>(0);
  return (
    <section className={pyClass}>
      <div className="mx-auto max-w-3xl px-4 sm:px-6 lg:px-8">
        <h2 className="mb-8 text-2xl sm:text-3xl font-semibold text-center" style={{ fontFamily: displayFont }}>
          {title}
        </h2>
        <div className="space-y-3">
          {items.map((item, idx) => {
            const isOpen = openIdx === idx;
            const btnId = `faq-btn-${idx}`;
            const panelId = `faq-panel-${idx}`;
            return (
              <div
                key={idx}
                className={`border overflow-hidden ${radius}`}
                style={{ backgroundColor: palette.surface, borderColor: `${palette.text}14` }}
              >
                <button
                  id={btnId}
                  type="button"
                  aria-expanded={isOpen}
                  aria-controls={panelId}
                  onClick={() => setOpenIdx(isOpen ? null : idx)}
                  className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left text-sm sm:text-base font-medium cursor-pointer"
                >
                  <span>{item.question}</span>
                  <ChevronDown className={`h-4 w-4 shrink-0 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
                </button>
                {isOpen ? (
                  <div
                    id={panelId}
                    role="region"
                    aria-labelledby={btnId}
                    className="px-5 pb-4 text-sm opacity-75 leading-relaxed"
                  >
                    {item.answer}
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}

function LeadContactSection({
  storeSlug,
  sourcePage,
  props,
  palette,
  displayFont,
  radius,
  pyClass,
  demoMode,
}: {
  storeSlug: string;
  sourcePage: string;
  props: Record<string, unknown>;
  palette: PageBuilderAST['theme']['palette'];
  displayFont: string;
  radius: string;
  pyClass: string;
  demoMode: boolean;
}) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [subject, setSubject] = useState('Storefront Inquiry');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      if (!demoMode) {
        await submitStoreLead(storeSlug, {
          name: name.trim(),
          email: email.trim(),
          phone: phone.trim() || undefined,
          subject: subject.trim() || 'Storefront Inquiry',
          message: message.trim(),
          sourcePage,
        });
      }
      setSent(true);
      setName('');
      setEmail('');
      setPhone('');
      setMessage('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send inquiry');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section id="contact" className={pyClass}>
      <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8">
        <div
          className={`border p-6 sm:p-10 shadow-sm ${radius}`}
          style={{ backgroundColor: palette.surface, borderColor: `${palette.text}14` }}
        >
          <div className="mb-6 space-y-2">
            <h2 className="text-2xl sm:text-3xl font-semibold" style={{ fontFamily: displayFont }}>
              {String(props.title ?? 'Send Us an Inquiry')}
            </h2>
            {props.subtitle ? <p className="text-sm opacity-75">{String(props.subtitle)}</p> : null}
          </div>

          {sent ? (
            <div className={`border border-emerald-200 bg-emerald-50 p-5 text-sm text-emerald-900 ${radius}`}>
              <div className="flex items-center gap-2 font-semibold">
                <Check className="h-4 w-4 text-emerald-700" />
                <span>{String(props.successMessage ?? 'Inquiry delivered to the seller dashboard.')}</span>
              </div>
              <button
                type="button"
                onClick={() => setSent(false)}
                className="mt-3 text-xs font-medium underline"
              >
                Send another inquiry
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="grid gap-4 sm:grid-cols-2">
              <label className="space-y-1 text-xs font-medium">
                <span>Your Name *</span>
                <input
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Alex Rivera"
                  className={`w-full border px-3.5 py-2.5 text-sm outline-none focus:ring-2 ${radius}`}
                  style={{ borderColor: `${palette.text}20`, backgroundColor: palette.background }}
                />
              </label>
              <label className="space-y-1 text-xs font-medium">
                <span>Email Address *</span>
                <input
                  required
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="alex@company.com"
                  className={`w-full border px-3.5 py-2.5 text-sm outline-none focus:ring-2 ${radius}`}
                  style={{ borderColor: `${palette.text}20`, backgroundColor: palette.background }}
                />
              </label>
              <label className="space-y-1 text-xs font-medium">
                <span>Phone (Optional)</span>
                <input
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+1 415 555 0140"
                  className={`w-full border px-3.5 py-2.5 text-sm outline-none focus:ring-2 ${radius}`}
                  style={{ borderColor: `${palette.text}20`, backgroundColor: palette.background }}
                />
              </label>
              <label className="space-y-1 text-xs font-medium">
                <span>Subject</span>
                <input
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  className={`w-full border px-3.5 py-2.5 text-sm outline-none focus:ring-2 ${radius}`}
                  style={{ borderColor: `${palette.text}20`, backgroundColor: palette.background }}
                />
              </label>
              <label className="space-y-1 text-xs font-medium sm:col-span-2">
                <span>Message *</span>
                <textarea
                  required
                  rows={4}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="Tell us about sizing, bulk order quantity, or service questions..."
                  className={`w-full border px-3.5 py-2.5 text-sm outline-none focus:ring-2 ${radius}`}
                  style={{ borderColor: `${palette.text}20`, backgroundColor: palette.background }}
                />
              </label>

              {error ? <p role="alert" className="text-xs text-rose-600 sm:col-span-2">{error}</p> : null}

              <div className="sm:col-span-2 flex justify-end">
                <button
                  type="submit"
                  disabled={submitting}
                  className={`inline-flex items-center gap-2 px-6 py-3 text-sm font-semibold text-white transition-opacity hover:opacity-95 disabled:opacity-50 ${radius} cursor-pointer`}
                  style={{ backgroundColor: palette.primary }}
                >
                  <Mail className="h-4 w-4" />
                  <span>{submitting ? 'Sending...' : String(props.submitLabel ?? 'Send Inquiry')}</span>
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </section>
  );
}

function NewsletterBannerSection({
  storeSlug,
  sourcePage,
  demoMode,
  props,
  palette,
  displayFont,
  radius,
  pyClass,
}: {
  storeSlug: string;
  sourcePage: string;
  demoMode: boolean;
  props: Record<string, unknown>;
  palette: PageBuilderAST['theme']['palette'];
  displayFont: string;
  radius: string;
  pyClass: string;
}) {
  const [email, setEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [joined, setJoined] = useState(false);

  const handleJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = email.trim();
    if (!clean) return;
    setError(null);
    setSubmitting(true);
    try {
      if (!demoMode) {
        await submitStoreLead(storeSlug, buildNewsletterLeadPayload(clean, sourcePage));
      }
      setJoined(true);
      setEmail('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to subscribe right now.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className={pyClass}>
      <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8">
        <div
          className={`border p-8 text-center space-y-4 ${radius}`}
          style={{ backgroundColor: palette.surface, borderColor: `${palette.text}14` }}
        >
          <h3 className="text-2xl font-semibold" style={{ fontFamily: displayFont }}>
            {String(props.title ?? 'Stay in the Loop')}
          </h3>
          {props.subtitle ? <p className="text-sm opacity-70 max-w-lg mx-auto">{String(props.subtitle)}</p> : null}
          {joined ? (
            <p role="status" className="text-sm font-medium text-emerald-700">Subscribed! Watch your inbox for our next release.</p>
          ) : (
            <form onSubmit={handleJoin} className="mx-auto flex max-w-md flex-col gap-2">
              <div className="flex gap-2">
                <input
                  type="email"
                  required
                  aria-label="Email address"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className={`flex-1 border px-3.5 py-2.5 text-sm outline-none ${radius}`}
                  style={{ borderColor: `${palette.text}20`, backgroundColor: palette.background }}
                />
                <button
                  type="submit"
                  disabled={submitting}
                  className={`px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-50 ${radius} cursor-pointer`}
                  style={{ backgroundColor: palette.primary }}
                >
                  {submitting ? 'Joining...' : String(props.ctaLabel ?? 'Join')}
                </button>
              </div>
              {error ? <p role="alert" className="text-xs text-rose-600">{error}</p> : null}
            </form>
          )}
        </div>
      </div>
    </section>
  );
}
