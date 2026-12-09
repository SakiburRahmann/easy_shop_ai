export const COLORS = {
  bg: '#FAF8F5',
  surface: '#FFFFFF',
  surfaceAlt: '#F3EFEA',
  ink: '#111315',
  inkMuted: '#64748B',
  inkSoft: '#475569',
  primary: '#C85A32',
  primarySoft: '#FCEEE8',
  accent: '#1E293B',
  border: '#E7E5E4',
  success: '#15803D',
  successSoft: '#DCFCE7',
  warning: '#B45309',
  warningSoft: '#FEF3C7',
  danger: '#B91C1C',
  dangerSoft: '#FEE2E2',
};

export const RADII = {
  sm: 8,
  md: 12,
  lg: 16,
  xl: 22,
  pill: 999,
};

/** Skeleton placeholder palette (pulsing gray blocks, Amazon-app style). */
export const SKELETON = {
  base: '#E9E5E0',
  pulseFrom: 0.45,
  pulseTo: 0.9,
  pulseMs: 900,
} as const;

export function formatMoney(cents: number, currency = 'USD'): string {
  const amount = (cents / 100).toFixed(2);
  if (currency === 'USD') return `$${amount}`;
  return `${currency} ${amount}`;
}
