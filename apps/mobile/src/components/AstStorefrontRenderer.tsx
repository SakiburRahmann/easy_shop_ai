import React, { useEffect, useState } from 'react';
import {
  Alert,
  Animated,
  Image,
  Linking,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import type { PageBuilderAST, PageSection, ProductDTO } from '@easyshop/shared';
import { parseSizeGuideTable, parseSocialWallLinks, parseSocialWallPosts } from '@easyshop/shared';
import { apiPost } from '../lib/api';
import { COLORS, RADII } from '../lib/theme';
import { pickHeadingTone, pickLabelInk } from '../lib/storefront-contrast';
import { resolveDisplayFontFamilyRn } from '../lib/storefront-typography';
import { useEntrance } from '../lib/motion';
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
    const eyebrowInk = pickLabelInk(palette.accent || COLORS.primarySoft, COLORS.ink, '#FFFFFF');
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
        const heroImg = asStr(p.imageUrl);
        const secondaryTarget = resolveStorefrontSecondaryTarget(ast, products);
        return (
          <View key={section.id} style={[styles.sectionCard, { backgroundColor: bg }]}>
            {heroImg ? (
              <Image source={{ uri: heroImg }} style={styles.heroImg} resizeMode="cover" />
            ) : null}
            <View style={styles.sectionPad}>
              {asStr(p.badge) ? (
                <View style={[styles.eyebrowPill, { backgroundColor: palette.accent || COLORS.primarySoft }]}>
                  <Text style={[styles.eyebrowText, displayType, { color: eyebrowInk }]}>{asStr(p.badge)}</Text>
                </View>
              ) : null}
              <Text style={[styles.heroHeadline, displayType, { color: fg }]}>
                {asStr(p.headline, ast.header.logoText)}
              </Text>
              {asStr(p.subheadline) ? (
                <Text style={[styles.heroSub, { color: palette.muted || COLORS.inkMuted }]}>
                  {asStr(p.subheadline)}
                </Text>
              ) : null}
              <View style={styles.heroBtns}>
                {asStr(p.ctaPrimaryLabel) ? (
                  <TouchableOpacity
                    style={[styles.ctaPrimary, { backgroundColor: palette.primary || COLORS.ink }]}
                    onPress={() => {
                      if (products[0]) onSelectProduct(products[0]);
                    }}
                  >
                    <Text style={[styles.ctaPrimaryText, { color: ctaInk }]}>{asStr(p.ctaPrimaryLabel)}</Text>
                  </TouchableOpacity>
                ) : null}
                {asStr(p.ctaSecondaryLabel) && secondaryTarget.type !== 'none' ? (
                  <TouchableOpacity
                    style={[styles.ctaSecondary, { borderColor: palette.primary || COLORS.ink }]}
                    onPress={() => {
                      if (secondaryTarget.type === 'page') {
                        setActivePageSlug(secondaryTarget.slug);
                      } else if (secondaryTarget.type === 'product') {
                        onSelectProduct(secondaryTarget.product);
                      }
                    }}
                  >
                    <Text style={[styles.ctaSecondaryText, { color: fg }]}>
                      {asStr(p.ctaSecondaryLabel)}
                    </Text>
                  </TouchableOpacity>
                ) : null}
              </View>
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
                            <Text style={styles.quickAddTxt}>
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
                  value={leadName}
                  onChangeText={setLeadName}
                />
                <TextInput
                  style={styles.input}
                  placeholder="Email Address *"
                  keyboardType="email-address"
                  autoCapitalize="none"
                  value={leadEmail}
                  onChangeText={setLeadEmail}
                />
                <TextInput
                  style={styles.input}
                  placeholder="Phone (optional)"
                  value={leadPhone}
                  onChangeText={setLeadPhone}
                />
                <TextInput
                  style={styles.input}
                  placeholder="Subject"
                  value={leadSubject}
                  onChangeText={setLeadSubject}
                />
                <TextInput
                  style={[styles.input, { minHeight: 84, textAlignVertical: 'top' }]}
                  placeholder="How can we help? *"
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
  heroImg: { width: '100%', height: 210 },
  eyebrowPill: {
    alignSelf: 'flex-start',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: RADII.pill,
    marginBottom: 8,
  },
  eyebrowText: { fontSize: 11, fontWeight: '700', color: COLORS.ink },
  eyebrowLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.primary,
    textTransform: 'uppercase',
    marginBottom: 4,
  },
  heroHeadline: { fontSize: 26, fontWeight: '800', letterSpacing: -0.5 },
  heroSub: { fontSize: 14, lineHeight: 20, marginTop: 6 },
  heroBtns: { flexDirection: 'row', gap: 10, marginTop: 14 },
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
