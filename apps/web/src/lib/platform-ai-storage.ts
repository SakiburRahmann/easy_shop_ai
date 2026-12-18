import type { PlatformAINavigationAction, ProductDTO } from '@easyshop/shared';

export interface PlatformAiTurn {
  role: 'user' | 'assistant';
  content: string;
  imageUrl?: string;
  actedOn?: PlatformAINavigationAction['type'];
  pendingAdd?: Extract<PlatformAINavigationAction, { type: 'add_to_cart' }>;
  addedConfirmed?: boolean;
  matchedProducts?: ProductDTO[];
}

export const PLATFORM_AI_STORAGE_KEY = 'esai_platform_ai_turns_v1';
export const PLATFORM_AI_MAX_STORED_TURNS = 20;
export const PLATFORM_AI_MAX_HISTORY_TURNS = 12;

function getDefaultSessionStorage(): Storage | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

function isValidPendingAdd(
  value: unknown,
): value is Extract<PlatformAINavigationAction, { type: 'add_to_cart' }> {
  if (!value || typeof value !== 'object') return false;
  const rec = value as Record<string, unknown>;
  return (
    rec.type === 'add_to_cart' &&
    typeof rec.productId === 'string' &&
    rec.productId.length > 0 &&
    typeof rec.quantity === 'number' &&
    rec.quantity > 0
  );
}

export function readPlatformAiTurns(
  storage: Storage | null = getDefaultSessionStorage(),
): PlatformAiTurn[] {
  if (!storage) return [];
  try {
    const raw = storage.getItem(PLATFORM_AI_STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const result: PlatformAiTurn[] = [];
    for (const item of parsed) {
      if (!item || typeof item !== 'object') continue;
      const rec = item as Record<string, unknown>;
      const role = rec.role === 'user' || rec.role === 'assistant' ? rec.role : null;
      const content = typeof rec.content === 'string' ? rec.content : '';
      if (!role || !content.trim()) continue;
      const turn: PlatformAiTurn = { role, content: content.slice(0, 2000) };
      if (typeof rec.imageUrl === 'string' && !rec.imageUrl.startsWith('data:')) {
        turn.imageUrl = rec.imageUrl;
      }
      if (typeof rec.actedOn === 'string') {
        turn.actedOn = rec.actedOn as PlatformAINavigationAction['type'];
      }
      if (isValidPendingAdd(rec.pendingAdd)) {
        turn.pendingAdd = rec.pendingAdd;
      }
      if (typeof rec.addedConfirmed === 'boolean') {
        turn.addedConfirmed = rec.addedConfirmed;
      }
      if (Array.isArray(rec.matchedProducts)) {
        turn.matchedProducts = rec.matchedProducts
          .filter(
            (p): p is ProductDTO =>
              Boolean(p && typeof p === 'object' && typeof (p as { id?: unknown }).id === 'string'),
          )
          .slice(0, 3);
      }
      result.push(turn);
    }
    return result.slice(-PLATFORM_AI_MAX_STORED_TURNS);
  } catch {
    return [];
  }
}

export function writePlatformAiTurns(
  turns: PlatformAiTurn[],
  storage: Storage | null = getDefaultSessionStorage(),
): void {
  if (!storage) return;
  try {
    if (turns.length === 0) {
      storage.removeItem(PLATFORM_AI_STORAGE_KEY);
      return;
    }
    const compact = turns.slice(-PLATFORM_AI_MAX_STORED_TURNS).map((t) => ({
      role: t.role,
      content: t.content.slice(0, 2000),
      ...(t.imageUrl && !t.imageUrl.startsWith('data:') ? { imageUrl: t.imageUrl } : {}),
      ...(t.actedOn ? { actedOn: t.actedOn } : {}),
      ...(t.pendingAdd ? { pendingAdd: t.pendingAdd } : {}),
      ...(t.addedConfirmed !== undefined ? { addedConfirmed: t.addedConfirmed } : {}),
      ...(t.matchedProducts && t.matchedProducts.length > 0
        ? { matchedProducts: t.matchedProducts.slice(0, 3) }
        : {}),
    }));
    storage.setItem(PLATFORM_AI_STORAGE_KEY, JSON.stringify(compact));
  } catch {
    // Best-effort persistence; ignore sessionStorage quota errors.
  }
}

export function clearPlatformAiTurns(
  storage: Storage | null = getDefaultSessionStorage(),
): void {
  if (!storage) return;
  try {
    storage.removeItem(PLATFORM_AI_STORAGE_KEY);
  } catch {
    // Ignore storage access errors.
  }
}

export function buildPlatformAiHistory(
  turns: Array<{ role: 'user' | 'assistant'; content: string }>,
  maxTurns = PLATFORM_AI_MAX_HISTORY_TURNS,
): Array<{ role: 'user' | 'assistant'; content: string }> {
  return turns
    .slice(-maxTurns)
    .filter((t) => typeof t.content === 'string' && t.content.trim().length > 0)
    .map((t) => ({
      role: t.role,
      content: t.content.trim().slice(0, 2000),
    }));
}
