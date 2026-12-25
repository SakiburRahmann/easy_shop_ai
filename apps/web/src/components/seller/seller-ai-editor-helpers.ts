import { type PageBuilderAST } from '@easyshop/shared';
import { validateAst } from '../../lib/editor-history';

/**
 * Editor-side pure helpers for the Seller AI confirm gate (register AI-06,
 * slice 3 — the Visual Website Editor inline AI Assist trigger).
 *
 * The editor is the AST's owner: when an AI plan applies an `ast_update`,
 * the returned draft AST may only enter the canvas (and its undo history)
 * after it clears the same validation every manual edit path uses. These
 * helpers keep that contract pure and DOM-free so it can be unit-tested
 * without rendering the studio.
 */

export type AiAstResolution =
  | { ok: true; ast: PageBuilderAST }
  | { ok: false; error: string };

/**
 * Validate an AI-returned draft AST before it may touch the canvas.
 * Mirrors `validateAst` usage on every manual editor mutation path — an
 * AI response gets no weaker entry into the draft than a human click.
 */
export function resolveAiDraftAst(raw: unknown): AiAstResolution {
  const res = validateAst(raw);
  if (res.ok) return { ok: true, ast: res.data };
  return { ok: false, error: res.error };
}
