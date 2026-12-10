export interface YAxisTick {
  pct: number;
  label: string;
}

/**
 * Computes three clean Y-axis reference ticks (top, mid, zero) for the
 * Seller Overview 7-day revenue bar chart (`DES-10`). Pure helper so scale
 * formatting and zero-revenue bounds stay predictable and unit-testable.
 */
export function buildRevenueYAxisTicks(
  maxRevenueCents: number,
  currency: string,
): YAxisTick[] {
  const safeMax = Number.isFinite(maxRevenueCents) && maxRevenueCents > 0 ? maxRevenueCents : 0;
  const code = (currency || 'USD').toUpperCase();
  const formatCompact = (cents: number): string => {
    if (cents <= 0) return code === 'USD' ? '$0' : `${code} 0`;
    const major = cents / 100;
    if (major >= 1000) {
      const k = major / 1000;
      const formatted = k % 1 === 0 ? k.toFixed(0) : k.toFixed(1);
      return code === 'USD' ? `$${formatted}k` : `${code} ${formatted}k`;
    }
    const whole = Number.isInteger(major) ? String(major) : major.toFixed(0);
    return code === 'USD' ? `$${whole}` : `${code} ${whole}`;
  };

  if (safeMax === 0) {
    return [
      { pct: 100, label: formatCompact(0) },
      { pct: 0, label: formatCompact(0) },
    ];
  }

  return [
    { pct: 100, label: formatCompact(safeMax) },
    { pct: 50, label: formatCompact(Math.round(safeMax / 2)) },
    { pct: 0, label: formatCompact(0) },
  ];
}
