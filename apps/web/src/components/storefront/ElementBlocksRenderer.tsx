'use client';

import React, { type CSSProperties } from 'react';
import { ArrowDown, ArrowRight, ArrowUp, Copy, Play, Trash2 } from 'lucide-react';
import type { ElementStyle, PageBuilderAST, SectionElement } from '@easyshop/shared';
import { pickHeadingTone } from '@/lib/color-contrast';
import { EditableImage } from './EditableImage';
import { InlineEditableText } from './InlineEditableText';

export interface ElementBlocksRendererProps {
  ast: PageBuilderAST;
  sectionId: string;
  elements: SectionElement[];
  columns?: 1 | 2 | 3 | 4;
  isMobilePreview?: boolean;
  editable?: boolean;
  selectedElementId?: string | null;
  onSelectElement?: (elementId: string) => void;
  onUpdateElement?: (elementId: string, patch: Partial<SectionElement>) => void;
  onMoveElement?: (elementId: string, dir: 'up' | 'down') => void;
  onDuplicateElement?: (elementId: string) => void;
  onDeleteElement?: (elementId: string) => void;
  onRequestImageEdit?: (title: string, currentUrl: string, onApply: (url: string) => void) => void;
  onNavigateHref?: (href: string) => void;
}

export function toVideoEmbedUrl(rawUrl: string): string | null {
  const clean = rawUrl.trim();
  const directYt = clean.match(/^https:\/\/www\.youtube-nocookie\.com\/embed\/([A-Za-z0-9_-]{6,64})(?:\?.*)?$/);
  if (directYt) {
    return `https://www.youtube-nocookie.com/embed/${directYt[1]}`;
  }
  const directVimeo = clean.match(/^https:\/\/player\.vimeo\.com\/video\/(\d{1,16})(?:\?.*)?$/);
  if (directVimeo) {
    return `https://player.vimeo.com/video/${directVimeo[1]}`;
  }
  const ytMatch = clean.match(/(?:youtube\.com\/(?:watch\?v=|embed\/)|youtu\.be\/)([A-Za-z0-9_-]{6,64})/);
  if (ytMatch) {
    return `https://www.youtube-nocookie.com/embed/${ytMatch[1]}`;
  }
  const vimeoMatch = clean.match(/vimeo\.com\/(?:video\/)?(\d{1,16})/);
  if (vimeoMatch) {
    return `https://player.vimeo.com/video/${vimeoMatch[1]}`;
  }
  return null;
}

export function resolveElementInlineStyle(style?: ElementStyle): CSSProperties {
  if (!style) return {};
  const css: CSSProperties = {};
  if (style.textColor) css.color = style.textColor;
  if (style.backgroundColor) css.backgroundColor = style.backgroundColor;
  if (style.fontFamily) css.fontFamily = style.fontFamily;
  if (style.fontSizePx !== undefined) css.fontSize = `${style.fontSizePx}px`;
  if (style.fontWeight) css.fontWeight = Number(style.fontWeight);
  if (style.textAlign) css.textAlign = style.textAlign;
  if (style.paddingTopPx !== undefined) css.paddingTop = `${style.paddingTopPx}px`;
  if (style.paddingBottomPx !== undefined) css.paddingBottom = `${style.paddingBottomPx}px`;
  if (style.paddingXPx !== undefined) {
    css.paddingLeft = `${style.paddingXPx}px`;
    css.paddingRight = `${style.paddingXPx}px`;
  }
  if (style.borderWidthPx) {
    css.borderWidth = `${style.borderWidthPx}px`;
    css.borderStyle = 'solid';
    css.borderColor = style.borderColor || 'currentColor';
  }
  if (style.borderRadiusPx !== undefined) css.borderRadius = `${style.borderRadiusPx}px`;
  if (style.opacity !== undefined) css.opacity = style.opacity;
  return css;
}

export function ElementBlocksRenderer({
  ast,
  elements,
  columns = 2,
  isMobilePreview = false,
  editable = false,
  selectedElementId,
  onSelectElement,
  onUpdateElement,
  onMoveElement,
  onDuplicateElement,
  onDeleteElement,
  onRequestImageEdit,
  onNavigateHref,
}: ElementBlocksRendererProps) {
  if (!elements || elements.length === 0) return null;

  const palette = ast.theme.palette;
  // Dark templates: brand primary can equal the background, so derive a
  // readable heading tone (primary when AA-safe, else the palette text).
  const headingTone = pickHeadingTone(palette.primary, palette.text, palette.background, palette.surface);
  const radiusClass =
    ast.theme.radius === 'none'
      ? 'rounded-none'
      : ast.theme.radius === 'sm'
        ? 'rounded-md'
        : ast.theme.radius === 'lg'
          ? 'rounded-2xl'
          : ast.theme.radius === 'full'
            ? 'rounded-3xl'
            : 'rounded-xl';

  const colClass = isMobilePreview
    ? 'grid-cols-1'
    : columns === 4
      ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4'
      : columns === 3
        ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3'
        : columns === 2
          ? 'grid-cols-1 md:grid-cols-2'
          : 'grid-cols-1';

  const displayFont = `"${ast.theme.typography.displayFont}", Georgia, serif`;

  return (
    <div className={`grid ${colClass} gap-5 items-start`}>
      {elements.map((el, idx) => {
        const isSelected = editable && selectedElementId === el.id;
        const hiddenForDevice = isMobilePreview ? el.style?.hideOnMobile : el.style?.hideOnDesktop;
        if (hiddenForDevice && !editable) {
          return null;
        }

        const customCss = resolveElementInlineStyle(el.style);
        const spanFull = el.type === 'divider' || el.type === 'spacer';

        return (
          <div
            key={el.id}
            onClick={(e) => {
              if (!editable) return;
              e.stopPropagation();
              onSelectElement?.(el.id);
            }}
            className={`group/el relative transition-all ${spanFull ? 'col-span-full' : ''} ${
              editable && isSelected
                ? 'ring-2 ring-[#2563EB] p-1 -m-1'
                : editable
                  ? 'hover:outline hover:outline-1 hover:outline-dashed hover:outline-[#2563EB]/70'
                  : ''
            } ${hiddenForDevice && editable ? 'opacity-40' : ''}`}
          >
            {editable ? (
              <div
                onClick={(e) => e.stopPropagation()}
                className={`z-20 absolute -top-7 right-0 flex items-center gap-0.5 bg-[#141413] text-white px-1.5 py-0.5 text-[10px] shadow-md transition-opacity ${
                  isSelected ? 'opacity-100' : 'opacity-0 group-hover/el:opacity-100'
                }`}
              >
                <span className="font-mono uppercase px-1 text-white/80">{el.type.replace(/_/g, ' ')}</span>
                <button
                  type="button"
                  disabled={idx === 0}
                  onClick={() => onMoveElement?.(el.id, 'up')}
                  aria-label="Move element up"
                  className="p-0.5 hover:bg-white/20 disabled:opacity-30 cursor-pointer"
                >
                  <ArrowUp className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  disabled={idx === elements.length - 1}
                  onClick={() => onMoveElement?.(el.id, 'down')}
                  aria-label="Move element down"
                  className="p-0.5 hover:bg-white/20 disabled:opacity-30 cursor-pointer"
                >
                  <ArrowDown className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  onClick={() => onDuplicateElement?.(el.id)}
                  aria-label="Duplicate element"
                  className="p-0.5 hover:bg-white/20 cursor-pointer"
                >
                  <Copy className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteElement?.(el.id)}
                  aria-label="Delete element"
                  className="p-0.5 text-rose-300 hover:bg-rose-600/40 cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
            ) : null}

            {el.type === 'heading' ? (
              <InlineEditableText
                as="h3"
                value={el.content || 'Heading'}
                editable={editable}
                onFocusSelect={() => onSelectElement?.(el.id)}
                onCommit={(next) => onUpdateElement?.(el.id, { content: next })}
                className="text-2xl sm:text-3xl font-semibold leading-tight"
                style={{ fontFamily: displayFont, ...customCss }}
              />
            ) : null}

            {el.type === 'text' ? (
              <InlineEditableText
                as="p"
                multiline
                value={el.content || ''}
                editable={editable}
                onFocusSelect={() => onSelectElement?.(el.id)}
                onCommit={(next) => onUpdateElement?.(el.id, { content: next })}
                className="text-sm sm:text-base leading-relaxed opacity-85"
                style={customCss}
              />
            ) : null}

            {el.type === 'badge' ? (
              <div style={{ textAlign: customCss.textAlign }}>
                <InlineEditableText
                  as="span"
                  value={el.content || 'Highlight'}
                  editable={editable}
                  onFocusSelect={() => onSelectElement?.(el.id)}
                  onCommit={(next) => onUpdateElement?.(el.id, { content: next })}
                  className="inline-flex items-center px-2.5 py-1 text-[11px] font-semibold uppercase tracking-[0.14em]"
                  style={{
                    backgroundColor: customCss.backgroundColor || `${palette.accent}18`,
                    color: customCss.color || palette.accent,
                    ...customCss,
                  }}
                />
              </div>
            ) : null}

            {el.type === 'button' ? (
              <div style={{ textAlign: customCss.textAlign }}>
                {editable ? (
                  <span
                    className={`inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold ${radiusClass}`}
                    style={{
                      backgroundColor:
                        el.buttonVariant === 'outline' || el.buttonVariant === 'ghost'
                          ? 'transparent'
                          : customCss.backgroundColor || palette.primary,
                      color:
                        el.buttonVariant === 'outline' || el.buttonVariant === 'ghost'
                          ? customCss.color || palette.text
                          : '#FFFFFF',
                      border:
                        el.buttonVariant === 'outline'
                          ? `1px solid ${palette.text}35`
                          : '1px solid transparent',
                      ...customCss,
                    }}
                  >
                    <InlineEditableText
                      value={el.content || 'Button Label'}
                      editable
                      onFocusSelect={() => onSelectElement?.(el.id)}
                      onCommit={(next) => onUpdateElement?.(el.id, { content: next })}
                    />
                    <ArrowRight className="w-3.5 h-3.5" />
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => onNavigateHref?.(el.href || '#featured-products')}
                    className={`inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold transition-opacity hover:opacity-90 cursor-pointer ${radiusClass}`}
                    style={{
                      backgroundColor:
                        el.buttonVariant === 'outline' || el.buttonVariant === 'ghost'
                          ? 'transparent'
                          : customCss.backgroundColor || palette.primary,
                      color:
                        el.buttonVariant === 'outline' || el.buttonVariant === 'ghost'
                          ? customCss.color || palette.text
                          : '#FFFFFF',
                      border:
                        el.buttonVariant === 'outline'
                          ? `1px solid ${palette.text}35`
                          : '1px solid transparent',
                      ...customCss,
                    }}
                  >
                    <span>{el.content || 'Explore'}</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            ) : null}

            {el.type === 'image' ? (
              <div
                className={`overflow-hidden border ${radiusClass}`}
                style={{ borderColor: `${palette.text}14`, ...customCss }}
              >
                <EditableImage
                  src={el.imageUrl || ''}
                  alt={el.content || 'Store visual'}
                  className="w-full aspect-[16/10] object-cover"
                  wrapperClassName="relative w-full aspect-[16/10]"
                  editable={editable}
                  onRequestChange={
                    onRequestImageEdit
                      ? () =>
                          onRequestImageEdit(
                            el.content || 'Element Image',
                            el.imageUrl || '',
                            (url) => onUpdateElement?.(el.id, { imageUrl: url })
                          )
                      : undefined
                  }
                />
              </div>
            ) : null}

            {el.type === 'feature_card' ? (
              <div
                className={`border p-5 space-y-2 ${radiusClass}`}
                style={{
                  backgroundColor: palette.surface,
                  borderColor: `${palette.text}14`,
                  ...customCss,
                }}
              >
                {el.badgeText ? (
                  <InlineEditableText
                    as="div"
                    value={el.badgeText}
                    editable={editable}
                    onFocusSelect={() => onSelectElement?.(el.id)}
                    onCommit={(next) => onUpdateElement?.(el.id, { badgeText: next })}
                    className="text-[11px] font-semibold uppercase tracking-[0.14em]"
                    style={{ color: palette.accent }}
                  />
                ) : null}
                <InlineEditableText
                  as="h4"
                  value={el.content || 'Feature Title'}
                  editable={editable}
                  onFocusSelect={() => onSelectElement?.(el.id)}
                  onCommit={(next) => onUpdateElement?.(el.id, { content: next })}
                  className="text-base font-semibold"
                  style={{ fontFamily: displayFont }}
                />
                <InlineEditableText
                  as="p"
                  multiline
                  value={el.subContent || ''}
                  editable={editable}
                  onFocusSelect={() => onSelectElement?.(el.id)}
                  onCommit={(next) => onUpdateElement?.(el.id, { subContent: next })}
                  className="text-sm leading-relaxed opacity-75"
                />
              </div>
            ) : null}

            {el.type === 'pricing_tier' ? (
              <div
                className={`border p-6 flex flex-col justify-between gap-4 ${radiusClass}`}
                style={{
                  backgroundColor: palette.surface,
                  borderColor: `${palette.text}18`,
                  ...customCss,
                }}
              >
                <div className="space-y-2">
                  <InlineEditableText
                    as="div"
                    value={el.badgeText || '$49'}
                    editable={editable}
                    onFocusSelect={() => onSelectElement?.(el.id)}
                    onCommit={(next) => onUpdateElement?.(el.id, { badgeText: next })}
                    className="text-2xl font-semibold tabular-nums"
                    style={{ fontFamily: displayFont, color: headingTone }}
                  />
                  <InlineEditableText
                    as="h4"
                    value={el.content || 'Package Name'}
                    editable={editable}
                    onFocusSelect={() => onSelectElement?.(el.id)}
                    onCommit={(next) => onUpdateElement?.(el.id, { content: next })}
                    className="text-base font-semibold"
                  />
                  <InlineEditableText
                    as="p"
                    multiline
                    value={el.subContent || ''}
                    editable={editable}
                    onFocusSelect={() => onSelectElement?.(el.id)}
                    onCommit={(next) => onUpdateElement?.(el.id, { subContent: next })}
                    className="text-sm opacity-75 leading-relaxed"
                  />
                </div>
                {!editable ? (
                  <button
                    type="button"
                    onClick={() => onNavigateHref?.(el.href || '#contact')}
                    className={`w-full py-2.5 text-xs font-semibold text-white cursor-pointer ${radiusClass}`}
                    style={{ backgroundColor: palette.primary }}
                  >
                    Reserve / Inquire
                  </button>
                ) : null}
              </div>
            ) : null}

            {el.type === 'video_embed' ? (
              <div
                className={`border overflow-hidden aspect-video bg-black/5 flex items-center justify-center ${radiusClass}`}
                style={{ borderColor: `${palette.text}14`, ...customCss }}
              >
                {(() => {
                  const embed = toVideoEmbedUrl(el.href || '');
                  if (embed) {
                    return (
                      <iframe
                        src={embed}
                        title={el.content || 'Video'}
                        loading="lazy"
                        referrerPolicy="strict-origin-when-cross-origin"
                        className="w-full h-full"
                        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                        allowFullScreen
                      />
                    );
                  }
                  return (
                    <div className="flex flex-col items-center gap-2 p-6 text-center opacity-70">
                      <Play className="w-8 h-8" />
                      <span className="text-xs font-medium">
                        {el.content || 'Set a YouTube or Vimeo link in Inspector'}
                      </span>
                    </div>
                  );
                })()}
              </div>
            ) : null}

            {el.type === 'divider' ? (
              <div style={customCss}>
                <hr className="border-t" style={{ borderColor: el.style?.borderColor || `${palette.text}18` }} />
              </div>
            ) : null}

            {el.type === 'spacer' ? (
              <div
                style={{ height: `${el.spacerHeightPx ?? 32}px` }}
                className={
                  editable
                    ? 'border border-dashed border-[#2563EB]/30 flex items-center justify-center text-[10px] font-mono text-[#2563EB]/70'
                    : ''
                }
              >
                {editable ? `Spacer · ${el.spacerHeightPx ?? 32}px` : null}
              </div>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}
