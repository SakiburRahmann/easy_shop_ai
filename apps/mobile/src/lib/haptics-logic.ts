/**
 * Node-safe haptics decision logic (no react-native imports) — the
 * platform gate lives here so it is unit-testable via `npm test`;
 * the RN-bound wrapper lives in ./haptics.
 */

/** Platforms where a haptics engine can exist; everything else is a no-op. */
export function hapticsPlatformEnabled(os: string | undefined | null): boolean {
  return os === 'ios' || os === 'android';
}
