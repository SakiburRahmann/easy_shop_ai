'use client';

import React, { useEffect, useState } from 'react';
import { ArrowRight, CalendarClock, Check, Download, Package, ShoppingBag, X } from 'lucide-react';
import type { PageBuilderAST, ProductDTO, StoreDTO } from '@easyshop/shared';
import { formatMoneyCents } from '@/lib/studio-api';
import {
  computeDiscountPercent,
  resolveReadableForeground,
  sanitizeStorefrontImageUrl,
} from '@/lib/storefront-helpers';

export interface StorefrontQuickViewModalProps {
  product: ProductDTO;
  store: StoreDTO;
  palette: PageBuilderAST['theme']['palette'];
  displayFont: string;
  radiusClass: string;
  added?: boolean;
  onQuickAdd?: (product: ProductDTO) => Promise<void> | void;
  onClose: () => void;
}

export function StorefrontQuickViewModal({
  product,
  store,
  palette,
  displayFont,
  radiusClass,
  added = false,
  onQuickAdd,
  onClose,
}: StorefrontQuickViewModalProps) {
  const safeImages = (product.images ?? [])
    .map((img) => sanitizeStorefrontImageUrl(img))
    .filter((img): img is string => Boolean(img));
  const [activeImageIdx, setActiveImageIdx] = useState(0);
  const [adding, setAdding] = useState(false);

  useEffect(() => {
    setActiveImageIdx(0);
  }, [product.id]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const activeImage = safeImages[activeImageIdx] ?? safeImages[0] ?? null;
  const discountPct = computeDiscountPercent(product.priceCents, product.compareAtPriceCents);
  const outOfStock = product.trackInventory && product.stockQty <= 0;
  const primaryFg = resolveReadableForeground(palette.primary);
  const accentFg = resolveReadableForeground(palette.accent);

  const handleAdd = async () => {
    if (!onQuickAdd || outOfStock || adding) return;
    setAdding(true);
    try {
      await onQuickAdd(product);
    } finally {
      setAdding(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="storefront-quickview-title"
      onClick={onClose}
    >
      <div
        className={`relative w-full max-w-3xl overflow-hidden border shadow-2xl ${radiusClass}`}
        style={{
          backgroundColor: palette.surface,
          color: palette.text,
          borderColor: `${palette.text}18`,
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close product quick view"
          className={`absolute right-3 top-3 z-10 inline-flex h-9 w-9 items-center justify-center border transition-colors hover:bg-black/5 ${radiusClass} cursor-pointer`}
          style={{
            backgroundColor: palette.surface,
            borderColor: `${palette.text}18`,
          }}
        >
          <X className="h-4 w-4" />
        </button>

        <div className="grid md:grid-cols-12">
          <div className="md:col-span-6 p-4 sm:p-5 space-y-3" style={{ backgroundColor: palette.background }}>
            <div className={`relative aspect-[4/5] w-full overflow-hidden border ${radiusClass}`} style={{ borderColor: `${palette.text}12` }}>
              {activeImage ? (
                <img
                  src={activeImage}
                  alt={product.title}
                  loading="eager"
                  decoding="async"
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="flex h-full w-full items-center justify-center opacity-35">
                  <Package className="h-10 w-10" />
                </div>
              )}
              {discountPct ? (
                <span
                  className="absolute left-3 top-3 rounded-md px-2 py-0.5 text-[11px] font-semibold"
                  style={{ backgroundColor: palette.accent, color: accentFg }}
                >
                  Save {discountPct}%
                </span>
              ) : null}
            </div>
            {safeImages.length > 1 ? (
              <div className="flex gap-2 overflow-x-auto pb-1">
                {safeImages.slice(0, 5).map((imgUrl, idx) => (
                  <button
                    key={imgUrl + idx}
                    type="button"
                    onClick={() => setActiveImageIdx(idx)}
                    aria-label={`Preview image ${idx + 1}`}
                    className={`h-14 w-14 shrink-0 overflow-hidden border transition-all ${radiusClass} cursor-pointer ${
                      idx === activeImageIdx ? 'ring-2 ring-offset-1' : 'opacity-65 hover:opacity-100'
                    }`}
                    style={{
                      borderColor: idx === activeImageIdx ? palette.accent : `${palette.text}20`,
                    }}
                  >
                    <img src={imgUrl} alt="" className="h-full w-full object-cover" />
                  </button>
                ))}
              </div>
            ) : null}
          </div>

          <div className="md:col-span-6 flex flex-col justify-between p-5 sm:p-6 space-y-5">
            <div className="space-y-3 pr-6">
              <div className="flex flex-wrap items-center gap-2 text-[11px] font-medium">
                {product.fulfillmentType === 'digital' ? (
                  <span
                    className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-semibold"
                    style={{ backgroundColor: `${palette.primary}15`, color: palette.primary }}
                  >
                    <Download className="h-3 w-3" /> Instant Digital Download
                  </span>
                ) : product.fulfillmentType === 'service' ? (
                  <span
                    className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-semibold"
                    style={{ backgroundColor: `${palette.primary}15`, color: palette.primary }}
                  >
                    <CalendarClock className="h-3 w-3" /> Bookable Service
                  </span>
                ) : (
                  <span className="opacity-65">
                    {outOfStock
                      ? 'Currently out of stock'
                      : product.trackInventory
                        ? `${product.stockQty} in stock`
                        : 'In stock'}
                  </span>
                )}
              </div>

              <h2
                id="storefront-quickview-title"
                className="text-xl sm:text-2xl font-semibold tracking-tight"
                style={{ fontFamily: displayFont }}
              >
                {product.title}
              </h2>

              <div className="flex items-baseline gap-2.5">
                <span className="text-xl font-bold tabular-nums">
                  {formatMoneyCents(product.priceCents, store.currency)}
                </span>
                {product.compareAtPriceCents && product.compareAtPriceCents > product.priceCents ? (
                  <span className="text-sm line-through opacity-50 tabular-nums">
                    {formatMoneyCents(product.compareAtPriceCents, store.currency)}
                  </span>
                ) : null}
              </div>

              {product.subtitle ? (
                <p className="text-sm leading-relaxed opacity-80">{product.subtitle}</p>
              ) : null}
              {product.description ? (
                <p className="text-xs leading-relaxed opacity-70 line-clamp-4">
                  {product.description}
                </p>
              ) : null}

              {Array.isArray(product.variants) && product.variants.length > 0 ? (
                <div className="pt-1 space-y-1.5">
                  <p className="text-[11px] font-semibold uppercase tracking-wider opacity-60">
                    Available Options ({product.variants.length})
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {product.variants.slice(0, 6).map((v) => (
                      <span
                        key={v.id}
                        className="rounded-md border px-2 py-1 text-[11px] font-medium tabular-nums"
                        style={{ borderColor: `${palette.text}20` }}
                      >
                        {v.title} · {formatMoneyCents(v.priceCents, store.currency)}
                      </span>
                    ))}
                  </div>
                </div>
              ) : null}

              {Array.isArray(product.wholesaleTiers) && product.wholesaleTiers.length > 0 ? (
                <div
                  className={`border p-2.5 text-xs ${radiusClass}`}
                  style={{ borderColor: `${palette.accent}35`, backgroundColor: `${palette.accent}0D` }}
                >
                  <span className="font-semibold" style={{ color: palette.accent }}>
                    Wholesale tiers:
                  </span>{' '}
                  {product.wholesaleTiers
                    .slice(0, 3)
                    .map((t) => `${t.minQty}+ units @ ${formatMoneyCents(t.unitPriceCents, store.currency)}`)
                    .join(' · ')}
                </div>
              ) : null}
            </div>

            <div className="space-y-2.5 pt-3 border-t" style={{ borderColor: `${palette.text}14` }}>
              {onQuickAdd ? (
                <button
                  type="button"
                  disabled={outOfStock || adding}
                  onClick={handleAdd}
                  className={`inline-flex w-full items-center justify-center gap-2 px-5 py-3 text-sm font-semibold transition-opacity hover:opacity-90 disabled:opacity-45 ${radiusClass} cursor-pointer`}
                  style={{
                    backgroundColor: added ? '#15803D' : palette.primary,
                    color: added ? '#FFFFFF' : primaryFg,
                  }}
                >
                  {added ? <Check className="h-4 w-4" /> : <ShoppingBag className="h-4 w-4" />}
                  <span>
                    {outOfStock
                      ? 'Sold Out'
                      : added
                        ? 'Added to Cart'
                        : product.variants?.length || product.fulfillmentType === 'service'
                          ? 'Quick Add / Choose Options'
                          : 'Add to Cart'}
                  </span>
                </button>
              ) : null}
              <a
                href={`/product/${product.slug}`}
                className={`inline-flex w-full items-center justify-center gap-1.5 border px-4 py-2.5 text-xs font-semibold transition-colors hover:bg-black/5 ${radiusClass}`}
                style={{ borderColor: `${palette.text}20` }}
              >
                <span>View Full Product Details</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </a>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
