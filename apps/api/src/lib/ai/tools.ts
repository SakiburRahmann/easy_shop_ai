import {
  isSafeHttpOrRelativeUrl,
  isSafeImageUrl,
  PageBuilderASTSchema,
  type PageBuilderAST,
} from '@easyshop/shared';

export function sanitizeText(value: unknown, maxLen = 4000): string {
  if (typeof value !== 'string') return '';
  return value
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
    .replace(/<[^>]+>/g, '')
    .trim()
    .slice(0, maxLen);
}

function hasUnsafeControlOrProtocolRelative(trimmed: string): boolean {
  if (/[\u0000-\u001F\u007F]/.test(trimmed)) return true;
  if (trimmed.startsWith('//') || trimmed.startsWith('/\\')) return true;
  return false;
}

export function sanitizeUrl(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  if (hasUnsafeControlOrProtocolRelative(trimmed)) return undefined;
  if (!isSafeHttpOrRelativeUrl(trimmed)) return undefined;
  if (trimmed.startsWith('/') || trimmed.startsWith('#')) return trimmed;
  try {
    return new URL(trimmed).toString();
  } catch {
    return undefined;
  }
}

export function sanitizeImageUrl(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  if (hasUnsafeControlOrProtocolRelative(trimmed)) return undefined;
  if (!isSafeImageUrl(trimmed)) return undefined;
  if (trimmed.startsWith('/') || trimmed.startsWith('#') || trimmed.startsWith('data:')) {
    return trimmed;
  }
  try {
    return new URL(trimmed).toString();
  } catch {
    return undefined;
  }
}

export function sanitizeAstDeep<T>(value: T): T {
  if (value == null || typeof value !== 'object') return value;
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeAstDeep(item)) as unknown as T;
  }
  const out: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
    if (typeof val === 'string') {
      if (key === 'imageUrl' || key.toLowerCase().includes('imageurl')) {
        out[key] = sanitizeImageUrl(val) ?? '';
      } else if (key.toLowerCase().includes('url') || key.toLowerCase().endsWith('href') || key === 'ogImage') {
        out[key] = sanitizeUrl(val) ?? '';
      } else {
        out[key] = sanitizeText(val);
      }
    } else if (typeof val === 'object' && val !== null) {
      out[key] = sanitizeAstDeep(val);
    } else {
      out[key] = val;
    }
  }
  return out as T;
}

export function validateAndSanitizeAst(rawAst: unknown): PageBuilderAST {
  const sanitized = sanitizeAstDeep(rawAst);
  return PageBuilderASTSchema.parse(sanitized);
}

export function detectHumanHandoffRequest(userMessage: string): boolean {
  const lower = userMessage.toLowerCase();
  const triggers = [
    'human',
    'real person',
    'store owner',
    'talk to owner',
    'speak to owner',
    'speak to a person',
    'agent please',
    'representative',
    'manager',
    'escalate',
    'live support',
  ];
  return triggers.some((t) => lower.includes(t));
}

export interface StoreAiPromptInput {
  storeName: string;
  storeDescription?: string | null;
  personaName: string;
  tone: string;
  systemRules: string;
  faqs: Array<{ question: string; answer: string }>;
}

export function buildStoreAiSystemPrompt(input: StoreAiPromptInput): string {
  const faqBlock =
    input.faqs.length > 0
      ? input.faqs.map((f) => `Q: ${f.question}\nA: ${f.answer}`).join('\n\n')
      : 'No custom FAQs configured.';

  return [
    `You are ${input.personaName || 'Store Concierge'}, the AI shopping assistant for "${input.storeName}".`,
    input.storeDescription ? `Store overview: ${input.storeDescription}` : '',
    `Tone: ${input.tone || 'warm, helpful, concise'}.`,
    input.systemRules ? `Seller instructions:\n${input.systemRules}` : '',
    `Store FAQs & Policies:\n${faqBlock}`,
    'SAFETY & ACCURACY RULES:',
    '1. Ground every price, variant, stock count, discount code, and order status strictly in the live store context provided.',
    '2. Never invent prices, availability, or order status.',
    '3. Never execute state-changing actions (purchases, cancellations, refunds) without explicit customer confirmation.',
    '4. If you are uncertain or missing information, say so plainly, give your best grounded answer, and keep helping — do not claim you are escalating or handing the customer off. Only when the customer explicitly asks for a human, offer the owner handoff (and set escalated=true).',
  ]
    .filter(Boolean)
    .join('\n\n');
}

export type AstMutationOp =
  | { op: 'update_theme'; patch: Record<string, unknown> }
  | { op: 'update_header'; patch: Record<string, unknown> }
  | { op: 'update_footer'; patch: Record<string, unknown> }
  | { op: 'update_section'; pageSlug: string; sectionId: string; patch: Record<string, unknown> }
  | { op: 'add_section'; pageSlug: string; section: Record<string, unknown>; index?: number }
  | { op: 'remove_section'; pageSlug: string; sectionId: string }
  | { op: 'reorder_sections'; pageSlug: string; sectionIds: string[] };

function deepMerge(target: Record<string, unknown>, patch: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = { ...target };
  for (const [k, v] of Object.entries(patch)) {
    if (v && typeof v === 'object' && !Array.isArray(v) && out[k] && typeof out[k] === 'object' && !Array.isArray(out[k])) {
      out[k] = deepMerge(out[k] as Record<string, unknown>, v as Record<string, unknown>);
    } else {
      out[k] = v;
    }
  }
  return out;
}

export function applyAstMutations(ast: PageBuilderAST, ops: AstMutationOp[]): PageBuilderAST {
  const next: PageBuilderAST = JSON.parse(JSON.stringify(ast));
  for (const op of ops) {
    if (op.op === 'update_theme') {
      next.theme = deepMerge(next.theme as unknown as Record<string, unknown>, op.patch) as PageBuilderAST['theme'];
    } else if (op.op === 'update_header') {
      next.header = deepMerge(next.header as unknown as Record<string, unknown>, op.patch) as PageBuilderAST['header'];
    } else if (op.op === 'update_footer') {
      next.footer = deepMerge(next.footer as unknown as Record<string, unknown>, op.patch) as PageBuilderAST['footer'];
    } else {
      const page = next.pages.find((p) => p.slug === op.pageSlug) ?? next.pages[0];
      if (!page) continue;
      if (op.op === 'update_section') {
        const idx = page.sections.findIndex((s) => s.id === op.sectionId);
        if (idx >= 0 && page.sections[idx]) {
          page.sections[idx] = deepMerge(
            page.sections[idx] as unknown as Record<string, unknown>,
            op.patch
          ) as PageBuilderAST['pages'][number]['sections'][number];
        }
      } else if (op.op === 'add_section') {
        const newSection = {
          id: typeof op.section.id === 'string' && op.section.id ? op.section.id : `sec-${crypto.randomUUID().slice(0, 8)}`,
          ...op.section,
        } as PageBuilderAST['pages'][number]['sections'][number];
        const insertAt =
          typeof op.index === 'number'
            ? Math.max(0, Math.min(page.sections.length, op.index))
            : page.sections.length;
        page.sections.splice(insertAt, 0, newSection);
      } else if (op.op === 'remove_section') {
        page.sections = page.sections.filter((s) => s.id !== op.sectionId);
      } else if (op.op === 'reorder_sections') {
        const map = new Map(page.sections.map((s) => [s.id, s]));
        const reordered: PageBuilderAST['pages'][number]['sections'] = [];
        for (const id of op.sectionIds) {
          const found = map.get(id);
          if (found) {
            reordered.push(found);
            map.delete(id);
          }
        }
        for (const leftover of map.values()) {
          reordered.push(leftover);
        }
        page.sections = reordered;
      }
    }
  }
  return validateAndSanitizeAst(next);
}
