'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Menu, Search, ShoppingBag, Sparkles } from 'lucide-react';
import type { PageBuilderAST, PageSection } from '@easyshop/shared';
import { instantiateTemplateAst, type AgencyTemplate } from '@/lib/templates';
import {
  PREVIEW_DESKTOP_WIDTH,
  computeScale,
  previewImageUrl,
  radiusClassFor,
  scaledHeight,
} from './template-preview-helpers';

/**
 * Live, scaled-down preview of a storefront template.
 *
 * Previews render the SAME visual conventions as StorefrontRenderer (palette,
 * typography, radius, section layouts) from the template's instantiated AST,
 * so what a seller sees while choosing is what they get after applying. The
 * surface is intentionally static (no products/chat/editing) and the whole
 * design is scaled with a CSS transform to fit its container.
 */

/** Loads the display/body fonts for a previewed template via a dedicated
 * stylesheet link (separate key from StorefrontRenderer's loader so the two
 * never fight over the same element). Removed on unmount; the browser HTTP
 * cache makes re-adding cheap. */
export function usePreviewFonts(templateId: string, displayFont?: string, bodyFont?: string): void {
  useEffect(() => {
    const families = Array.from(new Set([displayFont, bodyFont].filter(Boolean)));
    if (families.length === 0) return;
    const params = families
      .map((f) => `family=${encodeURIComponent(f as string).replace(/%20/g, '+')}:wght@400;500;600;700`)
      .join('&');
    const key = `tp-${templateId}`;
    let link = document.querySelector<HTMLLinkElement>(`link[data-template-preview-fonts="${key}"]`);
    if (!link) {
      link = document.createElement('link');
      link.rel = 'stylesheet';
      link.dataset.templatePreviewFonts = key;
      document.head.appendChild(link);
    }
    const href = `https://fonts.googleapis.com/css2?${params}&display=swap`;
    if (link.href !== href) link.href = href;
    return () => {
      link?.remove();
    };
  }, [templateId, displayFont, bodyFont]);
}

interface FrameProps {
  designWidth: number;
  className?: string;
  children: React.ReactNode;
}

/** Fixed-width design scaled down to fit the measured container width. */
export function TemplatePreviewFrame({ designWidth, className, children }: FrameProps) {
  const outerRef = useRef<HTMLDivElement | null>(null);
  const innerRef = useRef<HTMLDivElement | null>(null);
  const [containerWidth, setContainerWidth] = useState(0);
  const [designHeight, setDesignHeight] = useState(0);

  useEffect(() => {
    const outer = outerRef.current;
    const inner = innerRef.current;
    if (!outer || !inner) return;
    const outerObserver = new ResizeObserver((entries) => {
      for (const entry of entries) setContainerWidth(entry.contentRect.width);
    });
    const innerObserver = new ResizeObserver((entries) => {
      for (const entry of entries) setDesignHeight(entry.contentRect.height);
    });
    outerObserver.observe(outer);
    innerObserver.observe(inner);
    return () => {
      outerObserver.disconnect();
      innerObserver.disconnect();
    };
  }, []);

  const scale = computeScale(containerWidth, designWidth);
  const height = scaledHeight(containerWidth, designWidth, designHeight);

  return (
    <div ref={outerRef} className={`relative overflow-hidden ${className ?? ''}`} aria-hidden="true">
      <div
        ref={innerRef}
        className="pointer-events-none absolute left-0 top-0 origin-top-left select-none"
        style={{
          width: designWidth,
          transform: `scale(${scale})`,
          visibility: containerWidth > 0 ? 'visible' : 'hidden',
        }}
      >
        {children}
      </div>
      {/* Reserve exactly the scaled height so layout never shifts on measure */}
      <div style={{ height: containerWidth > 0 ? height : undefined }} />
    </div>
  );
}

function placeholderImage(section: PageSection, imagery: string[], index: number): string {
  const explicit = section.props?.imageUrl;
  if (typeof explicit === 'string' && explicit) return previewImageUrl(explicit, 640);
  const source = imagery[index % Math.max(imagery.length, 1)];
  return previewImageUrl(source, 640);
}

/** Static render of the template home page at design width. */
export function TemplatePreviewSurface({
  ast,
  imagery,
  mobile = false,
}: {
  ast: PageBuilderAST;
  imagery: string[];
  mobile?: boolean;
}) {
  const palette = ast.theme.palette;
  const radius = radiusClassFor(ast.theme);
  const displayFont = `"${ast.theme.typography.displayFont}", Georgia, serif`;
  const page = ast.pages.find((p) => p.slug === 'home') ?? ast.pages[0];
  const sections = (page ? page.sections : []).filter((s) => s.visible !== false);

  return (
    <div
      style={{
        backgroundColor: palette.background,
        color: palette.text,
        fontFamily: `"${ast.theme.typography.bodyFont}", system-ui, sans-serif`,
      }}
    >
      {/* Announcement bar */}
      {sections
        .filter((s) => s.type === 'announcement_bar')
        .map((s) => (
          <div
            key={s.id}
            className="px-4 py-2.5 text-center text-sm font-medium"
            style={{
              backgroundColor: s.style?.backgroundColor || palette.primary,
              color: s.style?.textColor || '#FFFFFF',
            }}
          >
            {String(s.props?.text ?? '')}
          </div>
        ))}

      {/* Header — mirrors the 3-zone storefront header */}
      <header
        className="border-b backdrop-blur-md"
        style={{ backgroundColor: `${palette.surface}eb`, borderColor: `${palette.text}14` }}
      >
        <div className={`mx-auto flex items-center justify-between gap-4 px-8 ${mobile ? 'h-14' : 'h-16 max-w-7xl'}`}>
          <span
            className={`font-semibold tracking-tight ${mobile ? 'truncate text-sm' : 'text-lg'}`}
            style={{ fontFamily: displayFont }}
          >
            {ast.header.logoText}
          </span>
          {mobile ? (
            <div className="flex shrink-0 items-center gap-3">
              <Search className="h-4 w-4 opacity-70" />
              <ShoppingBag className="h-4 w-4 opacity-70" />
              <Menu className="h-4 w-4 opacity-70" />
            </div>
          ) : (
            <>
              <nav className="hidden items-center gap-6 text-sm md:flex">
                {ast.header.navItems.slice(0, 5).map((item) => (
                  <span key={item.id} className="opacity-80">
                    {item.label}
                  </span>
                ))}
              </nav>
              <div className="flex items-center gap-4">
                <Search className="h-4 w-4 opacity-70" />
                <ShoppingBag className="h-4 w-4 opacity-70" />
                <span
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white ${radius}`}
                  style={{ backgroundColor: palette.primary }}
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  Chat
                </span>
              </div>
            </>
          )}
        </div>
      </header>

      {/* Body sections */}
      {sections.map((section, index) => {
        const props = section.props ?? {};
        switch (section.type) {
          case 'hero': {
            const headline = String(props.headline ?? '');
            const isOverlay = section.variant === 'overlay';
            const isCentered = section.variant === 'centered';
            const imageUrl = placeholderImage(section, imagery, 0);
            if (isOverlay) {
              return (
                <section key={section.id} className="relative overflow-hidden">
                  <div className={`relative flex items-center ${mobile ? 'min-h-[420px]' : 'min-h-[540px]'}`}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={imageUrl}
                      alt=""
                      loading="lazy"
                      className="absolute inset-0 h-full w-full object-cover"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/45 to-black/25" />
                    <div className="relative z-10 mx-auto w-full max-w-7xl px-8 py-16 text-white">
                      <p className="mb-3 text-xs font-semibold uppercase tracking-[0.2em] text-white/80">
                        {String(props.badge ?? '')}
                      </p>
                      <h1
                        className={`font-semibold leading-[1.05] tracking-tight ${mobile ? 'text-4xl' : 'max-w-3xl text-6xl'}`}
                        style={{ fontFamily: displayFont }}
                      >
                        {headline}
                      </h1>
                      <p className={`mt-4 text-white/85 ${mobile ? 'text-base' : 'max-w-xl text-lg'}`}>
                        {String(props.subheadline ?? '')}
                      </p>
                      <div className="mt-8 flex flex-wrap items-center gap-3">
                        <span
                          className={`inline-flex items-center gap-2 px-6 py-3 text-sm font-semibold text-white ${radius}`}
                          style={{ backgroundColor: palette.accent }}
                        >
                          {String(props.ctaPrimaryLabel ?? '')}
                          <ArrowRight className="h-4 w-4" />
                        </span>
                        <span
                          className={`inline-flex items-center gap-2 border border-white/40 bg-white/10 px-5 py-3 text-sm font-medium text-white ${radius}`}
                        >
                          {String(props.ctaSecondaryLabel ?? '')}
                        </span>
                      </div>
                    </div>
                  </div>
                </section>
              );
            }
            return (
              <section key={section.id} className="py-16" style={{ backgroundColor: palette.background }}>
                <div className="mx-auto max-w-7xl px-8">
                  <div
                    className={`grid items-center gap-8 ${isCentered && !mobile ? 'mx-auto max-w-4xl text-center' : mobile ? 'grid-cols-1' : 'grid-cols-12 gap-10'}`}
                  >
                    <div
                      className={`space-y-6 ${isCentered && !mobile ? '' : mobile ? 'text-left' : 'col-span-6'}`}
                    >
                      <p
                        className="text-xs font-semibold uppercase tracking-[0.2em]"
                        style={{ color: palette.accent }}
                      >
                        {String(props.badge ?? '')}
                      </p>
                      <h1
                        className={`font-semibold leading-[1.06] tracking-tight ${mobile ? 'text-4xl' : 'text-[3.4rem]'}`}
                        style={{ fontFamily: displayFont }}
                      >
                        {headline}
                      </h1>
                      <p className={`leading-relaxed opacity-80 ${mobile ? 'text-base' : 'max-w-xl text-lg'}`}>
                        {String(props.subheadline ?? '')}
                      </p>
                      <div
                        className={`flex flex-wrap items-center gap-3 ${
                          isCentered && !mobile ? 'justify-center' : 'justify-start'
                        }`}
                      >
                        <span
                          className={`inline-flex items-center gap-2 px-6 py-3 text-sm font-semibold text-white ${radius}`}
                          style={{ backgroundColor: palette.primary }}
                        >
                          {String(props.ctaPrimaryLabel ?? '')}
                          <ArrowRight className="h-4 w-4" />
                        </span>
                        <span
                          className={`inline-flex items-center gap-2 border px-5 py-3 text-sm font-medium ${radius}`}
                          style={{ borderColor: `${palette.text}25` }}
                        >
                          {String(props.ctaSecondaryLabel ?? '')}
                        </span>
                      </div>
                    </div>
                    {!isCentered || mobile ? (
                      <div className={mobile ? '' : 'col-span-6'}>
                        <div
                          className={`aspect-[4/3] overflow-hidden border shadow-sm ${radius}`}
                          style={{ borderColor: `${palette.text}14`, backgroundColor: palette.surface }}
                        >
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={imageUrl} alt="" loading="lazy" className="h-full w-full object-cover" />
                        </div>
                      </div>
                    ) : null}
                  </div>
                </div>
              </section>
            );
          }

          case 'stats_proof': {
            const items = Array.isArray(props.items)
              ? (props.items as Array<{ value: string; label: string }>)
              : [];
            return (
              <section
                key={section.id}
                className="border-y py-10"
                style={{ backgroundColor: palette.surface, borderColor: `${palette.text}14` }}
              >
                <div className={`mx-auto grid max-w-7xl gap-6 px-8 ${mobile ? 'grid-cols-2' : 'grid-cols-2 md:grid-cols-4'}`}>
                  {items.slice(0, 4).map((item, i) => (
                    <div key={i} className="text-center">
                      <div
                        className="text-3xl font-semibold"
                        style={{ fontFamily: displayFont, color: palette.accent }}
                      >
                        {item.value}
                      </div>
                      <div className="mt-1 text-sm opacity-70">{item.label}</div>
                    </div>
                  ))}
                </div>
              </section>
            );
          }

          case 'featured_products': {
            return (
              <section key={section.id} className="py-16">
                <div className="mx-auto max-w-7xl px-8">
                  <h2 className="text-3xl font-semibold tracking-tight" style={{ fontFamily: displayFont }}>
                    {String(props.title ?? '')}
                  </h2>
                  <p className="mt-2 text-base opacity-70">{String(props.subtitle ?? '')}</p>
                  <div className={`mt-8 grid gap-5 ${mobile ? 'grid-cols-2' : 'grid-cols-4'}`}>
                    {[0, 1, 2, 3].map((i) => (
                      <div key={i}>
                        <div
                          className={`aspect-square overflow-hidden border ${radius}`}
                          style={{ borderColor: `${palette.text}14`, backgroundColor: palette.surface }}
                        >
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={placeholderImage(section, imagery, i)}
                            alt=""
                            loading="lazy"
                            className="h-full w-full object-cover"
                          />
                        </div>
                        <div className="mt-3 space-y-2">
                          <div
                            className="h-3 w-4/5"
                            style={{ backgroundColor: `${palette.text}2e`, borderRadius: 999 }}
                          />
                          <div
                            className="h-3 w-2/5"
                            style={{ backgroundColor: palette.accent, borderRadius: 999, opacity: 0.75 }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </section>
            );
          }

          case 'editorial_story': {
            const imageLeft = section.variant === 'image_left';
            const imageUrl = placeholderImage(section, imagery, 1);
            return (
              <section key={section.id} className="py-16">
                <div className={`mx-auto grid max-w-7xl items-center gap-8 px-8 ${mobile ? 'grid-cols-1' : 'grid-cols-2 gap-10'}`}>
                  <div className={!imageLeft && !mobile ? 'order-2' : !imageLeft ? 'order-2' : ''}>
                    <div
                      className={`aspect-[4/3] overflow-hidden border ${radius}`}
                      style={{ borderColor: `${palette.text}14`, backgroundColor: palette.surface }}
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={imageUrl} alt="" loading="lazy" className="h-full w-full object-cover" />
                    </div>
                  </div>
                  <div className={`space-y-5 ${imageLeft && !mobile ? 'order-2' : !imageLeft && !mobile ? 'order-1' : ''}`}>
                    <p
                      className="text-xs font-semibold uppercase tracking-[0.2em]"
                      style={{ color: palette.accent }}
                    >
                      {String(props.eyebrow ?? '')}
                    </p>
                    <h2 className={`font-semibold leading-tight tracking-tight ${mobile ? 'text-3xl' : 'text-4xl'}`} style={{ fontFamily: displayFont }}>
                      {String(props.title ?? '')}
                    </h2>
                    <p className="text-base leading-relaxed opacity-75">{String(props.body ?? '')}</p>
                    <span
                      className={`inline-flex items-center gap-1.5 border px-5 py-2.5 text-sm font-medium ${radius}`}
                      style={{ borderColor: `${palette.text}25` }}
                    >
                      {String(props.ctaLabel ?? '')}
                      <ArrowRight className="h-4 w-4" />
                    </span>
                  </div>
                </div>
              </section>
            );
          }

          case 'testimonials': {
            const items = Array.isArray(props.items)
              ? (props.items as Array<{ quote: string; author: string; role: string }>)
              : [];
            return (
              <section key={section.id} className="py-16" style={{ backgroundColor: palette.surface }}>
                <div className="mx-auto max-w-7xl px-8">
                  <h2 className="text-3xl font-semibold tracking-tight" style={{ fontFamily: displayFont }}>
                    {String(props.title ?? '')}
                  </h2>
                  <div className={`mt-8 grid gap-5 ${mobile ? 'grid-cols-1' : 'grid-cols-2'}`}>
                    {items.slice(0, 2).map((item, i) => (
                      <figure
                        key={i}
                        className={`border p-6 ${radius}`}
                        style={{ borderColor: `${palette.text}14`, backgroundColor: palette.background }}
                      >
                        <blockquote className="text-base leading-relaxed opacity-85">“{item.quote}”</blockquote>
                        <figcaption className="mt-4 text-sm font-medium" style={{ color: palette.accent }}>
                          {item.author} · {item.role}
                        </figcaption>
                      </figure>
                    ))}
                  </div>
                </div>
              </section>
            );
          }

          default:
            return null;
        }
      })}

      {/* Footer */}
      <footer className="border-t py-12" style={{ backgroundColor: palette.surface, borderColor: `${palette.text}14` }}>
          <div className="mx-auto max-w-7xl px-8">
          <div className={`grid gap-8 ${mobile ? 'grid-cols-1 gap-6' : 'grid-cols-3'}`}>
            <div>
              <span className="text-lg font-semibold" style={{ fontFamily: displayFont }}>
                {ast.header.logoText}
              </span>
            </div>
            {ast.footer.columns.map((col) => (
              <div key={col.id}>
                <div className="text-xs font-semibold uppercase tracking-[0.14em] opacity-60">{col.title}</div>
                <ul className="mt-3 space-y-2 text-sm opacity-75">
                  {col.links.slice(0, 3).map((link, i) => (
                    <li key={i}>{link.label}</li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
          <div className="mt-8 border-t pt-6 text-xs opacity-60" style={{ borderColor: `${palette.text}14` }}>
            {ast.footer.copyrightText}
          </div>
        </div>
      </footer>
    </div>
  );
}

/** Card-sized cropped preview (header + hero region) used in galleries. */
export function TemplatePreviewCard({
  template,
  className,
}: {
  template: AgencyTemplate;
  className?: string;
}) {
  const ast = useMemo(
    () => instantiateTemplateAst(template, { storeName: template.name }),
    [template]
  );
  usePreviewFonts(template.id, ast.theme.typography.displayFont, ast.theme.typography.bodyFont);
  const imagery = useMemo(
    () => [template.previewImageUrl, template.storyImageUrl].filter(Boolean),
    [template.previewImageUrl, template.storyImageUrl]
  );

  return (
    <TemplatePreviewFrame designWidth={PREVIEW_DESKTOP_WIDTH} className={className}>
      <TemplatePreviewSurface ast={ast} imagery={imagery} />
    </TemplatePreviewFrame>
  );
}
