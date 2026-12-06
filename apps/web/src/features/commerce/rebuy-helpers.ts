export interface RebuyServiceSlot {
  date?: string;
  startTime: string;
  endTime: string;
  available: boolean;
}

export function toRebuyServiceSlot(raw: Record<string, unknown> | null | undefined): RebuyServiceSlot | null {
  if (!raw || typeof raw !== 'object') return null;
  const startTime = typeof raw.startTime === 'string' ? raw.startTime.trim() : '';
  const endTime = typeof raw.endTime === 'string' ? raw.endTime.trim() : '';
  if (!startTime || !endTime) return null;
  return {
    ...(typeof raw.date === 'string' && raw.date.trim() ? { date: raw.date.trim() } : {}),
    startTime,
    endTime,
    available: typeof raw.available === 'boolean' ? raw.available : true,
  };
}

export function summarizeRebuyOutcome(addedCount: number, skippedCount: number): {
  tone: 'success' | 'warning' | 'error';
  message: string;
} {
  if (addedCount === 0 && skippedCount === 0) {
    return { tone: 'warning', message: 'No items found in this order to re-add.' };
  }
  if (addedCount === 0 && skippedCount > 0) {
    return {
      tone: 'error',
      message: `${skippedCount} item${skippedCount === 1 ? '' : 's'} could not be added (unavailable or out of stock).`,
    };
  }
  if (skippedCount > 0) {
    return {
      tone: 'warning',
      message: `Added ${addedCount} item${addedCount === 1 ? '' : 's'} to cart; ${skippedCount} unavailable item${skippedCount === 1 ? '' : 's'} skipped.`,
    };
  }
  return {
    tone: 'success',
    message: `Added ${addedCount} item${addedCount === 1 ? '' : 's'} to your cart.`,
  };
}
