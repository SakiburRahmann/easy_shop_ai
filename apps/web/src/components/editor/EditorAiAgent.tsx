'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Loader2, Send, Sparkles, X } from 'lucide-react';
import type { PageBuilderAST, ProductDTO } from '@easyshop/shared';
import { sellerApi } from '@/lib/studio-api';
import {
  buildSellerAiApplyPayload,
  pluralizePlannedChanges,
  type SellerAiPendingPlan,
} from '../seller/seller-ai-confirm-helpers';
import { SellerAiPlannedMutationList } from '../seller/SellerAiPlannedMutationList';
import { resolveAiDraftAst } from '../seller/seller-ai-editor-helpers';

/**
 * AI Agent panel for the Visual Website Editor.
 *
 * The seller types what they want ("make the hero bolder", "add a reviews
 * section", "rewrite this page") and the Seller AI proposes the change.
 * Nothing touches the store until the seller confirms: the dry-run only
 * PLANS mutations, the plan is shown for review, and only Apply re-sends the
 * same message with `applyMutations: true`. That mirrors the Seller Studio
 * chat and the mobile confirm sheet (AI-06).
 *
 * Website edits come back as the updated draft AST. The editor validates it
 * with the same rule as a manual edit and commits it through its undo
 * history, so an AI change is as reversible as a click. Promo codes and
 * product changes apply on confirm.
 */

type ChatTurn = { role: 'user' | 'assistant'; content: string; changes?: string[] };

const QUICK_PROMPTS = [
  { label: 'Refresh hero copy', prompt: 'Rewrite my hero headline and subheadline for a seasonal showcase' },
  { label: 'Modern redesign', prompt: 'Give my home page a modern, premium design with a bolder hero and clean spacing' },
  { label: 'Add reviews section', prompt: 'Add a customer reviews section to my home page' },
  { label: 'Update colours', prompt: 'Update my store theme colours to a warm, elegant palette' },
] as const;

export interface EditorAiAgentProps {
  storeId: string;
  storeName: string;
  demoMode: boolean;
  /** Current editor page + section — the agent uses them as request context. */
  pageTitle: string;
  sectionLabel: string | null;
  /** Save any unsaved canvas edits first, so the AI plans from the real draft. */
  onBeforeRun?: () => Promise<boolean>;
  /** Commit a validated AI draft AST through the editor undo history. */
  onDraftAst: (ast: PageBuilderAST) => void;
  onProductUpsert?: (product: ProductDTO, created: boolean) => void;
  onClose?: () => void;
}

export function EditorAiAgent({
  storeId,
  storeName,
  demoMode,
  pageTitle,
  sectionLabel,
  onBeforeRun,
  onDraftAst,
  onProductUpsert,
  onClose,
}: EditorAiAgentProps) {
  const [turns, setTurns] = useState<ChatTurn[]>(() => [
    {
      role: 'assistant',
      content: `I am your AI Agent for ${storeName}. Tell me what to change on your website — layout, design, text or sections. I will show you a plan first.`,
    },
  ]);
  const [prompt, setPrompt] = useState('');
  const [running, setRunning] = useState(false);
  const [pendingPlan, setPendingPlan] = useState<SellerAiPendingPlan | null>(null);
  const [applying, setApplying] = useState(false);
  const listRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [turns, pendingPlan, running]);

  const addTurn = useCallback((turn: ChatTurn) => {
    setTurns((prev) => [...prev, turn]);
  }, []);

  const submitPrompt = useCallback(
    async (rawText: string) => {
      const text = rawText.trim();
      if (!text || running || pendingPlan || demoMode) return;
      setPrompt('');
      addTurn({ role: 'user', content: text });
      setRunning(true);
      try {
        if (onBeforeRun) {
          const saved = await onBeforeRun();
          if (!saved) {
            addTurn({
              role: 'assistant',
              content:
                'I could not save your current edits first, so I did not start. Fix the save error, then try again.',
            });
            return;
          }
        }
        // Give the agent the active page/section so "make this bolder" is clear.
        const message = `Context: I am editing the "${pageTitle}" page${
          sectionLabel ? `, section "${sectionLabel}"` : ''
        } in the visual website editor.\n\n${text}`;
        const history = turns
          .slice(-12)
          .map((t) => ({ role: t.role, content: t.content.slice(0, 2000) }));
        const res = await sellerApi.runSellerAi(storeId, {
          message,
          applyMutations: false,
          history,
        });
        if (res.plannedMutations && res.plannedMutations.length > 0) {
          setPendingPlan({ message, planned: res.plannedMutations, history });
        }
        addTurn({ role: 'assistant', content: res.reply });
      } catch (err) {
        addTurn({
          role: 'assistant',
          content: err instanceof Error ? err.message : 'The AI Agent hit an error. Try again.',
        });
      } finally {
        setRunning(false);
      }
    },
    [addTurn, demoMode, onBeforeRun, pageTitle, pendingPlan, running, sectionLabel, storeId, turns]
  );

  const confirmApply = useCallback(async () => {
    if (!pendingPlan || applying) return;
    setApplying(true);
    try {
      const res = await sellerApi.runSellerAi(storeId, buildSellerAiApplyPayload(pendingPlan));
      if (res.updatedDraftAst) {
        const resolved = resolveAiDraftAst(res.updatedDraftAst);
        if (!resolved.ok) {
          addTurn({
            role: 'assistant',
            content: `The new draft did not pass validation (${resolved.error}). The plan is still below — retry or cancel.`,
          });
          return;
        }
        onDraftAst(resolved.ast);
      }
      for (const change of res.appliedChanges ?? []) {
        if ((change.kind === 'product_created' || change.kind === 'product_updated') && change.data) {
          const product = change.data as unknown as ProductDTO;
          if (product && typeof product.id === 'string' && product.id) {
            onProductUpsert?.(product, change.kind === 'product_created');
          }
        }
      }
      const changes = (res.appliedChanges ?? []).map((c) => c.summary);
      addTurn({
        role: 'assistant',
        content: `${res.reply} Review the canvas, then Save or Publish.`,
        changes,
      });
      setPendingPlan(null);
    } catch (err) {
      addTurn({
        role: 'assistant',
        content:
          err instanceof Error
            ? `${err.message} — the plan is kept below; retry when ready.`
            : 'The AI Agent could not apply the plan — it is kept below; retry when ready.',
      });
    } finally {
      setApplying(false);
    }
  }, [addTurn, applying, onDraftAst, onProductUpsert, pendingPlan, storeId]);

  const cancelPlan = useCallback(() => {
    setPendingPlan(null);
    addTurn({ role: 'assistant', content: 'Cancelled — no changes applied.' });
  }, [addTurn]);

  return (
    <section
      aria-label="AI Agent"
      className="flex h-full min-h-0 w-full flex-col bg-white text-ink"
    >
      <header className="flex shrink-0 items-start justify-between gap-2 border-b border-zinc-200 px-3.5 py-3">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-sm font-semibold">
            <Sparkles className="h-4 w-4" />
            <span>AI Agent</span>
          </div>
          <p className="mt-0.5 text-[11px] leading-relaxed text-zinc-600">
            {demoMode
              ? 'Open the editor from your Seller Studio to use the AI Agent on your own store.'
              : 'Ask for any website change. You review the plan before it applies.'}
          </p>
        </div>
        {onClose ? (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close AI Agent"
            className="cursor-pointer rounded-md p-1 text-zinc-600 hover:bg-zinc-50 hover:text-ink"
          >
            <X className="h-4 w-4" />
          </button>
        ) : null}
      </header>

      <div ref={listRef} className="min-h-0 flex-1 space-y-2.5 overflow-y-auto px-3.5 py-3">
        {turns.map((turn, i) => (
          <div
            key={i}
            className={
              turn.role === 'user'
                ? 'ml-8 rounded-xl rounded-br-sm bg-ink px-3 py-2 text-xs leading-relaxed text-white'
                : 'mr-4 rounded-xl rounded-bl-sm border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs leading-relaxed text-ink'
            }
          >
            <p className="whitespace-pre-wrap">{turn.content}</p>
            {turn.changes && turn.changes.length > 0 ? (
              <ul className="mt-1.5 list-disc space-y-0.5 pl-4 text-[11px] text-zinc-600">
                {turn.changes.map((c, ci) => (
                  <li key={ci}>{c}</li>
                ))}
              </ul>
            ) : null}
          </div>
        ))}
        {running ? (
          <div className="mr-4 inline-flex items-center gap-1.5 rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2 text-[11px] text-zinc-600">
            <Loader2 className="h-3 w-3 animate-spin" />
            <span>Planning your change...</span>
          </div>
        ) : null}
      </div>

      {pendingPlan ? (
        <div className="shrink-0 space-y-2 border-t border-amber-200 bg-amber-50 px-3.5 py-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-ink">Review changes</span>
            <span className="rounded-md bg-amber-100 px-2 py-0.5 text-[10px] font-semibold tracking-wide text-amber-800">
              {pluralizePlannedChanges(pendingPlan.planned.length)} proposed
            </span>
          </div>
          <p className="text-[11px] leading-relaxed text-zinc-600">
            Nothing is applied yet. Site edits land in this editor draft; promo codes and
            product changes apply on confirm.
          </p>
          <SellerAiPlannedMutationList planned={pendingPlan.planned} />
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={cancelPlan}
              disabled={applying}
              className="cursor-pointer rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 hover:border-zinc-400 disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => void confirmApply()}
              disabled={applying}
              className="cursor-pointer rounded-lg bg-ink px-3 py-1.5 text-xs font-semibold text-white hover:bg-ink-strong disabled:opacity-40"
            >
              {applying
                ? 'Applying...'
                : `Apply ${pluralizePlannedChanges(pendingPlan.planned.length)}`}
            </button>
          </div>
        </div>
      ) : null}

      <div className="shrink-0 space-y-2 border-t border-zinc-200 px-3.5 py-2.5">
        <div className="flex flex-wrap gap-1.5">
          {QUICK_PROMPTS.map((qp) => (
            <button
              key={qp.label}
              type="button"
              disabled={running || !!pendingPlan || demoMode}
              onClick={() => void submitPrompt(qp.prompt)}
              className="cursor-pointer rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 py-1 text-[11px] font-medium text-zinc-600 hover:border-ink hover:text-ink disabled:opacity-50"
            >
              {qp.label}
            </button>
          ))}
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void submitPrompt(prompt);
          }}
          className="flex items-end gap-1.5"
        >
          <textarea
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                void submitPrompt(prompt);
              }
            }}
            rows={2}
            disabled={demoMode}
            placeholder={
              demoMode ? 'AI Agent needs your store' : 'Tell the AI what to change...'
            }
            aria-label="Ask the AI Agent"
            className="min-h-[42px] flex-1 resize-none rounded-lg border border-zinc-200 px-2.5 py-2 text-xs text-ink outline-none focus:border-ink disabled:bg-zinc-50"
          />
          <button
            type="submit"
            disabled={demoMode || running || !!pendingPlan || !prompt.trim()}
            aria-label="Send to AI Agent"
            className="cursor-pointer rounded-lg bg-ink p-2.5 text-white hover:bg-ink-strong disabled:opacity-40"
          >
            <Send className="h-3.5 w-3.5" />
          </button>
        </form>
      </div>
    </section>
  );
}
