'use client';

import dynamic from 'next/dynamic';

/**
 * Client-only mount for the consent banner, so its JS stays out of every
 * route's first-load budget (the #485 StoreContactFloat lazy-chunk pattern:
 * dynamic + ssr:false = only chunk-registration bytes on the route).
 * Decided visitors download the chunk and render nothing.
 */
const CookieConsentBanner = dynamic(
  () => import('./CookieConsentBanner').then((m) => m.default),
  { ssr: false },
);

export default function ConsentBannerMount() {
  return <CookieConsentBanner />;
}
