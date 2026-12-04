'use client';

/**
 * Platform AI assistant (PRD 3.3): floating chat widget with text + image
 * search. Executes the shared PlatformAI navigation actions directly —
 * navigate_to_product / navigate_to_search / navigate_to_stores /
 * navigate_to_store / open_cart / open_compare — passive links are not enough
 * per the PRD. Endpoint: POST /ai/platform (PlatformAIRequestSchema).
 */

import { useAuth } from '@/lib/auth-context';
import { Badge, Button } from '@/components/ui';
import { apiPost } from '@/lib/api-client';
import { cx } from '@/lib/utils';
import type { PlatformAIResponse } from '@/types/ai-actions';
import { useRouter } from 'next/navigation';
import React, { useCallback, useEffect, useRef, useState } from 'react';

interface ChatTurn {
  role: 'user' | 'assistant';
  content: string;
  imageUrl?: string;
  actedOn?: string;
}

const SUGGESTIONS = [
  'Find the highest selling red t-shirt',
  'Show headphones under $50',
  'Find electronics stores',
  'Find this exact design shoe',
];

export function PlatformAiWidget() {
  const router = useRouter();
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const [input, setInput] = useState('');
  const [imageData, setImageData] = useState<{ base64: string; mimeType: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handler = () => setOpen(true);
    window.addEventListener('esai:open-platform-ai', handler);
    return () => window.removeEventListener('esai:open-platform-ai', handler);
  }, []);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
  }, [turns, busy]);

  /** Execute the AI's structured UI actions — direct navigation (PRD 3.3). */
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
            if (action.requiresConfirmation) {
              window.dispatchEvent(
                new CustomEvent('esai:add-to-cart', { detail: { productId: action.productId } }),
              );
            }
            return;
          case 'show_message':
            return;
        }
      }
    },
    [router],
  );

  async function send(text: string) {
    if (!text.trim() && !imageData) return;
    if (!user) {
      setTurns((t) => [
        ...t,
        {
          role: 'assistant',
          content:
            'Please sign in to chat with the EasyShop AI assistant — it can search, compare, and navigate you anywhere in the marketplace.',
        },
      ]);
      return;
    }
    const userTurn: ChatTurn = { role: 'user', content: text, imageUrl: imageData ? `data:${imageData.mimeType};base64,${imageData.base64}` : undefined };
    const history = turns.map((t) => ({ role: t.role, content: t.content }));
    setTurns((t) => [...t, userTurn]);
    setInput('');
    setBusy(true);
    setError(null);
    try {
      const { data } = await apiPost<PlatformAIResponse>('/ai/platform', {
        message: text || 'Find products matching this photo',
        imageBase64: imageData?.base64,
        imageMimeType: imageData?.mimeType,
        history,
      });
      setTurns((t) => [
        ...t,
        { role: 'assistant', content: data.reply, actedOn: data.actions[0]?.type },
      ]);
      executeActions(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The assistant is unavailable right now.');
    } finally {
      setBusy(false);
      setImageData(null);
    }
  }

  function pickImage(file: File) {
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result);
      const base64 = dataUrl.slice(dataUrl.indexOf(',') + 1);
      setImageData({ base64, mimeType: file.type });
    };
    reader.readAsDataURL(file);
  }

  if (!open) {
    return (
      <button
        onClick={() => setOpen(true)}
        className="fixed right-5 bottom-5 z-50 flex h-14 w-14 items-center justify-center rounded-full bg-gradient-to-r from-indigo-600 to-violet-600 text-white shadow-lg transition-transform hover:scale-105"
        aria-label="Open AI assistant"
      >
        <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
          <path d="M12 2l1.9 5.7L19.5 9l-5.6 1.9L12 16.5l-1.9-5.6L4.5 9l5.6-1.3L12 2zM19 14l.9 2.6 2.6.9-2.6.9L19 21l-.9-2.6-2.6-.9 2.6-.9L19 14z" />
        </svg>
      </button>
    );
  }

  return (
    <div
      className="fixed right-5 bottom-5 z-50 flex h-[520px] w-[min(400px,calc(100vw-2rem))] flex-col overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-2xl rise-in"
      role="dialog"
      aria-label="Platform AI assistant"
    >
      <div className="flex items-center justify-between bg-gradient-to-r from-indigo-600 to-violet-600 px-4 py-3 text-white">
        <div className="flex items-center gap-2">
          <span className="text-sm font-semibold">EasyShop AI Assistant</span>
          <Badge className="bg-white/20 text-white">Multimodal</Badge>
        </div>
        <button
          onClick={() => setOpen(false)}
          aria-label="Close assistant"
          className="rounded p-1 hover:bg-white/20"
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" d="M6 6l12 12M18 6L6 18" />
          </svg>
        </button>
      </div>

      <div ref={scrollRef} className="flex-1 space-y-3 overflow-y-auto bg-zinc-50 px-3 py-3">
        {turns.length === 0 && (
          <div className="space-y-2 px-1 py-2">
            <p className="text-sm font-medium text-zinc-700">
              Hi! I can search products, compare items, find stores, and take you there directly.
            </p>
            <p className="text-xs text-zinc-500">Try one of these:</p>
            <div className="flex flex-wrap gap-1.5">
              {SUGGESTIONS.map((s) => (
                <button
                  key={s}
                  onClick={() => void send(s)}
                  className="rounded-full border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs text-indigo-700 hover:bg-indigo-100"
                >
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}
        {turns.map((turn, i) => (
          <div key={i} className={cx('flex', turn.role === 'user' ? 'justify-end' : 'justify-start')}>
            <div
              className={cx(
                'max-w-[85%] rounded-2xl px-3 py-2 text-sm',
                turn.role === 'user'
                  ? 'bg-indigo-600 text-white'
                  : 'bg-white text-zinc-800 shadow-sm border border-zinc-200',
              )}
            >
              {turn.imageUrl && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={turn.imageUrl} alt="attached" className="mb-2 max-h-28 rounded-lg object-cover" />
              )}
              <p className="whitespace-pre-wrap">{turn.content}</p>
              {turn.actedOn && (
                <p className="mt-1.5 text-xs font-medium text-emerald-600">
                  ✓ {actedLabel(turn.actedOn)}
                </p>
              )}
            </div>
          </div>
        ))}
        {busy && (
          <div className="flex justify-start">
            <div className="rounded-2xl border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-400 shadow-sm">
              Thinking…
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
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M4 16l4.6-4.6a2 2 0 012.8 0L16 16m-2-2l1.6-1.6a2 2 0 012.8 0L20 14M4 5h16a1 1 0 011 1v12a1 1 0 01-1 1H4a1 1 0 01-1-1V6a1 1 0 011-1zm4 4a1 1 0 100-2 1 1 0 000 2z"
            />
          </svg>
        </button>
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder={user ? 'Ask me to find anything…' : 'Sign in to chat with the assistant'}
          className="h-9 flex-1 rounded-lg border border-zinc-300 px-3 text-sm outline-none focus:border-indigo-500"
          aria-label="Message the AI assistant"
        />
        <Button size="sm" type="submit" disabled={busy || (!input.trim() && !imageData)}>
          Send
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
      return 'Prepared add-to-cart — confirm in your cart.';
    default:
      return '';
  }
}
