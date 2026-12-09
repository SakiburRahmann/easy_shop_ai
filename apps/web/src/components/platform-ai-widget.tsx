'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Check, ImagePlus, MessageSquare, Send, X } from 'lucide-react';
import { Button } from '@/components/ui';
import { apiGet, apiPost } from '@/lib/api-client';
import { useCart } from '@/lib/cart-context';
import { cx, formatCents } from '@/lib/utils';
import type { PlatformAIAction, PlatformAIResponse } from '@/types/ai-actions';
import type { ProductDTO } from '@easyshop/shared';

interface ChatTurn {
  role: 'user' | 'assistant';
  content: string;
  imageUrl?: string;
  actedOn?: PlatformAIAction['type'];
  pendingAdd?: Extract<PlatformAIAction, { type: 'add_to_cart' }>;
  addedConfirmed?: boolean;
  matchedProducts?: ProductDTO[];
}

const SUGGESTIONS = [
  'How can you help?',
  'Show me the highest selling wireless headphones',
  'Find artisanal home decor stores',
  'Show me minimalist desk accessories under $100',
];

export function PlatformAiWidget() {
  const router = useRouter();
  const { addItem } = useCart();
  const [open, setOpen] = useState(false);
  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const [input, setInput] = useState('');
  const [imageData, setImageData] = useState<{ base64: string; mimeType: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const handler = () => setOpen(true);
    window.addEventListener('esai:open-platform-ai', handler);
    return () => window.removeEventListener('esai:open-platform-ai', handler);
  }, []);

  // Dialog semantics (WCAG 2.1.2): Escape closes, focus moves into the dialog
  // on open and returns to the launcher on close. Focus is only moved when a
  // transition happens (never on initial mount — that would steal focus from
  // the page on load).
  const wasOpenRef = useRef(false);
  useEffect(() => {
    if (!open) {
      if (wasOpenRef.current) triggerRef.current?.focus();
      wasOpenRef.current = false;
      return;
    }
    wasOpenRef.current = true;
    dialogRef.current?.focus();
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
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
  }, [turns, busy]);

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
            window.localStorage.setItem('esai_compare_v1', JSON.stringify(action.productIds));
            window.dispatchEvent(new Event('esai:compare-changed'));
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

  async function confirmAddToCart(turnIndex: number, action: Extract<PlatformAIAction, { type: 'add_to_cart' }>) {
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
    const history = turns.map((t) => ({ role: t.role, content: t.content }));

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

  if (!open) {
    return (
      <button
        type="button"
        ref={triggerRef}
        onClick={() => setOpen(true)}
        className="ai-fab-anchor fixed right-4 bottom-4 z-50 flex h-11 items-center gap-2 rounded-xl bg-ink px-4 text-xs font-semibold text-white shadow-lg transition-colors hover:bg-ink-strong sm:right-5 sm:bottom-5 sm:h-12 sm:px-5 sm:text-sm"
        aria-label="Open Platform AI shopping assistant"
        aria-haspopup="dialog"
        aria-expanded={false}
      >
        <MessageSquare className="h-4 w-4" aria-hidden />
        <span>Shop Guide</span>
      </button>
    );
  }

  return (
    <div
      ref={dialogRef}
      tabIndex={-1}
      className="ai-fab-anchor fixed right-4 bottom-4 sm:right-5 sm:bottom-5 z-50 flex h-[min(540px,calc(100vh-2rem))] w-[min(410px,calc(100vw-2rem))] flex-col overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-2xl rise-in outline-none"
      role="dialog"
      aria-modal="true"
      aria-label="Platform AI assistant"
    >
      <div className="flex items-center justify-between bg-ink px-4 py-3 text-white">
        <div className="flex items-center gap-2">
          <span className="text-sm font-semibold">EasyShop Assistant</span>
          <span className="rounded bg-white/15 px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wider text-white/90">
            Text &amp; Photo
          </span>
        </div>
        <button
          type="button"
          onClick={() => setOpen(false)}
          aria-label="Close assistant"
          className="rounded p-1 hover:bg-white/20"
        >
          <X className="h-4 w-4" aria-hidden />
        </button>
      </div>

      <div ref={scrollRef} className="flex-1 space-y-3 overflow-y-auto bg-zinc-50 px-3 py-3">
        {turns.length === 0 && (
          <div className="space-y-2 px-1 py-2">
            <p className="text-sm font-medium text-zinc-700">
              Hi! Ask me to search products, match a photo, compare items, or take you straight to a store.
            </p>
            <p className="text-xs text-zinc-500">Try one of these:</p>
            <div className="flex flex-wrap gap-1.5">
              {SUGGESTIONS.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => void send(s)}
                  className="rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-1.5 text-left text-xs text-zinc-700 hover:bg-accent-soft hover:text-accent-strong"
                >
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}

        {turns.map((turn, i) => (
          <div key={i} className={cx('flex flex-col', turn.role === 'user' ? 'items-end' : 'items-start')}>
            <div
              className={cx(
                'bubble-in max-w-[88%] rounded-2xl px-3 py-2 text-sm',
                turn.role === 'user'
                  ? 'bg-ink text-white'
                  : 'border border-zinc-200 bg-white text-zinc-800 shadow-sm',
              )}
            >
              {turn.imageUrl && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={turn.imageUrl} alt="attached" referrerPolicy="no-referrer" className="mb-2 max-h-28 rounded-lg object-cover" />
              )}
              <p className="whitespace-pre-wrap">{turn.content}</p>
              {turn.actedOn && actedLabel(turn.actedOn) && (
                <p className="mt-1.5 inline-flex items-center gap-1 text-xs font-medium text-emerald-600">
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
                      'inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold text-white',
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
                    className="flex items-center gap-2.5 rounded-xl border border-zinc-200 bg-white p-2 text-xs shadow-sm transition hover:border-accent/40"
                  >
                    {p.images[0] ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={p.images[0]} alt={p.title} referrerPolicy="no-referrer" className="h-10 w-10 rounded-md object-cover" />
                    ) : (
                      <div className="h-10 w-10 rounded-md bg-zinc-100" />
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-semibold text-zinc-900">{p.title}</p>
                      <p className="text-zinc-500">{formatCents(p.priceCents, (p as { storeCurrency?: string | null }).storeCurrency ?? undefined)}</p>
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </div>
        ))}

        {busy && (
          <div className="flex justify-start">
            <div className="flex items-center gap-1.5 rounded-2xl border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-500 shadow-sm">
              <span className="typing-dot inline-block h-1.5 w-1.5 rounded-full bg-zinc-400" aria-hidden />
              <span className="typing-dot inline-block h-1.5 w-1.5 rounded-full bg-zinc-400" aria-hidden />
              <span className="typing-dot inline-block h-1.5 w-1.5 rounded-full bg-zinc-400" aria-hidden />
              <span className="sr-only">Assistant is thinking</span>
            </div>
          </div>
        )}
        {error && <p className="px-1 text-xs text-red-600">{error}</p>}
      </div>

      {imageData && (
        <div className="flex items-center gap-2 border-t border-zinc-200 px-3 py-2">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={`data:${imageData.mimeType};base64,${imageData.base64}`}
            alt="preview"
            className="h-10 w-10 rounded object-cover"
          />
          <span className="text-xs text-zinc-500">Image attached — describe what to find</span>
          <button
            type="button"
            onClick={() => setImageData(null)}
            className="ml-auto text-xs text-red-600 hover:underline"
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
        className="flex items-center gap-2 border-t border-zinc-200 p-3"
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
          className="flex h-9 w-9 items-center justify-center rounded-lg border border-zinc-300 text-zinc-500 hover:bg-zinc-50"
          title="Search with a photo"
          aria-label="Attach a photo"
        >
          <ImagePlus className="h-4 w-4" aria-hidden />
        </button>
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask me anything — or tell me what to find…"
          className="h-9 flex-1 rounded-lg border border-zinc-300 px-3 text-sm outline-none focus:border-accent"
          aria-label="Message the AI assistant"
        />
        <Button size="sm" type="submit" disabled={busy || (!input.trim() && !imageData)}>
          <Send className="h-3.5 w-3.5" aria-hidden />
        </Button>
      </form>
    </div>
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
