import React, { useEffect, useRef, useState } from 'react';
import {
  Alert,
  Animated,
  Easing,
  Image,
  Linking,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import * as WebBrowser from 'expo-web-browser';
import type { PageBuilderAST, PageSection, ProductDTO } from '@easyshop/shared';
import { parseSizeGuideTable, parseSocialWallLinks, parseSocialWallPosts } from '@easyshop/shared';
import { apiPost } from '../lib/api';
import { COLORS, RADII } from '../lib/theme';
import { pickHeadingTone, pickLabelInk } from '../lib/storefront-contrast';
import { resolveDisplayFontFamilyRn } from '../lib/storefront-typography';
import { useEntrance, useReduceMotion } from '../lib/motion';
import {
  HERO_KENBURNS,
  HERO_OVERLAY_MIN_HEIGHT,
  HERO_OVERLAY_SCRIM_STOPS,
  resolveHeroVariant,
} from '../lib/hero-variant-logic';
import {
  VIDEO_SHOWCASE_ASPECT,
  VIDEO_SHOWCASE_DEFAULT_TITLE,
  VIDEO_SHOWCASE_FALLBACK_HINT,
  resolveVideoShowcase,
} from '../lib/video-showcase-logic';
import { getVisibleSectionsForPage } from '../lib/navigation-helper';
import {
  canQuickAddProduct,
  findCollectionPreviewProduct,
  resolveStorefrontSecondaryTarget,
} from '../lib/mobile-ux-helpers';
import { PrimaryButton, ProductCard } from './UIKit';

/** Mount-entrance wrapper so each storefront section fades up with a slight stagger. */
function AnimatedSection({ index, children }: { index: number; children: React.ReactNode }) {
  const { style } = useEntrance({ index });
  return (
    <Animated.View
      style={{ opacity: style.opacity, transform: [{ translateY: style.translateY }] }}
    >
      {children}
    </Animated.View>
  );
}

/**
 * Full-bleed overlay hero — RN mirror of the web overlay branch
 * (StorefrontRenderer.tsx `case 'hero'`, isOverlay): image behind the text,
 * 3-stop scrim, white inks, accent-bg primary CTA. Own component because the
 * ken-burns zoom needs hooks and renderSection is a plain function.
 */
function HeroOverlay({
  imageUrl,
  badge,
  headline,
  subheadline,
  primaryLabel,
  secondaryLabel,
  accent,
  accentInk,
  displayType,
  onPrimary,
  onSecondary,
}: {
  imageUrl: string;
  badge: string;
  headline: string;
  subheadline: string;
  primaryLabel: string;
  secondaryLabel: string;
  accent: string;
  accentInk: string;
  displayType: { fontFamily?: string } | null;
  onPrimary: () => void;
  onSecondary: () => void;
}) {
  const reduceMotion = useReduceMotion();
  const zoom = useRef(new Animated.Value(HERO_KENBURNS.scaleFrom)).current;

  // Web parity: `.sb-kenburns` 18s ease-in-out infinite loop, transform-only
  // (never triggers layout), killed under prefers-reduced-motion. Mobile:
  // useNativeDriver transform + the live AccessibilityInfo listener.
  useEffect(() => {
    if (reduceMotion || !imageUrl) return;
    const half = Math.round(HERO_KENBURNS.durationMs / 2);
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(zoom, {
          toValue: HERO_KENBURNS.scaleTo,
          duration: half,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(zoom, {
          toValue: HERO_KENBURNS.scaleFrom,
          duration: half,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [reduceMotion, imageUrl, zoom]);

  return (
    <View style={styles.heroOverlayWrap}>
      {imageUrl ? (
        <Animated.View style={[StyleSheet.absoluteFill, { transform: [{ scale: zoom }] }]}>
          <Image source={{ uri: imageUrl }} style={StyleSheet.absoluteFill} resizeMode="cover" />
        </Animated.View>
      ) : null}
      <LinearGradient
        colors={HERO_OVERLAY_SCRIM_STOPS}
        style={StyleSheet.absoluteFill}
        pointerEvents="none"
      />
      <View style={styles.heroOverlayContent}>
        {badge ? <Text style={[styles.overlayBadge, displayType]}>{badge}</Text> : null}
        <Text style={[styles.overlayHeadline, displayType]}>{headline}</Text>
        {subheadline ? <Text style={styles.overlaySub}>{subheadline}</Text> : null}
        <View style={styles.heroBtns}>
          {primaryLabel ? (
            <TouchableOpacity
              style={[styles.ctaPrimary, { backgroundColor: accent }]}
              onPress={onPrimary}
            >
              <Text style={[styles.ctaPrimaryText, { color: accentInk }]}>{primaryLabel}</Text>
            </TouchableOpacity>
          ) : null}
          {secondaryLabel ? (
            <TouchableOpacity style={styles.overlayCtaSecondary} onPress={onSecondary}>
              <Text style={styles.overlayCtaSecondaryText}>{secondaryLabel}</Text>
            </TouchableOpacity>
          ) : null}
        </View>
      </View>
    </View>
  );
}

interface Props {
  ast: PageBuilderAST;
  storeSlug: string;
  products: ProductDTO[];
  collections: Array<{ id: string; title: string; description?: string; imageUrl?: string | null }>;
  onSelectProduct: (product: ProductDTO) => void;
  onQuickAdd?: (product: ProductDTO) => void;
}

function asStr(v: unknown, fallback = ''): string {
  return typeof v === 'string' ? v : fallback;
}

function asNum(v: unknown, fallback = 8): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
}

export function AstStorefrontRenderer({
  ast,
  storeSlug,
  products,
  collections,
  onSelectProduct,
  onQuickAdd,
}: Props) {
  const displayFontFamily = resolveDisplayFontFamilyRn(ast.theme.typography?.displayFont);
  const [activePageSlug, setActivePageSlug] = useState(ast.pages[0]?.slug || 'home');
  const [openFaqIdx, setOpenFaqIdx] = useState<number | null>(0);
  const [leadName, setLeadName] = useState('');
  const [leadEmail, setLeadEmail] = useState('');
  const [leadPhone, setLeadPhone] = useState('');
  const [leadSubject, setLeadSubject] = useState('');
  const [leadMessage, setLeadMessage] = useState('');
  const [submittingLead, setSubmittingLead] = useState(false);
  const [leadSuccess, setLeadSuccess] = useState<string | null>(null);
  const [newsletterEmail, setNewsletterEmail] = useState('');
  const [submittingNewsletter, setSubmittingNewsletter] = useState(false);
  const [newsletterSuccess, setNewsletterSuccess] = useState<string | null>(null);

  useEffect(() => {
    if (!ast.pages.some((pg) => pg.slug === activePageSlug)) {
      setActivePageSlug(ast.pages[0]?.slug || 'home');
    }
  }, [ast.pages, activePageSlug]);

  const palette = ast.theme.palette;
  // Template DNA typography parity (2026-12-28 wave): web renders each
  // template's displayFont; native maps the DNA class to a bundled family.
  const displayType: { fontFamily?: string } | null = displayFontFamily
    ? { fontFamily: displayFontFamily }
    : null;
  const sections = getVisibleSectionsForPage(ast, activePageSlug);

  async function handleLeadSubmit(successMsg: string) {
    if (!leadName.trim() || !leadEmail.trim() || !leadMessage.trim()) {
      Alert.alert('Missing fields', 'Please enter your name, email, and message.');
      return;
    }
    setSubmittingLead(true);
    try {
      await apiPost(`/stores/${encodeURIComponent(storeSlug)}/leads`, {
        name: leadName.trim(),
        email: leadEmail.trim(),
        phone: leadPhone.trim() || undefined,
        subject: leadSubject.trim() || 'Storefront Inquiry',
        message: leadMessage.trim(),
        sourcePage: activePageSlug,
      });
      setLeadSuccess(successMsg || 'Thank you! Your inquiry has been sent to the store owner.');
      setLeadName('');
      setLeadEmail('');
      setLeadPhone('');
      setLeadSubject('');
      setLeadMessage('');
    } catch (err) {
      Alert.alert('Submission failed', err instanceof Error ? err.message : 'Unable to send inquiry');
    } finally {
      setSubmittingLead(false);
    }
  }

  async function handleNewsletterSubscribe() {
    const clean = newsletterEmail.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) {
      Alert.alert('Invalid email', 'Please enter a valid email address.');
      return;
    }
    setSubmittingNewsletter(true);
    setNewsletterSuccess(null);
    try {
      await apiPost(`/stores/${encodeURIComponent(storeSlug)}/leads`, {
        name: clean.split('@')[0] || 'Subscriber',
        email: clean,
        subject: 'Newsletter Subscription',
        message: 'Subscribed to store newsletter from mobile app.',
        sourcePage: 'newsletter',
      });
      setNewsletterEmail('');
      setNewsletterSuccess('You are subscribed to drops and offers from this store.');
    } catch (err) {
      Alert.alert('Subscription failed', err instanceof Error ? err.message : 'Could not subscribe right now');
    } finally {
      setSubmittingNewsletter(false);
    }
  }

  function renderSection(section: PageSection) {
    const p = section.props as Record<string, unknown>;
    const bg = section.style?.backgroundColor || palette.surface || COLORS.surface;
    const fg = section.style?.textColor || palette.text || COLORS.ink;
    // WCAG AA derived inks: labels sit on merchant-configured colors, so the
    // readable ink is derived per background (web #399 parity). Each site
    // keeps its current preference order so palettes that already pass
    // render byte-identically.
    const ctaInk = pickLabelInk(palette.primary || COLORS.ink, '#FFFFFF', COLORS.ink);
    const headingTone = pickHeadingTone(
      palette.primary || COLORS.primary,
      palette.text || COLORS.ink,
      palette.background || COLORS.bg,
      palette.surface || COLORS.surface
    );
    const bodyInk = palette.muted || COLORS.inkSoft;

    switch (section.type) {
      case 'announcement_bar':
        return (
          <View
            key={section.id}
            style={[
              styles.announcement,
              { backgroundColor: section.style?.backgroundColor || palette.primary || COLORS.ink },
            ]}
          >
            <Text style={[styles.announcementText, displayType, { color: section.style?.textColor || ctaInk }]}>
              {asStr(p.text, 'Welcome to our storefront')}
            </Text>
          </View>
        );

      case 'hero': {
        // Variant parity: the catalog declares split x27 / overlay x13 /
        // centered x7 / minimal x2; the old mobile code ignored
        // section.variant and rendered one fixed stacked layout for all of
        // them. Web reference (StorefrontRenderer.tsx `case 'hero'`):
        // overlay = full-bleed image + scrim + white inks; centered and
        // split/minimal = the same stacked fallback (web has no minimal
        // branch), with centered flipping text/image/CTA alignment.
        const variant = resolveHeroVariant(section.variant);
        const heroImg = asStr(p.imageUrl);
        const secondaryTarget = resolveStorefrontSecondaryTarget(ast, products);

        const onPressPrimary = () => {
          if (products[0]) onSelectProduct(products[0]);
        };
        const onPressSecondary = () => {
          if (secondaryTarget.type === 'page') {
            setActivePageSlug(secondaryTarget.slug);
          } else if (secondaryTarget.type === 'product') {
            onSelectProduct(secondaryTarget.product);
          }
        };
        const showSecondary =
          asStr(p.ctaSecondaryLabel) !== '' && secondaryTarget.type !== 'none';

        if (variant === 'overlay') {
          // Web overlay inks: white headline/sub on the scrim (the scrim IS
          // the AA mechanism — same answer web ships for merchant
          // photography), badge white/80, primary CTA accent bg + AA ink.
          const overlayAccent = palette.accent || COLORS.primary;
          return (
            <HeroOverlay
              imageUrl={heroImg}
              badge={asStr(p.badge)}
              headline={asStr(p.headline, ast.header.logoText)}
              subheadline={asStr(p.subheadline)}
              primaryLabel={asStr(p.ctaPrimaryLabel)}
              secondaryLabel={showSecondary ? asStr(p.ctaSecondaryLabel) : ''}
              accent={overlayAccent}
              accentInk={pickLabelInk(overlayAccent, '#FFFFFF', COLORS.ink)}
              displayType={displayType}
              onPrimary={onPressPrimary}
              onSecondary={onPressSecondary}
            />
          );
        }

        // split | centered | minimal — stacked fallback, web DOM order:
        // badge/headline/sub/CTAs first, 4:3 image below (the old mobile
        // layout put the image on top; web renders the text column before
        // the image column at every width, and centered centers everything).
        const centered = variant === 'centered';
        const badgeText = asStr(p.badge);
        return (
          <View key={section.id} style={[styles.sectionCard, { backgroundColor: bg }]}>
            <View style={[styles.sectionPad, centered ? styles.heroCentered : null]}>
              {badgeText ? (
                // Web split/centered badge: plain uppercase eyebrow in the
                // accent color on the card surface (no pill on web).
                <Text style={[styles.heroEyebrow, displayType, { color: palette.accent || COLORS.primary }]}>
                  {badgeText}
                </Text>
              ) : null}
              <Text style={[styles.heroHeadline, displayType, { color: fg, textAlign: centered ? 'center' : 'left' }]}>
                {asStr(p.headline, ast.header.logoText)}
              </Text>
              {asStr(p.subheadline) ? (
                <Text
                  style={[
                    styles.heroSub,
                    { color: palette.muted || COLORS.inkMuted, textAlign: centered ? 'center' : 'left' },
                  ]}
                >
                  {asStr(p.subheadline)}
                </Text>
              ) : null}
              <View style={[styles.heroBtns, centered ? styles.heroBtnsCentered : null]}>
                {asStr(p.ctaPrimaryLabel) ? (
                  <TouchableOpacity
                    style={[styles.ctaPrimary, { backgroundColor: palette.primary || COLORS.ink }]}
                    onPress={onPressPrimary}
                  >
                    <Text style={[styles.ctaPrimaryText, { color: ctaInk }]}>
                      {asStr(p.ctaPrimaryLabel)}
                    </Text>
                  </TouchableOpacity>
                ) : null}
                {showSecondary ? (
                  <TouchableOpacity
                    style={[styles.ctaSecondary, { borderColor: `${fg}25` }]}
                    onPress={onPressSecondary}
                  >
                    <Text style={[styles.ctaSecondaryText, { color: fg }]}>
                      {asStr(p.ctaSecondaryLabel)}
                    </Text>
                  </TouchableOpacity>
                ) : null}
              </View>
              {heroImg ? (
                <Image
                  source={{ uri: heroImg }}
                  style={styles.heroStackImg}
                  resizeMode="cover"
                />
              ) : null}
            </View>
          </View>
        );
      }

      case 'featured_products': {
        const limit = asNum(p.limit, 8);
        const list = products.slice(0, limit);
        return (
          <View key={section.id} style={[styles.sectionCard, { backgroundColor: bg }]}>
            <View style={styles.sectionPad}>
              <Text style={[styles.secTitle, displayType, { color: fg }]}>{asStr(p.title, 'Featured Products')}</Text>
              {asStr(p.subtitle) ? (
                <Text style={styles.secSub}>{asStr(p.subtitle)}</Text>
              ) : null}
              {list.length === 0 ? (
                <Text style={styles.secSub}>Products coming soon.</Text>
              ) : (
                <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 12 }}>
                  {list.map((prod) => {
                    const quickStatus = canQuickAddProduct(prod);
                    return (
                      <View key={prod.id} style={styles.featuredProdCol}>
                        <ProductCard
                          product={prod}
                          compact
                          onPress={() => onSelectProduct(prod)}
                        />
                        {onQuickAdd ? (
                          <TouchableOpacity
                            style={[
                              styles.quickAddBtn,
                              !quickStatus.allowed && quickStatus.reason !== 'choose_options'
                                ? styles.quickAddDisabled
                                : null,
                            ]}
                            disabled={!quickStatus.allowed && quickStatus.reason !== 'choose_options'}
                            onPress={() => {
                              if (quickStatus.allowed) {
                                onQuickAdd(prod);
                              } else if (quickStatus.reason === 'choose_options') {
                                onSelectProduct(prod);
                              }
                            }}
                          >
                            <Text
                              style={[
                                styles.quickAddTxt,
                                !quickStatus.allowed && quickStatus.reason !== 'choose_options'
                                  ? { color: COLORS.inkMuted }
                                  : null,
                              ]}
                            >
                              {quickStatus.allowed
                                ? '+ Quick Add'
                                : quickStatus.reason === 'choose_options'
                                  ? 'Select Options'
                                  : 'Out of Stock'}
                            </Text>
                          </TouchableOpacity>
                        ) : null}
                      </View>
                    );
                  })}
                </ScrollView>
              )}
            </View>
          </View>
        );
      }

      case 'collections_grid':
        return (
          <View key={section.id} style={[styles.sectionCard, { backgroundColor: bg }]}>
            <View style={styles.sectionPad}>
              <Text style={[styles.secTitle, displayType, { color: fg }]}>{asStr(p.title, 'Collections')}</Text>
              {collections.length === 0 ? (
                <Text style={[styles.secSub, { color: bodyInk }]}>Curated collections available soon.</Text>
              ) : (
                <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 10 }}>
                  {collections.map((c) => (
                    <TouchableOpacity
                      key={c.id}
                      style={styles.collectionCard}
                      activeOpacity={0.85}
                      onPress={() => {
                        const preview = findCollectionPreviewProduct(c.id, c.title, products);
                        if (preview) {
                          onSelectProduct(preview);
                        } else {
                          Alert.alert(c.title, c.description || 'Products in this collection will appear soon.');
                        }
                      }}
                    >
                      {c.imageUrl ? (
                        <Image source={{ uri: c.imageUrl }} style={styles.collectionImg} />
                      ) : null}
                      <Text style={styles.collectionTitle}>{c.title}</Text>
                      {c.description ? (
                        <Text style={styles.secSub} numberOfLines={2}>
                          {c.description}
                        </Text>
                      ) : null}
                    </TouchableOpacity>
                  ))}
                </ScrollView>
              )}
            </View>
          </View>
        );

      case 'editorial_story':
        return (
          <View key={section.id} style={[styles.sectionCard, { backgroundColor: bg }]}>
            {asStr(p.imageUrl) ? (
              <Image source={{ uri: asStr(p.imageUrl) }} style={styles.storyImg} resizeMode="cover" />
            ) : null}
            <View style={styles.sectionPad}>
              {asStr(p.eyebrow) ? <Text style={[styles.eyebrowLabel, { color: fg }]}>{asStr(p.eyebrow)}</Text> : null}
              <Text style={[styles.secTitle, displayType, { color: fg }]}>{asStr(p.title, 'Our Story')}</Text>
              <Text style={[styles.bodyText, { color: bodyInk }]}>{asStr(p.body)}</Text>
            </View>
          </View>
        );

      case 'faq_accordion': {
        const items = Array.isArray(p.items)
          ? (p.items as Array<{ question?: string; answer?: string }>)
          : [];
        return (
          <View key={section.id} style={[styles.sectionCard, { backgroundColor: bg }]}>
            <View style={styles.sectionPad}>
              <Text style={[styles.secTitle, displayType, { color: fg }]}>
                {asStr(p.title, 'Frequently Asked Questions')}
              </Text>
              <View style={{ marginTop: 10, gap: 8 }}>
                {items.map((item, idx) => (
                  <TouchableOpacity
                    key={idx}
                    style={styles.faqItem}
                    onPress={() => setOpenFaqIdx(openFaqIdx === idx ? null : idx)}
                  >
                    <Text style={styles.faqQ}>{item.question}</Text>
                    {openFaqIdx === idx ? <Text style={styles.faqA}>{item.answer}</Text> : null}
                  </TouchableOpacity>
                ))}
              </View>
            </View>
          </View>
        );
      }

      case 'lead_contact_form':
        return (
          <View key={section.id} style={[styles.sectionCard, { backgroundColor: bg }]}>
            <View style={styles.sectionPad}>
              <Text style={[styles.secTitle, displayType, { color: fg }]}>{asStr(p.title, 'Contact Store')}</Text>
              {asStr(p.subtitle) ? <Text style={[styles.secSub, { color: bodyInk }]}>{asStr(p.subtitle)}</Text> : null}
              {leadSuccess ? (
                <View style={styles.successBox}>
                  <Text style={styles.successText}>{leadSuccess}</Text>
                </View>
              ) : null}
              <View style={{ gap: 10, marginTop: 12 }}>
                <TextInput
                  style={styles.input}
                  placeholder="Your Name *"
                  placeholderTextColor={COLORS.inkMuted}
                  value={leadName}
                  onChangeText={setLeadName}
                />
                <TextInput
                  style={styles.input}
                  placeholder="Email Address *"
                  placeholderTextColor={COLORS.inkMuted}
                  keyboardType="email-address"
                  autoCapitalize="none"
                  value={leadEmail}
                  onChangeText={setLeadEmail}
                />
                <TextInput
                  style={styles.input}
                  placeholder="Phone (optional)"
                  placeholderTextColor={COLORS.inkMuted}
                  value={leadPhone}
                  onChangeText={setLeadPhone}
                />
                <TextInput
                  style={styles.input}
                  placeholder="Subject"
                  placeholderTextColor={COLORS.inkMuted}
                  value={leadSubject}
                  onChangeText={setLeadSubject}
                />
                <TextInput
                  style={[styles.input, { minHeight: 84, textAlignVertical: 'top' }]}
                  placeholder="How can we help? *"
                  placeholderTextColor={COLORS.inkMuted}
                  multiline
                  value={leadMessage}
                  onChangeText={setLeadMessage}
                />
                <PrimaryButton
                  label={asStr(p.submitLabel, 'Send Inquiry')}
                  loading={submittingLead}
                  onPress={() => void handleLeadSubmit(asStr(p.successMessage))}
                />
              </View>
            </View>
          </View>
        );

      case 'testimonials': {
        const quotes = Array.isArray(p.items)
          ? (p.items as Array<{ quote?: string; author?: string; role?: string }>)
          : [];
        return (
          <View key={section.id} style={[styles.sectionCard, { backgroundColor: bg }]}>
            <View style={styles.sectionPad}>
              <Text style={[styles.secTitle, displayType, { color: fg }]}>{asStr(p.title, 'Customer Stories')}</Text>
              <View style={{ gap: 10, marginTop: 10 }}>
                {quotes.map((q, i) => (
                  <View key={i} style={styles.quoteCard}>
                    <Text style={styles.bodyText}>&ldquo;{q.quote}&rdquo;</Text>
                    <Text style={styles.secSub}>
                      — {q.author} {q.role ? `(${q.role})` : ''}
                    </Text>
                  </View>
                ))}
              </View>
            </View>
          </View>
        );
      }

      case 'stats_proof': {
        const stats = Array.isArray(p.items)
          ? (p.items as Array<{ value?: string; label?: string }>)
          : [];
        return (
          <View key={section.id} style={[styles.sectionCard, { backgroundColor: bg }]}>
            <View style={[styles.sectionPad, styles.statsRow]}>
              {stats.map((st, idx) => (
                <View key={idx} style={styles.statBox}>
                  <Text style={[styles.statVal, displayType, { color: headingTone }]}>
                    {st.value}
                  </Text>
                  <Text style={[styles.secSub, { color: bodyInk }]}>{st.label}</Text>
                </View>
              ))}
            </View>
          </View>
        );
      }

      case 'image_gallery': {
        const imgs = Array.isArray(p.images) ? (p.images as string[]) : [];
        return (
          <View key={section.id} style={[styles.sectionCard, { backgroundColor: bg }]}>
            <View style={styles.sectionPad}>
              {asStr(p.title) ? <Text style={[styles.secTitle, displayType, { color: fg }]}>{asStr(p.title)}</Text> : null}
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 10 }}>
                {imgs.map((uri, idx) => (
                  <Image key={idx} source={{ uri }} style={styles.galleryImg} resizeMode="cover" />
                ))}
              </ScrollView>
            </View>
          </View>
        );
      }

      case 'newsletter_banner':
        return (
          <View key={section.id} style={[styles.sectionCard, { backgroundColor: COLORS.surfaceAlt }]}>
            <View style={styles.sectionPad}>
              <Text style={[styles.secTitle, displayType, { color: COLORS.ink }]}>{asStr(p.title, 'Join Our List')}</Text>
              <Text style={styles.secSub}>{asStr(p.subtitle, 'Get early access to drops and offers.')}</Text>
              {newsletterSuccess ? (
                <View style={styles.successBox}>
                  <Text style={styles.successText}>{newsletterSuccess}</Text>
                </View>
              ) : null}
              <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
                <TextInput
                  style={[styles.input, { flex: 1 }]}
                  placeholder="you@example.com"
                  placeholderTextColor={COLORS.inkMuted}
                  keyboardType="email-address"
                  autoCapitalize="none"
                  value={newsletterEmail}
                  onChangeText={setNewsletterEmail}
                />
                <PrimaryButton
                  label="Join"
                  loading={submittingNewsletter}
                  onPress={() => void handleNewsletterSubscribe()}
                />
              </View>
            </View>
          </View>
        );

      case 'service_booking_cta':
      case 'countdown_promo': {
        const promoCode = asStr(p.promoCode);
        const serviceProduct = products.find((prod) => prod.fulfillmentType === 'service') ?? products[0];
        return (
          <TouchableOpacity
            key={section.id}
            activeOpacity={0.9}
            style={[
              styles.sectionCard,
              { backgroundColor: section.style?.backgroundColor || palette.primary || COLORS.ink },
            ]}
            onPress={() => {
              if (section.type === 'service_booking_cta' && serviceProduct) {
                onSelectProduct(serviceProduct);
                return;
              }
              if (promoCode) {
                Alert.alert(
                  'Store Promo Code',
                  `Apply code "${promoCode}" at checkout in your Shopping Cart.`,
                  products[0]
                    ? [
                        { text: 'OK', style: 'cancel' },
                        { text: 'Shop Item', onPress: () => onSelectProduct(products[0]!) },
                      ]
                    : [{ text: 'OK' }],
                );
                return;
              }
              if (products[0]) onSelectProduct(products[0]);
            }}
          >
            <View style={styles.sectionPad}>
              <Text style={[styles.secTitle, displayType, { color: ctaInk }]}>
                {asStr(p.title, 'Book or Claim Offer')}
              </Text>
              <Text style={{ color: ctaInk, marginTop: 4 }}>
                {asStr(p.subtitle, promoCode ? `Use code ${promoCode}` : 'Tap to explore')}
              </Text>
            </View>
          </TouchableOpacity>
        );
      }

      case 'size_guide': {
        // Size-guide section: same canonical
        // parser as the web renderer — caps and honesty live in @easyshop/shared.
        // Empty/malformed table renders title + note only, never a fake grid.
        const table = parseSizeGuideTable(p.table);
        const note = asStr(p.note);
        const unit = asStr(p.unit).trim();
        return (
          <View key={section.id} style={[styles.sectionCard, { backgroundColor: bg }]}>
            <View style={styles.sectionPad}>
              <Text style={[styles.secTitle, displayType, { color: fg }]}>
                {asStr(p.title, 'Size Guide')}
              </Text>
              {asStr(p.subtitle) ? (
                <Text style={[styles.secSub, { color: bodyInk, marginTop: 4 }]}>{asStr(p.subtitle)}</Text>
              ) : null}
              {table ? (
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  style={{ marginTop: 10 }}
                >
                  <View>
                    <View style={[styles.sgRow, styles.sgHeadRow]}>
                      {table.header.map((cell, i) => (
                        <Text
                          key={`h${i}`}
                          style={[styles.sgHeadCell, { color: fg }]}
                          numberOfLines={1}
                        >
                          {unit && i > 0 ? `${cell} (${unit})` : cell}
                        </Text>
                      ))}
                    </View>
                    {table.rows.map((row, r) => (
                      <View key={`r${r}`} style={styles.sgRow}>
                        {row.map((cell, c) => (
                          <Text
                            key={`c${c}`}
                            style={[styles.sgCell, { color: bodyInk }, c === 0 ? styles.sgCellFirst : null]}
                            numberOfLines={1}
                          >
                            {cell}
                          </Text>
                        ))}
                      </View>
                    ))}
                  </View>
                </ScrollView>
              ) : null}
              {note ? (
                <Text style={[styles.bodyText, { color: bodyInk, marginTop: 8 }]}>{note}</Text>
              ) : null}
            </View>
          </View>
        );
      }

      case 'social_wall': {
        // Social/UGC rail section: same
        // canonical parser as the web renderer — caps and honesty live in
        // @easyshop/shared. An empty wall renders header + real profile rail
        // only, never fabricated tiles or handles.
        const wallPosts = parseSocialWallPosts(p.posts);
        const wallLinks = parseSocialWallLinks(p.links);
        return (
          <View key={section.id} style={[styles.sectionCard, { backgroundColor: bg }]}>
            <View style={styles.sectionPad}>
              <Text style={[styles.secTitle, displayType, { color: fg }]}>
                {asStr(p.title, 'From the Community')}
              </Text>
              {asStr(p.subtitle) ? (
                <Text style={[styles.secSub, { color: bodyInk, marginTop: 4 }]}>{asStr(p.subtitle)}</Text>
              ) : null}
              {wallPosts.length > 0 ? (
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  style={{ marginTop: 10 }}
                >
                  <View style={{ flexDirection: 'row' }}>
                    {wallPosts.map((post, i) => (
                      <View key={`${post.image}-${i}`} style={{ width: 180, marginRight: 10 }}>
                        <Image
                          source={{ uri: post.image }}
                          style={{
                            width: 180,
                            height: i % 3 === 1 ? 200 : 160,
                            borderRadius: RADII.md,
                          }}
                          resizeMode="cover"
                        />
                        {post.caption ? (
                          <Text
                            numberOfLines={2}
                            style={{ marginTop: 6, fontSize: 12, color: bodyInk }}
                          >
                            {post.caption}
                          </Text>
                        ) : null}
                        {post.credit ? (
                          <Text
                            numberOfLines={1}
                            style={{ marginTop: 2, fontSize: 11, color: COLORS.inkMuted }}
                          >
                            {post.credit}
                          </Text>
                        ) : null}
                      </View>
                    ))}
                  </View>
                </ScrollView>
              ) : null}
              {wallLinks.length > 0 ? (
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 }}>
                  {wallLinks.map((link) => (
                    <TouchableOpacity
                      key={link.href}
                      onPress={() => void Linking.openURL(link.href)}
                      style={{
                        borderWidth: StyleSheet.hairlineWidth,
                        borderColor: COLORS.inkMuted,
                        borderRadius: RADII.md,
                        paddingHorizontal: 10,
                        paddingVertical: 6,
                      }}
                    >
                      <Text style={{ fontSize: 12, color: fg }}>{link.label}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
              ) : null}
            </View>
          </View>
        );
      }

      case 'video_showcase': {
        // Native mirror of web `case 'video_showcase'` (film-led template
        // DNA: kinetic_mosaic opens pages with it, story-led replaces its
        // trust rail with it). Same header block, then a 16:9 film frame.
        // Web embeds the film inline via iframe; the app runs no in-process
        // player, so a resolved film opens its canonical watch URL in the
        // in-app browser (expo-web-browser — already a dependency, no new
        // native module). Unresolved input renders web's exact fallback
        // state: play glyph + inspector hint, never a fabricated player.
        const film = resolveVideoShowcase(p.videoUrl);
        const filmFrameBorder = /^#[0-9a-fA-F]{6}$/.test(fg)
          ? `${fg}14`
          : 'rgba(0,0,0,0.08)';
        return (
          <View key={section.id} style={[styles.sectionCard, { backgroundColor: bg }]}>
            <View style={styles.sectionPad}>
              {asStr(p.eyebrow) ? (
                <Text style={[styles.eyebrowLabel, { color: palette.accent || COLORS.primary }]}>
                  {asStr(p.eyebrow)}
                </Text>
              ) : null}
              <Text style={[styles.secTitle, displayType, { color: fg }]}>
                {asStr(p.title, VIDEO_SHOWCASE_DEFAULT_TITLE)}
              </Text>
              {asStr(p.subtitle) ? (
                <Text style={[styles.secSub, { color: bodyInk, marginTop: 4 }]}>
                  {asStr(p.subtitle)}
                </Text>
              ) : null}
              {film ? (
                <TouchableOpacity
                  style={[styles.filmFrame, { borderColor: filmFrameBorder }]}
                  activeOpacity={0.85}
                  accessibilityRole="button"
                  accessibilityLabel={`Play film: ${asStr(p.title, 'Store film')}`}
                  onPress={() => {
                    void WebBrowser.openBrowserAsync(film.watchUrl);
                  }}
                >
                  <View style={styles.filmGlyphRing}>
                    <View style={styles.filmPlayTri} />
                  </View>
                  <Text style={styles.filmHost}>
                    {film.kind === 'youtube' ? 'Watch on YouTube' : 'Watch on Vimeo'}
                  </Text>
                </TouchableOpacity>
              ) : (
                <View style={[styles.filmFrame, { borderColor: filmFrameBorder }]}>
                  <View style={styles.filmGlyphRing}>
                    <View style={styles.filmPlayTri} />
                  </View>
                  <Text style={styles.filmHint}>{VIDEO_SHOWCASE_FALLBACK_HINT}</Text>
                </View>
              )}
            </View>
          </View>
        );
      }

      case 'rich_text':
      default: {
        const paragraphs = Array.isArray(p.paragraphs) ? (p.paragraphs as string[]) : [];
        return (
          <View key={section.id} style={[styles.sectionCard, { backgroundColor: bg }]}>
            <View style={styles.sectionPad}>
              <Text style={[styles.secTitle, displayType, { color: fg }]}>{asStr(p.title, 'Details')}</Text>
              {paragraphs.map((para, i) => (
                <Text key={i} style={[styles.bodyText, { color: bodyInk, marginTop: 8 }]}>
                  {para}
                </Text>
              ))}
              {asStr(p.body) ? <Text style={[styles.bodyText, { color: bodyInk, marginTop: 8 }]}>{asStr(p.body)}</Text> : null}
            </View>
          </View>
        );
      }
    }
  }

  return (
    <View style={{ gap: 14 }}>
      {ast.pages.length > 1 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.pageTabs}>
          {ast.pages.map((pg) => {
            const active = pg.slug === activePageSlug;
            return (
              <TouchableOpacity
                key={pg.slug}
                style={[styles.pageTab, active ? styles.pageTabActive : null]}
                onPress={() => setActivePageSlug(pg.slug)}
              >
                <Text style={[styles.pageTabText, active ? { color: '#FFFFFF' } : null]}>{pg.title}</Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      )}

      {sections.map((section, sectionIndex) => (
        <AnimatedSection key={section.id} index={sectionIndex}>
          {renderSection(section)}
        </AnimatedSection>
      ))}

      {ast.footer.copyrightText ? (
        <Text style={styles.footerText}>{ast.footer.copyrightText}</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  pageTabs: { gap: 8, paddingVertical: 4 },
  pageTab: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  pageTabActive: { backgroundColor: COLORS.ink, borderColor: COLORS.ink },
  pageTabText: { fontSize: 13, fontWeight: '600', color: COLORS.ink },
  announcement: { paddingVertical: 10, paddingHorizontal: 14, borderRadius: RADII.md },
  announcementText: { fontSize: 12, fontWeight: '700', textAlign: 'center' },
  sectionCard: {
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    overflow: 'hidden',
  },
  sectionPad: { padding: 16 },
  heroEyebrow: {
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 2,
    marginBottom: 8,
  },
  heroHeadline: { fontSize: 26, fontWeight: '800', letterSpacing: -0.5 },
  heroSub: { fontSize: 14, lineHeight: 20, marginTop: 6 },
  heroBtns: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 14 },
  heroBtnsCentered: { justifyContent: 'center' },
  heroCentered: { alignItems: 'center' },
  heroStackImg: {
    width: '100%',
    aspectRatio: 4 / 3,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surfaceAlt,
    marginTop: 16,
  },
  heroOverlayWrap: {
    height: HERO_OVERLAY_MIN_HEIGHT,
    justifyContent: 'center',
    overflow: 'hidden',
    backgroundColor: COLORS.ink,
  },
  heroOverlayContent: { paddingHorizontal: 16, paddingVertical: 24 },
  overlayBadge: {
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 2,
    color: 'rgba(255,255,255,0.8)',
    marginBottom: 12,
  },
  overlayHeadline: {
    fontSize: 30,
    fontWeight: '800',
    letterSpacing: -0.5,
    lineHeight: 36,
    color: '#FFFFFF',
  },
  overlaySub: {
    fontSize: 14,
    lineHeight: 20,
    marginTop: 8,
    color: 'rgba(255,255,255,0.85)',
  },
  overlayCtaSecondary: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.4)',
    backgroundColor: 'rgba(255,255,255,0.1)',
  },
  overlayCtaSecondaryText: { fontWeight: '700', fontSize: 13, color: '#FFFFFF' },
  eyebrowLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.primary,
    textTransform: 'uppercase',
    marginBottom: 4,
  },
  filmFrame: {
    marginTop: 12,
    aspectRatio: VIDEO_SHOWCASE_ASPECT,
    borderRadius: RADII.md,
    borderWidth: StyleSheet.hairlineWidth,
    backgroundColor: 'rgba(0,0,0,0.05)',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  filmGlyphRing: {
    width: 64,
    height: 64,
    borderRadius: 32,
    borderWidth: 2,
    borderColor: COLORS.accent,
    backgroundColor: 'rgba(255,255,255,0.85)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  filmPlayTri: {
    borderLeftWidth: 18,
    borderTopWidth: 11,
    borderBottomWidth: 11,
    borderLeftColor: COLORS.accent,
    borderTopColor: 'transparent',
    borderBottomColor: 'transparent',
    marginLeft: 4,
  },
  filmHost: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.inkSoft,
  },
  filmHint: {
    fontSize: 12,
    color: COLORS.inkSoft,
    textAlign: 'center',
    maxWidth: 260,
  },
  ctaPrimary: { paddingHorizontal: 16, paddingVertical: 10, borderRadius: RADII.md },
  ctaPrimaryText: { color: '#FFFFFF', fontWeight: '700', fontSize: 13 },
  ctaSecondary: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: RADII.md,
    borderWidth: 1,
  },
  ctaSecondaryText: { fontWeight: '700', fontSize: 13 },
  secTitle: { fontSize: 18, fontWeight: '700' },
  secSub: { fontSize: 13, color: COLORS.inkMuted, marginTop: 2 },
  sgRow: { flexDirection: 'row' },
  sgHeadRow: {
    backgroundColor: 'rgba(0,0,0,0.04)',
    borderRadius: RADII.sm,
  },
  sgHeadCell: {
    width: 88,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 12,
    fontWeight: '700',
  },
  sgCell: {
    width: 88,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 13,
  },
  sgCellFirst: { fontWeight: '700' },
  featuredProdCol: { marginRight: 10, gap: 6 },
  quickAddBtn: {
    backgroundColor: COLORS.ink,
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: RADII.md,
    alignItems: 'center',
  },
  quickAddDisabled: {
    backgroundColor: COLORS.border,
  },
  quickAddTxt: { color: '#FFFFFF', fontSize: 12, fontWeight: '700' },
  bodyText: { fontSize: 14, color: COLORS.inkSoft, lineHeight: 21 },
  storyImg: { width: '100%', height: 170 },
  collectionCard: {
    width: 170,
    marginRight: 10,
    backgroundColor: COLORS.bg,
    borderRadius: RADII.md,
    padding: 10,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  collectionImg: { width: '100%', height: 95, borderRadius: RADII.sm, marginBottom: 8 },
  collectionTitle: { fontSize: 14, fontWeight: '700', color: COLORS.ink },
  faqItem: {
    padding: 12,
    borderRadius: RADII.md,
    backgroundColor: COLORS.bg,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  faqQ: { fontSize: 14, fontWeight: '700', color: COLORS.ink },
  faqA: { fontSize: 13, color: COLORS.inkSoft, marginTop: 6, lineHeight: 19 },
  input: {
    backgroundColor: COLORS.bg,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: COLORS.ink,
  },
  successBox: {
    marginTop: 10,
    padding: 12,
    borderRadius: RADII.md,
    backgroundColor: COLORS.successSoft,
  },
  successText: { color: COLORS.success, fontSize: 13, fontWeight: '600' },
  quoteCard: {
    padding: 12,
    borderRadius: RADII.md,
    backgroundColor: COLORS.bg,
    gap: 6,
  },
  statsRow: { flexDirection: 'row', justifyContent: 'space-around', flexWrap: 'wrap', gap: 12 },
  statBox: { alignItems: 'center', minWidth: 90 },
  statVal: { fontSize: 22, fontWeight: '800' },
  galleryImg: { width: 180, height: 130, borderRadius: RADII.md, marginRight: 10 },
  footerText: { textAlign: 'center', fontSize: 12, color: COLORS.inkMuted, marginVertical: 12 },
});
