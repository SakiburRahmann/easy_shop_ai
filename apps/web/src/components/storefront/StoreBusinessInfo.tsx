/**
 * Storefront business-info block (owner directive 09:28Z, OWNER-BIZSITE-
 * PARITY slice 3: "Business info: map, opening hours, phone and social
 * links"). Rendered inside the storefront footer.
 *
 * Honesty rule: rendered ONLY for fields the seller actually published —
 * no field, no line, no placeholder (the platform never fabricates business
 * data; same class as #463/#471/#485). All external links are plain
 * navigations out of the app (Maps / tel: / social profiles), rel-hardened,
 * and every host the source mentions is pinned navigation-only in the
 * csp-coverage test.
 */
import type { StoreDTO } from '@easyshop/shared';
import type { PageBuilderAST } from '@easyshop/shared';
import {
  buildGoogleMapsUrl,
  buildTelHref,
  formatOpeningHours,
  formatStoreAddress,
  listConfiguredSocialLinks,
} from '@/lib/store-business-info';

type StorePalette = PageBuilderAST['theme']['palette'];

export function StoreBusinessInfo({ store, palette }: { store: StoreDTO; palette: StorePalette }) {
  const address = formatStoreAddress(store.addressLine, store.addressCity, store.addressCountry);
  const mapsUrl = buildGoogleMapsUrl(store.addressLine, store.addressCity, store.addressCountry);
  const telHref = buildTelHref(store.contactPhone);
  const hours = formatOpeningHours(store.openingHours);
  const socials = listConfiguredSocialLinks(store.socialLinks ?? null);

  // Nothing published -> render nothing (honest absence, no placeholder box).
  if (!address && !telHref && hours.length === 0 && socials.length === 0) return null;

  const linkStyle = 'underline decoration-dotted underline-offset-2 hover:opacity-100';
  const mutedStyle = 'text-xs opacity-60';

  return (
    <div className="mt-5 space-y-3 border-t pt-5 text-sm" style={{ borderColor: `${palette.text}18` }}>
      {address ? (
        <p className="leading-relaxed">
          <span className={`${mutedStyle} mr-2 uppercase tracking-wider`}>Address</span>
          {address}
          {mapsUrl ? (
            <>
              {' '}
              <a
                href={mapsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className={linkStyle}
                aria-label={`View ${store.name} location on Google Maps`}
              >
                View on map
              </a>
            </>
          ) : null}
        </p>
      ) : null}

      {telHref ? (
        <p>
          <span className={`${mutedStyle} mr-2 uppercase tracking-wider`}>Phone</span>
          <a href={telHref} className={linkStyle} aria-label={`Call ${store.name}`}>
            {store.contactPhone}
          </a>
        </p>
      ) : null}

      {hours.length > 0 ? (
        <div>
          <p className={`${mutedStyle} mb-1 uppercase tracking-wider`}>Opening hours</p>
          <ul className="space-y-0.5">
            {hours.map((g) => (
              <li key={`${g.label}-${g.hours}`} className="flex items-baseline gap-2">
                <span className="min-w-[5.5rem] font-medium">{g.label}</span>
                <span className="opacity-75">{g.hours}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {socials.length > 0 ? (
        <div>
          <p className={`${mutedStyle} mb-1 uppercase tracking-wider`}>Follow</p>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            {socials.map((s) => (
              <a
                key={s.platform}
                href={s.url}
                target="_blank"
                rel="noopener noreferrer"
                className={linkStyle}
                aria-label={`${store.name} on ${s.label}`}
              >
                {s.label}
              </a>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}
