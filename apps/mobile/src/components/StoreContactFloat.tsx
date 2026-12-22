import React from 'react';
import { Alert, Linking, StyleSheet, TouchableOpacity, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { CONTACT_CHANNEL_COLORS, ON_BRAND_MARK } from '../lib/theme';
import { buildStoreContactLinks, type StoreContactLink } from '../lib/store-contact-links';
import { trackStoreEvent } from '../lib/analytics';

/**
 * Floating off-platform contact channels for the native storefront — the
 * React Native counterpart of the web `StoreContactFloat` (PR #485). This
 * closes the OWNER-BIZSITE-PARITY residual "mobile storefront render parity
 * for the contact float": a store that configures WhatsApp/Messenger now
 * renders the same floating buttons on the native storefront as on the web
 * one, stacked above the Store AI chat FAB exactly like the web float stacks
 * above the chat pill.
 *
 * Honesty rule: buildStoreContactLinks returns [] for unset/invalid channels
 * and this component returns null — the platform NEVER fabricates a contact
 * method the seller did not configure (same anti-slop class as #463/#471).
 *
 * Both targets are plain https URLs, so Linking.openURL hands them to the OS
 * (native app when installed, browser otherwise) — no canOpenURL, no
 * LSApplicationQueriesSchemes allowlist. The tap is measured as the explicit
 * contact_click event (#509) with its typed channel, never a chat_start
 * masquerade; absent storeId emits nothing, never a fabricated event.
 */

/** Brand-true contact marks (lucide ships no vendor logos): the same inline
 * SVG paths the web float uses, rendered through react-native-svg which is
 * already a dependency — no new packages, no CSS gradients. */
function WhatsAppMark() {
  return (
    <Svg viewBox="0 0 24 24" width={22} height={22} fill={ON_BRAND_MARK} aria-hidden>
      <Path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.45 1.32 4.95L2 22l5.25-1.38a9.9 9.9 0 0 0 4.79 1.22h.01c5.46 0 9.9-4.45 9.9-9.91 0-2.65-1.03-5.14-2.9-7.01A9.82 9.82 0 0 0 12.04 2Zm0 18.13h-.01a8.2 8.2 0 0 1-4.19-1.15l-.3-.18-3.12.82.83-3.04-.2-.31a8.2 8.2 0 0 1-1.26-4.38c0-4.54 3.7-8.24 8.25-8.24a8.2 8.2 0 0 1 5.83 2.42 8.19 8.19 0 0 1 2.41 5.84c0 4.54-3.7 8.22-8.24 8.22Zm4.52-6.16c-.25-.12-1.47-.72-1.69-.81-.23-.08-.39-.12-.56.13-.16.25-.64.81-.78.97-.15.17-.29.19-.54.06-.25-.12-1.05-.39-2-1.23-.74-.66-1.23-1.47-1.38-1.72-.14-.25-.01-.39.11-.51.11-.11.25-.29.37-.43.12-.15.16-.25.25-.41.08-.17.04-.31-.02-.43-.06-.12-.56-1.34-.76-1.84-.2-.48-.41-.42-.56-.43h-.48c-.17 0-.43.06-.66.31-.22.25-.86.85-.86 2.07 0 1.22.89 2.4 1.01 2.56.12.17 1.75 2.67 4.23 3.74.59.26 1.05.41 1.41.52.59.19 1.13.16 1.56.1.48-.07 1.47-.6 1.67-1.18.21-.58.21-1.08.15-1.18-.07-.11-.23-.17-.48-.29Z" />
    </Svg>
  );
}

function MessengerMark() {
  return (
    <Svg viewBox="0 0 24 24" width={22} height={22} fill={ON_BRAND_MARK} aria-hidden>
      <Path d="M12 2C6.36 2 2 6.13 2 11.7c0 2.91 1.19 5.44 3.14 7.17.16.15.26.35.27.57l.05 1.78c.02.57.61.94 1.13.71l1.98-.87c.17-.08.37-.09.55-.04 1.03.28 2.13.43 3.28.43 5.64 0 10-4.13 10-9.7S17.64 2 12 2Zm5.5 7.35-2.75 4.37c-.44.7-1.38.87-2.04.37l-2.19-1.64a.5.5 0 0 0-.6 0l-2.96 2.25c-.4.3-.92-.17-.65-.6l2.75-4.37c.44-.7 1.38-.87 2.04-.37l2.19 1.64a.5.5 0 0 0 .6 0l2.96-2.25c.4-.3.92.17.65.6Z" />
    </Svg>
  );
}

const LINK_BG: Record<StoreContactLink['kind'], string> = CONTACT_CHANNEL_COLORS;

/** Vertical offset that stacks the channels above the chat FAB (FAB bottom
 * 18 + its ~46px pill height + an 8px gap — the web float's bottom-[4.75rem]
 * rule in native units). */
const CHAT_FAB_STACK_OFFSET = 72;
const FLOAT_EDGE = 18;

export function StoreContactFloat({
  store,
  storeId,
  chatFabVisible,
}: {
  store: { name: string; whatsappPhone?: string | null; messengerUsername?: string | null };
  /** Store id for contact-click analytics; absent (e.g. preview data) = no event, never a fabricated one. */
  storeId?: string | null;
  /** The storefront chat FAB is currently rendered (stack the channels above it). */
  chatFabVisible?: boolean;
}) {
  const links = buildStoreContactLinks(store);
  if (!links.length) return null;

  function handlePress(link: StoreContactLink) {
    if (storeId) {
      void trackStoreEvent({ storeId, eventType: 'contact_click', contact: { channel: link.kind } });
    }
    Linking.openURL(link.href).catch(() => {
      // The OS found no handler (exceedingly rare for https). Tell the user
      // instead of failing silently — a tap that does nothing reads as a bug.
      Alert.alert('Unable to open', 'No app or browser is available to open this link.');
    });
  }

  return (
    <View
      pointerEvents="box-none"
      style={[styles.stack, { bottom: chatFabVisible ? CHAT_FAB_STACK_OFFSET : FLOAT_EDGE }]}
    >
      {links.map((link) => (
        <TouchableOpacity
          key={link.kind}
          style={[styles.floatBtn, { backgroundColor: LINK_BG[link.kind] }]}
          onPress={() => handlePress(link)}
          accessibilityRole="button"
          accessibilityLabel={
            link.kind === 'whatsapp'
              ? `Chat with ${store.name} on WhatsApp`
              : `Chat with ${store.name} on Messenger`
          }
        >
          {link.kind === 'whatsapp' ? <WhatsAppMark /> : <MessengerMark />}
        </TouchableOpacity>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  stack: {
    position: 'absolute',
    right: FLOAT_EDGE,
    alignItems: 'center',
    gap: 8,
  },
  floatBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 4,
  },
});
