/**
 * Business info footer block for seller storefronts (owner directive
 * 2026-12-20 09:28Z slice: "Business info: map, opening hours, phone and
 * social links"). Mounted inside the storefront footer — the place every
 * real business website carries its NAP (name-address-phone) block — and
 * rendered ONLY from the store fields the seller actually configured.
 *
 * Honesty rule (anti-slop class): an unset field renders NO block — no
 * placeholder address, no fabricated hours, no empty social slots. The
 * whole component returns null when nothing is configured.
 *
 * The "map" is an open-in-maps LINK (user-initiated navigation, no
 * third-party iframe — CSP and the #499 consent discipline stay untouched);
 * the social marks are lucide icons, the phone a plain tel: link.
 */
import { Facebook, Instagram, Linkedin, MapPin, Navigation, Phone, Twitter, Youtube } from 'lucide-react';
import {
  buildMapsLink,
  buildOsmDirectionsUrl,
  buildOsmEmbedUrl,
  buildSocialLinks,
  buildTelLink,
  formatOpeningHours,
  type SocialDisplayLink,
  type SocialPlatform,
} from '@/lib/business-info';
import { trackStorefrontEvent, type StorefrontContactChannel } from '@/lib/storefront-analytics';

const SOCIAL_ICONS: Record<SocialPlatform, typeof Instagram> = {
  instagram: Instagram,
  facebook: Facebook,
  x: Twitter,
  youtube: Youtube,
  linkedin: Linkedin,
};

function SocialMark({ platform, className }: { platform: SocialPlatform; className?: string }) {
  const Icon = SOCIAL_ICONS[platform];
  return <Icon className={className} aria-hidden="true" />;
}

export function StoreBusinessInfo({
  store,
  storeId,
  paletteText,
}: {
  store: {
    addressText?: string | null;
    phone?: string | null;
    openingHours?: { day: number; closed?: boolean; open?: string | null; close?: string | null }[] | null;
    socialLinks?: { platform: string; url: string }[] | null;
    addressLat?: number | null;
    addressLng?: number | null;
  };
  /** Store id for contact-click analytics; absent (e.g. preview data) = no event, never a fabricated one. */
  storeId?: string | null;
  /** Footer palette text color — the block inherits the theme like every footer column. */
  paletteText: string;
}) {
  const mapsHref = buildMapsLink(store.addressText);
  const telHref = buildTelLink(store.phone);
  const hours = formatOpeningHours(store.openingHours);
  const socials = buildSocialLinks(store.socialLinks);
  // Map pin (migration 2024): the embed renders only when BOTH coordinates
  // are set — an address-only store keeps the #502 open-in-maps link.
  const mapEmbedUrl = buildOsmEmbedUrl(store.addressLat, store.addressLng);
  const directionsHref = buildOsmDirectionsUrl(store.addressLat, store.addressLng);
  if (!mapsHref && !telHref && !hours && !socials && !mapEmbedUrl) return null;

  const labelCls = 'text-xs font-semibold uppercase tracking-wider opacity-60';
  const itemCls = 'text-sm opacity-75';

  /** Contact-click analytics (owner 09:28Z residual): typed channel dimension
   * through the consent-gated sink; absent storeId emits nothing, never a
   * fabricated event. */
  const onContact = (channel: StorefrontContactChannel, platform?: string) => () => {
    if (!storeId) return;
    void trackStorefrontEvent({ storeId, eventType: 'contact_click', contact: { channel, platform } });
  };

  return (
    <div
      className="mt-8 space-y-8 border-t pt-8"
      style={{ borderColor: `${paletteText}14` }}
      data-testid="store-business-info"
    >
      {mapEmbedUrl ? (
        <div className="space-y-2">
          <iframe
            src={mapEmbedUrl}
            title={`Map to the store${(store.addressText ?? '').trim() ? ` — ${(store.addressText ?? '').trim()}` : ''}`}
            loading="lazy"
            className="h-64 w-full rounded-lg border"
            style={{ borderColor: `${paletteText}14` }}
          />
          {directionsHref ? (
            <a
              href={directionsHref}
              target="_blank"
              rel="noopener noreferrer"
              onClick={onContact('directions')}
              className="inline-flex items-center gap-1.5 text-sm opacity-75 underline-offset-4 hover:underline hover:opacity-100"
            >
              <Navigation className="h-4 w-4" aria-hidden="true" />
              <span>Get directions</span>
            </a>
          ) : null}
        </div>
      ) : null}
      <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
      {mapsHref ? (
        <div className="space-y-2">
          <h4 className={labelCls}>Address</h4>
          <p className={itemCls}>{(store.addressText ?? '').trim()}</p>
          <a
            href={mapsHref}
            target="_blank"
            rel="noopener noreferrer"
            onClick={onContact('maps')}
            className="inline-flex items-center gap-1.5 text-sm opacity-75 underline-offset-4 hover:underline hover:opacity-100"
          >
            <MapPin className="h-4 w-4" aria-hidden="true" />
            <span>Open in Maps</span>
          </a>
        </div>
      ) : null}

      {telHref ? (
        <div className="space-y-2">
          <h4 className={labelCls}>Phone</h4>
          <a
            href={telHref}
            onClick={onContact('phone')}
            className="inline-flex items-center gap-1.5 text-sm opacity-75 underline-offset-4 hover:underline hover:opacity-100"
          >
            <Phone className="h-4 w-4" aria-hidden="true" />
            <span>{(store.phone ?? '').trim()}</span>
          </a>
        </div>
      ) : null}

      {hours ? (
        <div className="space-y-2">
          <h4 className={labelCls}>Opening Hours</h4>
          <ul className="space-y-1">
            {hours.map((row) => (
              <li key={row.dayName} className={`${itemCls} flex justify-between gap-3`}>
                <span>{row.dayName}</span>
                <span>{row.label}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {socials ? (
        <div className="space-y-2">
          <h4 className={labelCls}>Follow</h4>
          <ul className="flex flex-wrap items-center gap-3">
            {socials.map((s: SocialDisplayLink) => (
              <li key={s.platform}>
                <a
                  href={s.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={s.label}
                  title={s.label}
                  onClick={onContact('social', s.platform)}
                  className="flex items-center opacity-75 hover:opacity-100"
                >
                  <SocialMark platform={s.platform} className="h-5 w-5" />
                </a>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      </div>
    </div>
  );
}
