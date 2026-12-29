/**
 * Pure push configuration helpers (no React Native imports — unit-testable
 * under node:test).
 */

/**
 * Resolve the EAS project id used by Expo's push service. Order: app config
 * `extra.eas.projectId`, then `Constants.easConfig.projectId`, then the
 * build-time env override (CI secret `EXPO_PUBLIC_EAS_PROJECT_ID`).
 */
export function resolveEasProjectId(
  expoExtra: unknown,
  easProjectId?: string | null,
  envValue?: string | null
): string | null {
  const fromExtra =
    expoExtra && typeof expoExtra === 'object' && 'eas' in expoExtra
      ? (expoExtra as { eas?: { projectId?: unknown } }).eas?.projectId
      : undefined;
  const candidates = [fromExtra, easProjectId, envValue];
  for (const candidate of candidates) {
    if (typeof candidate === 'string' && candidate.trim()) return candidate.trim();
  }
  return null;
}
