'use client';

/**
 * Floating off-platform contact channels for seller storefronts (2026-12-20:
 * "Contact and lead forms that notify the owner, plus a WhatsApp or Messenger
 * button" — the button half; the lead-form + seller-notification half already
 * ships via POST /stores/:slug/leads).
 *
 * Loaded via next/dynamic (ssr:false) exactly like StoreChatWidget: the float
 * code stays out of the storefront's First Load bundle, so the /store RFC-004
 * budget does not move for a channel most stores have not configured.
 *
 * Honesty rule: buildStoreContactLinks returns [] for unset/invalid channels
 * and this component returns null — the platform NEVER fabricates a contact
 * method the seller did not configure (same anti-slop class as #463/#471).
 */
import { buildStoreContactLinks, type StoreContactLink } from '@/lib/store-contact-links';
import { trackStorefrontEvent } from '@/lib/storefront-analytics';

/** Brand-true contact marks (lucide ships no vendor logos): minimal inline
 * SVGs, recognizable at a glance, no dependency, no CSS gradients. */
function WhatsAppMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
      <path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.45 1.32 4.95L2 22l5.25-1.38a9.9 9.9 0 0 0 4.79 1.22h.01c5.46 0 9.9-4.45 9.9-9.91 0-2.65-1.03-5.14-2.9-7.01A9.82 9.82 0 0 0 12.04 2Zm0 18.13h-.01a8.2 8.2 0 0 1-4.19-1.15l-.3-.18-3.12.82.83-3.04-.2-.31a8.2 8.2 0 0 1-1.26-4.38c0-4.54 3.7-8.24 8.25-8.24a8.2 8.2 0 0 1 5.83 2.42 8.19 8.19 0 0 1 2.41 5.84c0 4.54-3.7 8.22-8.24 8.22Zm4.52-6.16c-.25-.12-1.47-.72-1.69-.81-.23-.08-.39-.12-.56.13-.16.25-.64.81-.78.97-.15.17-.29.19-.54.06-.25-.12-1.05-.39-2-1.23-.74-.66-1.23-1.47-1.38-1.72-.14-.25-.01-.39.11-.51.11-.11.25-.29.37-.43.12-.15.16-.25.25-.41.08-.17.04-.31-.02-.43-.06-.12-.56-1.34-.76-1.84-.2-.48-.41-.42-.56-.43h-.48c-.17 0-.43.06-.66.31-.22.25-.86.85-.86 2.07 0 1.22.89 2.4 1.01 2.56.12.17 1.75 2.67 4.23 3.74.59.26 1.05.41 1.41.52.59.19 1.13.16 1.56.1.48-.07 1.47-.6 1.67-1.18.21-.58.21-1.08.15-1.18-.07-.11-.23-.17-.48-.29Z" />
    </svg>
  );
}

function MessengerMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
      <path d="M12 2C6.36 2 2 6.13 2 11.7c0 2.91 1.19 5.44 3.14 7.17.16.15.26.35.27.57l.05 1.78c.02.57.61.94 1.13.71l1.98-.87c.17-.08.37-.09.55-.04 1.03.28 2.13.43 3.28.43 5.64 0 10-4.13 10-9.7S17.64 2 12 2Zm5.5 7.35-2.75 4.37c-.44.7-1.38.87-2.04.37l-2.19-1.64a.5.5 0 0 0-.6 0l-2.96 2.25c-.4.3-.92-.17-.65-.6l2.75-4.37c.44-.7 1.38-.87 2.04-.37l2.19 1.64a.5.5 0 0 0 .6 0l2.96-2.25c.4-.3.92.17.65.6Z" />
    </svg>
  );
}

const LINK_STYLES: Record<StoreContactLink['kind'], string> = {
  whatsapp: 'bg-[#25D366] hover:opacity-90',
  messenger: 'bg-[#0084FF] hover:opacity-90',
};

export function StoreContactFloat({
  store,
  storeId,
  chatPillVisible,
  bottomInset = 0,
}: {
  store: { name: string; whatsappPhone?: string | null; messengerUsername?: string | null };
  /** Store id for contact-click analytics; absent (e.g. preview data) = no event, never a fabricated one. */
  storeId?: string | null;
  /** The storefront chat FAB is currently rendered (stack the channels above it). */
  chatPillVisible: boolean;
  /** Height of UI already docked at the viewport bottom (the consent banner). */
  bottomInset?: number;
}) {
  const links = buildStoreContactLinks(store);
  if (!links.length) return null;
  const bottom = bottomInset + (chatPillVisible ? 76 : 20);
  return (
    <div className="fixed right-5 z-40 flex flex-col gap-2" style={{ bottom }}>
      {links.map((link) => (
        <a
          key={link.kind}
          href={link.href}
          target="_blank"
          rel="noopener noreferrer"
          onClick={() => {
            if (!storeId) return;
            void trackStorefrontEvent({
              storeId,
              eventType: 'contact_click',
              contact: { channel: link.kind },
            });
          }}
          aria-label={
            link.kind === 'whatsapp'
              ? `Chat with ${store.name} on WhatsApp`
              : `Chat with ${store.name} on Messenger`
          }
          className={`inline-flex h-12 w-12 items-center justify-center rounded-full text-white shadow-xl transition-transform hover:-translate-y-0.5 ${LINK_STYLES[link.kind]}`}
        >
          {link.kind === 'whatsapp' ? (
            <WhatsAppMark className="h-6 w-6" />
          ) : (
            <MessengerMark className="h-6 w-6" />
          )}
        </a>
      ))}
    </div>
  );
}
