'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowLeftRight, CalendarClock, Check, ShoppingBag } from 'lucide-react';
import { Badge, Card, StarRating } from '@/components/ui';
import { isProductUnavailable } from '@/features/commerce/catalog-availability';
import { useCart } from '@/lib/cart-context';
import { thumbnailUrl } from '@/lib/img-variants';
import { pickFirstAvailableServiceSlot } from '@/lib/marketplace-helpers';
import { cx, formatCents, fulfillmentLabel, gradientFor } from '@/lib/utils';
import type { ProductDTO } from '@easyshop/shared';

const COMPARE_KEY = 'esai_compare_v1';

function readCompareIds(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const parsed = JSON.parse(window.localStorage.getItem(COMPARE_KEY) ?? '[]') as string[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function ProductCard({ product, className }: { product: ProductDTO; className?: string }) {
  const { addItem } = useCart();
  const [busy, setBusy] = useState(false);
  const [added, setAdded] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);
  const [inCompare, setInCompare] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    const sync = () => setInCompare(readCompareIds().includes(product.id));
    sync();
    window.addEventListener('esai:compare-changed', sync);
    return () => window.removeEventListener('esai:compare-changed', sync);
  }, [product.id]);

  const image = product.images[0];
  const currency = product.storeCurrency || 'USD';
  const onSale =
    product.compareAtPriceCents !== null && product.compareAtPriceCents > product.priceCents;
  const unavailable = isProductUnavailable(product);
  const availableServiceSlot =
    product.fulfillmentType === 'service'
      ? pickFirstAvailableServiceSlot(product.serviceSlots)
      : null;
  const needsSlotOnPdp = product.fulfillmentType === 'service' && !availableServiceSlot;

  async function handleAdd(e: React.MouseEvent) {
    e.preventDefault();
    if (busy || unavailable || needsSlotOnPdp) return;
    setBusy(true);
    setAddError(null);
    try {
      await addItem({
        productId: product.id,
        quantity: 1,
        serviceSlot: availableServiceSlot,
      });
      setAdded(true);
      setTimeout(() => setAdded(false), 1800);
    } catch (err) {
      setAddError(err instanceof Error ? err.message : 'Unable to add item.');
    } finally {
      setBusy(false);
    }
  }

  function toggleCompare(e: React.MouseEvent) {
    e.preventDefault();
    const ids = readCompareIds();
    const next = ids.includes(product.id)
      ? ids.filter((id) => id !== product.id)
      : [...ids, product.id].slice(-4);
    window.localStorage.setItem(COMPARE_KEY, JSON.stringify(next));
    window.dispatchEvent(new Event('esai:compare-changed'));
  }

  return (
    <Card className={cx('card-lift group overflow-hidden', className)}>
      <Link href={`/product/${product.slug}`} className="block">
        <div className="relative aspect-[4/3] overflow-hidden bg-zinc-100">
          {image && !imgFailed ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={thumbnailUrl(image, 640)}
              alt={product.title}
              referrerPolicy="no-referrer"
              onError={() => setImgFailed(true)}
              className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
              loading="lazy"
              decoding="async"
            />
          ) : (
            <div
              className={cx(
                'flex h-full w-full items-center justify-center bg-gradient-to-br text-white',
                gradientFor(product.id),
              )}
            >
              <span className="px-4 text-center text-lg font-semibold">{product.title}</span>
            </div>
          )}
          <div className="absolute top-2 left-2 flex gap-1.5">
            {product.fulfillmentType !== 'physical' && (
              <Badge tone="slate" className="bg-white/95">
                {fulfillmentLabel(product.fulfillmentType)}
              </Badge>
            )}
            {onSale && (
              <Badge tone="red" className="bg-white/95">
                Sale
              </Badge>
            )}
          </div>
          <button
            type="button"
            onClick={toggleCompare}
            aria-label={inCompare ? `Remove ${product.title} from compare` : `Add ${product.title} to compare`}
            title={inCompare ? 'In compare list' : 'Compare product'}
            className={cx(
              'absolute top-2 right-2 flex h-8 w-8 items-center justify-center rounded-lg border shadow-sm transition',
              inCompare
                ? 'border-ink bg-ink text-white'
                : 'border-zinc-200 bg-white/95 text-zinc-600 hover:bg-white hover:text-zinc-900',
            )}
          >
            <ArrowLeftRight className="h-3.5 w-3.5" aria-hidden />
          </button>
        </div>
      </Link>
      <div className="p-4">
        <Link
          href={`/product/${product.slug}`}
          className="line-clamp-2 text-sm font-semibold text-zinc-900 hover:text-accent"
        >
          {product.title}
        </Link>
        {product.storeName && (
          <p className="mt-0.5 truncate text-xs text-zinc-500">{product.storeName}</p>
        )}
        <div className="mt-1.5 flex items-center gap-1.5">
          <StarRating rating={product.ratingAvg} />
          <span className="text-xs text-zinc-500 tabular-nums">({product.ratingCount})</span>
        </div>
        <div className="mt-2 flex items-baseline gap-2">
          <span className="text-lg font-bold text-zinc-900 tabular-nums">
            {formatCents(product.priceCents, currency)}
          </span>
          {onSale && (
            <span className="text-sm text-zinc-500 line-through tabular-nums">
              {formatCents(product.compareAtPriceCents ?? 0, currency)}
            </span>
          )}
        </div>
        {product.wholesaleTiers.length > 0 && (
          <p className="mt-1 text-xs text-emerald-700 tabular-nums">
            Bulk from{' '}
            {formatCents(Math.min(...product.wholesaleTiers.map((t) => t.unitPriceCents)), currency)}
          </p>
        )}
        {addError && (
          <p className="mt-2 text-xs font-medium text-red-600" role="alert">
            {addError}
          </p>
        )}
        {unavailable ? (
          <p className="mt-3 rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-center text-xs font-medium text-zinc-500">
            Out of stock
          </p>
        ) : needsSlotOnPdp ? (
          <Link
            href={`/product/${product.slug}`}
            className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm font-medium text-zinc-800 transition-colors hover:border-ink hover:text-ink"
          >
            <CalendarClock className="h-4 w-4" aria-hidden />
            Choose time
          </Link>
        ) : (
          <button
            type="button"
            disabled={busy}
            onClick={(e) => void handleAdd(e)}
            className={cx(
              'mt-3 flex w-full items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium text-white transition-all active:scale-[0.97] disabled:opacity-60',
              added
                ? 'bg-emerald-600 hover:bg-emerald-700'
                : 'bg-ink hover:bg-ink-strong active:bg-ink',
            )}
          >
            {added ? <Check className="h-4 w-4" aria-hidden /> : <ShoppingBag className="h-4 w-4" aria-hidden />}
            <span className="sr-only">{product.title} — </span>
            {busy ? 'Adding…' : added ? 'Added' : product.fulfillmentType === 'service' ? 'Book first slot' : 'Add to cart'}
          </button>
        )}
      </div>
    </Card>
  );
}
