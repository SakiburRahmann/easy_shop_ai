'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  ArrowUpRight,
  Check,
  Compass,
  ImagePlus,
  Package,
  RotateCcw,
  Send,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui';
import { apiGet, apiPost } from '@/lib/api-client';
import { useCart } from '@/lib/cart-context';
import { writeCompareIds } from '@/lib/compare-storage';
import { thumbnailUrl } from '@/lib/img-variants';
import {
  buildPlatformAiHistory,
  clearPlatformAiTurns,
  readPlatformAiTurns,
  writePlatformAiTurns,
  type PlatformAiTurn,
} from '@/lib/platform-ai-storage';
import { cx, formatCents } from '@/lib/utils';
import type { PlatformAIAction, PlatformAIResponse } from '@/types/ai-actions';
import type { ProductDTO } from '@easyshop/shared';

type ChatTurn = PlatformAiTurn;

const SUGGESTIONS = [
  'How can you help me shop?',
  'Show top-rated wireless headphones',
  'Find artisanal home decor stores',
  'Desk accessories under $100',
];

export function PlatformAiWidget() {
  const router = useRouter();
  const prefersReducedMotion = useReducedMotion();
  const { addItem } = useCart();
  const [open, setOpen] = useState(false);
  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const [input, setInput] = useState('');
  const [imageData, setImageData] = useState<{ base64: string; mimeType: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const hydratedRef = useRef(false);

  useEffect(() => {
    const restored = readPlatformAiTurns();
    if (restored.length > 0) setTurns(restored);
    hydratedRef.current = true;
  }, []);

  useEffect(() => {
    if (!hydratedRef.current) return;
    writePlatformAiTurns(turns);
  }, [turns]);

  useEffect(() => {
    const handler = () => setOpen(true);
    window.addEventListener('esai:open-platform-ai', handler);
    return () => window.removeEventListener('esai:open-platform-ai', handler);
  }, []);

  // Dialog semantics (WCAG 2.1.2): Escape closes, focus moves into the dialog
  // on open and returns to the launcher on close.
  const wasOpenRef = useRef(false);
  useEffect(() => {
    if (!open) {
      if (wasOpenRef.current) triggerRef.current?.focus();
      wasOpenRef.current = false;
      return;
    }
    wasOpenRef.current = true;
    closeBtnRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  useEffect(() => {
    scrollRef.current?.scrollTo({
      top: scrollRef.current.scrollHeight,
      behavior: prefersReducedMotion ? 'auto' : 'smooth',
    });
  }, [turns, busy, prefersReducedMotion]);

  const executeActions = useCallback(
    (response: PlatformAIResponse) => {
      for (const action of response.actions) {
        switch (action.type) {
          case 'navigate_to_product':
            router.push(`/product/${action.slug}`);
            return;
          case 'navigate_to_search': {
            const sp = new URLSearchParams();
            if (action.query) sp.set('q', action.query);
            if (action.categoryId) sp.set('categoryId', action.categoryId);
            if (action.subcategoryId) sp.set('subcategoryId', action.subcategoryId);
            if (action.minPriceCents !== undefined) sp.set('minPriceCents', String(action.minPriceCents));
            if (action.maxPriceCents !== undefined) sp.set('maxPriceCents', String(action.maxPriceCents));
            if (action.sort) sp.set('sort', action.sort);
            router.push(`/search?${sp.toString()}`);
            return;
          }
          case 'navigate_to_stores': {
            const sp = new URLSearchParams();
            if (action.query) sp.set('q', action.query);
            if (action.categoryId) sp.set('categoryId', action.categoryId);
            if (action.subcategoryId) sp.set('subcategoryId', action.subcategoryId);
            if (action.sort) sp.set('sort', action.sort);
            router.push(`/stores?${sp.toString()}`);
            return;
          }
          case 'navigate_to_store':
            router.push(`/store/${action.storeSlug}`);
            return;
          case 'open_cart':
            router.push('/cart');
            return;
          case 'open_compare':
            // Shared compare-storage contract (cap + change event).
            writeCompareIds(action.productIds);
            router.push('/compare');
            return;
          case 'add_to_cart':
            return;
          case 'show_message':
            return;
        }
      }
    },
    [router],
  );

  async function resolveMatchedProducts(ids: string[]): Promise<ProductDTO[]> {
    const clean = ids.slice(0, 4);
    if (clean.length === 0) return [];
    try {
      if (clean.length >= 2) {
        const { data } = await apiGet<{ products: ProductDTO[] }>('/products/compare', {
          ids: clean.join(','),
        });
        return data.products ?? [];
      }
      const { data } = await apiGet<{ product: ProductDTO }>(`/products/${clean[0]}`);
      return data.product ? [data.product] : [];
    } catch {
      return [];
    }
  }

  async function confirmAddToCart(
    turnIndex: number,
    action: Extract<PlatformAIAction, { type: 'add_to_cart' }>,
  ) {
    try {
      await addItem({
        productId: action.productId,
        variantId: action.variantId ?? null,
        quantity: action.quantity ?? 1,
      });
      setTurns((prev) =>
        prev.map((t, idx) => (idx === turnIndex ? { ...t, addedConfirmed: true } : t)),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add product to cart.');
    }
  }

  async function send(text: string) {
    if (busy) return;
    if (!text.trim() && !imageData) return;

    const draftText = text;
    const attached = imageData;
    const userTurn: ChatTurn = {
      role: 'user',
      content: draftText || 'Find products matching this image',
      imageUrl: attached ? `data:${attached.mimeType};base64,${attached.base64}` : undefined,
    };
    const history = buildPlatformAiHistory(turns);

    setTurns((t) => [...t, userTurn]);
    setInput('');
    setImageData(null);
    setBusy(true);
    setError(null);

    try {
      const { data } = await apiPost<PlatformAIResponse>('/ai/platform', {
        message: draftText.trim() || 'Find products matching this photo',
        imageBase64: attached?.base64,
        imageMimeType: attached?.mimeType,
        history,
      });
      const addAction = data.actions.find(
        (a): a is Extract<PlatformAIAction, { type: 'add_to_cart' }> => a.type === 'add_to_cart',
      );
      const matchedProducts = await resolveMatchedProducts(data.matchedProductIds ?? []);

      setTurns((t) => [
        ...t,
        {
          role: 'assistant',
          content: data.reply,
          actedOn: data.actions[0]?.type,
          pendingAdd: addAction,
          matchedProducts,
        },
      ]);
      executeActions(data);
    } catch (err) {
      if (draftText.trim()) setInput((current) => (current ? current : draftText));
      if (attached) setImageData((current) => current ?? attached);
      setError(err instanceof Error ? err.message : 'The assistant is unavailable right now.');
    } finally {
      setBusy(false);
    }
  }

  function pickImage(file: File) {
    if (!file.type.startsWith('image/')) return;
    if (file.size > 4 * 1024 * 1024) {
      setError('Image must be under 4 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result ?? '');
      const [header, base64] = result.split(',');
      const mimeType = header?.match(/data:(.*?);/)?.[1] ?? 'image/jpeg';
      if (base64) setImageData({ base64, mimeType });
    };
    reader.readAsDataURL(file);
  }

  return (
    <AnimatePresence>
      {!open ? (
        <motion.button
          key="launcher"
          type="button"
          ref={triggerRef}
          onClick={() => setOpen(true)}
          initial={prefersReducedMotion ? false : { opacity: 0, scale: 0.94, y: 8 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={prefersReducedMotion ? undefined : { opacity: 0, scale: 0.94, y: 8 }}
          transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
          className="ai-fab-anchor btn-motion fixed right-4 bottom-4 z-50 flex h-10 items-center gap-2 rounded-full bg-ink px-4 text-xs font-semibold text-white shadow-lg ring-1 ring-white/10 hover:bg-ink-strong sm:right-5 sm:bottom-5 sm:h-11 sm:text-sm"
          aria-label="Open Platform AI shopping assistant"
          aria-haspopup="dialog"
          aria-expanded={false}
        >
          <Compass className="h-4 w-4 text-teal-300" aria-hidden />
          <span className="whitespace-nowrap">Shop Guide</span>
        </motion.button>
      ) : (
        <motion.div
          key="drawer"
          initial={prefersReducedMotion ? false : { opacity: 0, y: 18, scale: 0.97 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={prefersReducedMotion ? undefined : { opacity: 0, y: 14, scale: 0.97 }}
          transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
          className="ai-fab-anchor fixed right-4 bottom-4 z-50 flex h-[min(560px,calc(100vh-2rem))] w-[min(420px,calc(100vw-2rem))] flex-col overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-2xl outline-none sm:right-5 sm:bottom-5"
          role="dialog"
          aria-modal="true"
          aria-label="Platform AI assistant"
        >
          <div className="flex items-center justify-between border-b border-zinc-800 bg-ink px-4 py-3 text-white">
            <div className="flex items-center gap-2.5">
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-white/10 text-teal-300">
                <Compass className="h-4 w-4" aria-hidden />
              </span>
              <div>
                <h2 className="text-sm font-semibold leading-none">Shop Guide</h2>
                <p className="mt-1 text-[11px] leading-none text-zinc-300">
                  Catalog search · Photo match
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1">
              {turns.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    clearPlatformAiTurns();
                    setTurns([]);
                    setError(null);
                  }}
                  aria-label="Start new conversation"
                  title="New conversation"
                  className="rounded-md p-1.5 text-zinc-300 transition-colors hover:bg-white/15 hover:text-white"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden />
                </button>
              )}
              <button
                ref={closeBtnRef}
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close assistant"
                className="rounded-md p-1.5 text-zinc-300 transition-colors hover:bg-white/15 hover:text-white"
              >
                <X className="h-4 w-4" aria-hidden />
              </button>
            </div>
          </div>

          <div ref={scrollRef} className="flex-1 space-y-3 overflow-y-auto bg-zinc-50 px-3.5 py-3.5">
            {turns.length === 0 && (
              <div className="space-y-3 py-1">
                <div className="rounded-xl border border-zinc-200 bg-white p-3.5">
                  <p className="text-sm font-medium leading-relaxed text-zinc-800">
                    Ask me to track down a product, match a photo from your device, compare specs,
                    or open any independent store.
                  </p>
                </div>
                <div>
                  <p className="mb-2 text-xs font-medium text-zinc-500">Suggested prompts</p>
                  <div className="grid grid-cols-1 gap-1.5">
                    {SUGGESTIONS.map((s) => (
                      <button
                        key={s}
                        type="button"
                        onClick={() => void send(s)}
                        className="group/sug btn-motion flex items-center justify-between gap-2 rounded-lg border border-zinc-200 bg-white px-3 py-2 text-left text-xs font-medium text-zinc-700 hover:border-accent-border hover:bg-accent-soft hover:text-accent-strong"
                      >
                        <span className="truncate">{s}</span>
                        <ArrowUpRight
                          className="h-3.5 w-3.5 shrink-0 text-zinc-400 transition-transform duration-150 group-hover/sug:translate-x-0.5 group-hover/sug:-translate-y-0.5 group-hover/sug:text-accent"
                          aria-hidden
                        />
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {turns.map((turn, i) => (
              <motion.div
                key={i}
                initial={prefersReducedMotion ? false : { opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                className={cx('flex flex-col', turn.role === 'user' ? 'items-end' : 'items-start')}
              >
                <div
                  className={cx(
                    'max-w-[88%] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed',
                    turn.role === 'user'
                      ? 'bg-ink text-white'
                      : 'border border-zinc-200 bg-white text-zinc-800 shadow-xs',
                  )}
                >
                  {turn.imageUrl && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={turn.imageUrl}
                      alt="Attached search reference"
                      referrerPolicy="no-referrer"
                      className="mb-2 max-h-28 rounded-lg object-cover"
                    />
                  )}
                  <p className="whitespace-pre-wrap">{turn.content}</p>
                  {turn.actedOn && actedLabel(turn.actedOn) && (
                    <p className="mt-1.5 inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
                      <Check className="h-3.5 w-3.5" aria-hidden /> {actedLabel(turn.actedOn)}
                    </p>
                  )}
                  {turn.pendingAdd && (
                    <div className="mt-2">
                      <button
                        type="button"
                        disabled={turn.addedConfirmed}
                        onClick={() => void confirmAddToCart(i, turn.pendingAdd!)}
                        className={cx(
                          'btn-motion press inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold text-white',
                          turn.addedConfirmed ? 'bg-emerald-600' : 'bg-ink hover:bg-ink-strong',
                        )}
                      >
                        <Check className="h-3.5 w-3.5" aria-hidden />
                        {turn.addedConfirmed ? 'Added to cart' : 'Confirm add to cart'}
                      </button>
                    </div>
                  )}
                </div>

                {turn.matchedProducts && turn.matchedProducts.length > 0 && (
                  <div className="mt-1.5 grid w-[88%] grid-cols-1 gap-1.5">
                    {turn.matchedProducts.slice(0, 3).map((p) => (
                      <Link
                        key={p.id}
                        href={`/product/${p.slug}`}
                        className="group/prod flex items-center gap-2.5 rounded-xl border border-zinc-200 bg-white p-2 text-xs shadow-xs transition-colors hover:border-accent-border hover:bg-zinc-50"
                      >
                        {p.images[0] ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={thumbnailUrl(p.images[0], 120)}
                            alt={p.title}
                            referrerPolicy="no-referrer"
                            className="h-10 w-10 shrink-0 rounded-md border border-zinc-200 object-cover"
                          />
                        ) : (
                          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md border border-zinc-200 bg-zinc-100 text-zinc-400">
                            <Package className="h-4 w-4" aria-hidden />
                          </span>
                        )}
                        <div className="min-w-0 flex-1">
                          <p className="truncate font-semibold text-zinc-900 group-hover/prod:text-accent">
                            {p.title}
                          </p>
                          <p className="text-zinc-500 tabular-nums">
                            {formatCents(
                              p.priceCents,
                              (p as { storeCurrency?: string | null }).storeCurrency ?? undefined,
                            )}
                          </p>
                        </div>
                        <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-zinc-400 group-hover/prod:text-accent" aria-hidden />
                      </Link>
                    ))}
                  </div>
                )}
              </motion.div>
            ))}

            {busy && (
              <div className="flex justify-start">
                <div className="flex items-center gap-1.5 rounded-2xl border border-zinc-200 bg-white px-3.5 py-2.5 text-sm text-zinc-500 shadow-xs">
                  <span className="typing-dot inline-block h-1.5 w-1.5 rounded-full bg-zinc-400" aria-hidden />
                  <span className="typing-dot inline-block h-1.5 w-1.5 rounded-full bg-zinc-400" aria-hidden />
                  <span className="typing-dot inline-block h-1.5 w-1.5 rounded-full bg-zinc-400" aria-hidden />
                  <span className="sr-only">Assistant is thinking</span>
                </div>
              </div>
            )}
            {error && <p className="px-1 text-xs font-medium text-red-600">{error}</p>}
          </div>

          {imageData && (
            <div className="flex items-center gap-2 border-t border-zinc-200 bg-zinc-50 px-3 py-2">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={`data:${imageData.mimeType};base64,${imageData.base64}`}
                alt="Attached preview"
                className="h-10 w-10 rounded-md border border-zinc-200 object-cover"
              />
              <span className="text-xs text-zinc-600">Photo attached — describe what to find</span>
              <button
                type="button"
                onClick={() => setImageData(null)}
                className="ml-auto text-xs font-medium text-red-600 hover:underline"
              >
                Remove
              </button>
            </div>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void send(input);
            }}
            className="flex items-center gap-2 border-t border-zinc-200 bg-white p-3"
          >
            <input
              ref={fileRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              hidden
              onChange={(e) => e.target.files?.[0] && pickImage(e.target.files[0])}
            />
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="btn-motion flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-zinc-300 text-zinc-600 hover:border-ink hover:text-ink"
              title="Search with a photo"
              aria-label="Attach a photo"
            >
              <ImagePlus className="h-4 w-4" aria-hidden />
            </button>
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask about products, stores, or prices…"
              className="h-9 flex-1 rounded-lg border border-zinc-300 px-3 text-sm text-zinc-900 outline-none transition-colors placeholder:text-zinc-500 focus:border-accent"
              aria-label="Message the AI assistant"
            />
            <Button
              size="sm"
              type="submit"
              disabled={busy || (!input.trim() && !imageData)}
              aria-label="Send message"
            >
              <Send className="h-3.5 w-3.5" aria-hidden />
            </Button>
          </form>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function actedLabel(actionType: string): string {
  switch (actionType) {
    case 'navigate_to_product':
      return 'Taking you to the product…';
    case 'navigate_to_search':
      return 'Opening filtered results…';
    case 'navigate_to_stores':
      return 'Opening the Stores Directory…';
    case 'navigate_to_store':
      return 'Taking you to the store…';
    case 'open_cart':
      return 'Opening your cart…';
    case 'open_compare':
      return 'Opening side-by-side comparison…';
    case 'add_to_cart':
      return 'Confirm below to add to your cart.';
    default:
      return '';
  }
}
