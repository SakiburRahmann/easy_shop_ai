import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Image,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Heart, Scale, Star, Store as StoreIcon, ThumbsDown, ThumbsUp } from 'lucide-react-native';
import {
  resolveUnitPriceCents,
  type ProductDTO,
  type ProductVariantDTO,
  type SizeGuideDTO,
  type StoreDTO,
} from '@easyshop/shared';
import type { MarketplaceStackParamList } from '../navigation/types';
import { apiDelete, apiGet, apiPost } from '../lib/api';
import { trackStoreEvent } from '../lib/analytics';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';
import { buildCustomServiceSlot, formatServiceSlot, todayIsoDate } from '../lib/commerce-helpers';
import { resolveProductGalleryUris } from '../lib/config';
import { COLORS, RADII, formatMoney } from '../lib/theme';
import {
  Badge,
  ErrorView,
  LoadingView,
  PrimaryButton,
  ProductCard,
} from '../components/UIKit';

type Props = NativeStackScreenProps<MarketplaceStackParamList, 'ProductDetail'>;

interface ReviewRow {
  id: string;
  rating: number;
  title: string;
  body: string;
  authorName?: string;
  createdAt: string;
  helpfulCount?: number;
  notHelpfulCount?: number;
  userVote?: 1 | -1 | null;
}

interface QnaRow {
  id: string;
  question: string;
  answer: string | null;
  answeredBy?: string | null;
  status?: string;
}

interface ProductDetailPayload {
  product: ProductDTO;
  store: StoreDTO;
  variants: ProductVariantDTO[];
  reviews: ReviewRow[];
  qna: QnaRow[];
  crossSellProducts: ProductDTO[];
}

/**
 * Size guide modal (migration 2018, mobile parity with web #466): renders the
 * seller-authored chart verbatim — no fabricated measurements, no default
 * chart, and the affordance never renders when the seller authored none.
 */
function SizeGuideModal({
  guide,
  visible,
  onClose,
}: {
  guide: SizeGuideDTO;
  visible: boolean;
  onClose: () => void;
}) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.modalBackdrop}>
        <View style={[styles.modalCard, styles.sizeGuideCard]} accessible accessibilityViewIsModal>
          <View style={styles.sizeGuideHeader}>
            <Text style={styles.sizeGuideTitle} accessibilityRole="header">
              Size guide{guide.unit ? ` (${guide.unit})` : ''}
            </Text>
            <TouchableOpacity
              style={styles.sizeGuideClose}
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel="Close size guide"
            >
              <Text style={styles.sizeGuideCloseText}>✕</Text>
            </TouchableOpacity>
          </View>
          <View style={styles.sizeGuideTable}>
            <View style={[styles.sizeGuideRow, styles.sizeGuideHeadRow]}>
              <Text style={styles.sizeGuideLabelHeadCell}>Size</Text>
              {guide.columns.map((col, ci) => (
                <Text key={`sg-col-${ci}`} style={styles.sizeGuideHeadCell}>
                  {col}
                </Text>
              ))}
            </View>
            {guide.rows.map((row, ri) => (
              <View
                key={`sg-row-${ri}`}
                style={[
                  styles.sizeGuideRow,
                  ri < guide.rows.length - 1 ? styles.sizeGuideRowDivider : null,
                ]}
              >
                <Text style={styles.sizeGuideLabelCell}>{row.label}</Text>
                {row.cells.map((cell, ci) => (
                  <Text key={`sg-cell-${ri}-${ci}`} style={styles.sizeGuideCell}>
                    {cell}
                  </Text>
                ))}
              </View>
            ))}
          </View>
          {guide.note ? <Text style={styles.sizeGuideNote}>{guide.note}</Text> : null}
          <PrimaryButton label="Done" variant="outline" onPress={onClose} />
        </View>
      </View>
    </Modal>
  );
}

export function ProductDetailScreen({ route, navigation }: Props) {
  const { idOrSlug } = route.params;
  const { user, profile } = useAuth();
  const { addItem, wishlistIds, toggleWishlist, compareIds, toggleCompare } = useCart();

  const [detail, setDetail] = useState<ProductDetailPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedVariantId, setSelectedVariantId] = useState<string | null>(null);
  const [selectedSlotIdx, setSelectedSlotIdx] = useState<number>(0);
  const [useCustomSlot, setUseCustomSlot] = useState(false);
  const [customSlotDate, setCustomSlotDate] = useState(todayIsoDate());
  const [customSlotTime, setCustomSlotTime] = useState('10:00');
  const [quantity, setQuantity] = useState(1);
  const [adding, setAdding] = useState(false);

  const [reviewText, setReviewText] = useState('');
  const [reviewRating, setReviewRating] = useState(5);
  const [voteBusyId, setVoteBusyId] = useState<string | null>(null);
  const [questionText, setQuestionText] = useState('');
  const [quoteModal, setQuoteModal] = useState(false);
  const [quoteQty, setQuoteQty] = useState('25');
  const [quoteNotes, setQuoteNotes] = useState('');
  const [sizeGuideOpen, setSizeGuideOpen] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const { data } = await apiGet<ProductDetailPayload>(
        `/products/${encodeURIComponent(idOrSlug)}`
      );
      setDetail(data);
      const defVar = data.variants.find((v) => v.isDefault) || data.variants[0];
      setSelectedVariantId(defVar?.id ?? null);
      // Feeds the seller's traffic analytics and, for signed-in shoppers, the
      // "recently viewed" rail (GET /me/recently-viewed reads product_view rows).
      void trackStoreEvent({
        storeId: data.store.id,
        eventType: 'product_view',
        productId: data.product.id,
        path: `/product/${data.product.slug || idOrSlug}`,
        metadata: { source: 'mobile_pdp', slug: idOrSlug },
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load product');
    } finally {
      setLoading(false);
    }
  }, [idOrSlug]);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading && !detail) return <LoadingView label="Loading product details..." />;
  if (error || !detail) return <ErrorView message={error || 'Product not found'} onRetry={() => void load()} />;

  const { product, store, variants, reviews, qna, crossSellProducts } = detail;
  const sizeGuide = product.sizeGuide ?? null;
  const activeVariant = variants.find((v) => v.id === selectedVariantId) ?? null;
  const unitCents = resolveUnitPriceCents({
    basePriceCents: product.priceCents,
    variantPriceCents: activeVariant?.priceCents ?? null,
    wholesaleTiers: product.wholesaleTiers,
    quantity,
  });

  const activeSlot =
    product.fulfillmentType === 'service'
      ? product.serviceSlots.length > 0 && !useCustomSlot
        ? (() => {
            const preset = product.serviceSlots[selectedSlotIdx] ?? product.serviceSlots[0];
            return preset ? { ...preset, date: preset.date || todayIsoDate(), available: true } : null;
          })()
        : buildCustomServiceSlot({
            date: customSlotDate,
            startTime: customSlotTime,
            durationMins: product.serviceDurationMins ?? 60,
          })
      : null;

  async function handleAddToCart(goToCart = false) {
    if (product.fulfillmentType === 'service' && !activeSlot) {
      Alert.alert(
        'Invalid Booking Time',
        'Enter a valid date (YYYY-MM-DD) and start time (HH:MM, e.g. 14:30) for this service.'
      );
      return;
    }
    setAdding(true);
    try {
      await addItem({
        productId: product.id,
        variantId: activeVariant?.id ?? null,
        quantity,
        serviceSlot: activeSlot,
      });
      if (goToCart) {
        const root = navigation.getParent();
        root?.navigate('CartTab');
      } else {
        Alert.alert('Added to Cart', `${product.title} (x${quantity}) added.`);
      }
    } catch (err) {
      Alert.alert('Cart error', err instanceof Error ? err.message : 'Could not add to cart');
    } finally {
      setAdding(false);
    }
  }

  async function handleSubmitReview() {
    if (!user) {
      Alert.alert('Sign in required', 'Sign in on the Account tab to post a review.');
      return;
    }
    if (!reviewText.trim()) return;
    try {
      await apiPost(`/products/${product.id}/reviews`, {
        rating: reviewRating,
        title: `${reviewRating} star review`,
        body: reviewText.trim(),
      });
      setReviewText('');
      await load();
    } catch (err) {
      Alert.alert('Error', err instanceof Error ? err.message : 'Could not submit review');
    }
  }

  async function handleVoteReview(reviewId: string, desired: 1 | -1) {
    if (!user) {
      Alert.alert('Sign in required', 'Sign in on the Account tab to vote on reviews.');
      return;
    }
    if (voteBusyId || !detail) return;
    const prevReviews = detail.reviews;
    const target = prevReviews.find((r) => r.id === reviewId);
    if (!target) return;
    const prevVote = target.userVote ?? null;
    const nextVote: 1 | -1 | null = prevVote === desired ? null : desired;
    setVoteBusyId(reviewId);
    setDetail({
      ...detail,
      reviews: prevReviews.map((r) => {
        if (r.id !== reviewId) return r;
        let helpful = r.helpfulCount ?? 0;
        let notHelpful = r.notHelpfulCount ?? 0;
        if (prevVote === 1) helpful = Math.max(0, helpful - 1);
        if (prevVote === -1) notHelpful = Math.max(0, notHelpful - 1);
        if (nextVote === 1) helpful += 1;
        if (nextVote === -1) notHelpful += 1;
        return { ...r, helpfulCount: helpful, notHelpfulCount: notHelpful, userVote: nextVote };
      }),
    });
    try {
      if (nextVote === null) {
        await apiDelete(`/products/${product.id}/reviews/${reviewId}/votes`);
      } else {
        await apiPost(`/products/${product.id}/reviews/${reviewId}/votes`, { vote: nextVote });
      }
    } catch (err) {
      setDetail({ ...detail, reviews: prevReviews });
      Alert.alert('Error', err instanceof Error ? err.message : 'Could not update vote');
    } finally {
      setVoteBusyId(null);
    }
  }

  async function handleAskQuestion() {
    if (!user) {
      Alert.alert('Sign in required', 'Sign in on the Account tab to ask a question.');
      return;
    }
    if (questionText.trim().length < 4) return;
    try {
      await apiPost(`/products/${product.id}/qna`, { question: questionText.trim() });
      setQuestionText('');
      await load();
    } catch (err) {
      Alert.alert('Error', err instanceof Error ? err.message : 'Could not post question');
    }
  }

  async function handleSubmitQuote() {
    try {
      await apiPost('/quotes', {
        storeId: store.id,
        productId: product.id,
        customerName: profile?.fullName || 'Shopper',
        customerEmail: profile?.email || user?.email || 'buyer@example.com',
        quantity: Math.max(1, parseInt(quoteQty, 10) || 10),
        notes: quoteNotes.trim(),
      });
      setQuoteModal(false);
      setQuoteNotes('');
      Alert.alert('Quote Requested', `Sent bulk inquiry to ${store.name}.`);
    } catch (err) {
      Alert.alert('Error', err instanceof Error ? err.message : 'Could not submit quote');
    }
  }

  return (
    <View style={styles.screen}>
      <ScrollView contentContainerStyle={{ paddingBottom: 110 }}>
        <ScrollView horizontal pagingEnabled showsHorizontalScrollIndicator={false}>
          {resolveProductGalleryUris(product.images).map((uri, i) => (
            <Image key={i} source={{ uri }} style={styles.heroImg} resizeMode="cover" />
          ))}
        </ScrollView>

        <View style={styles.body}>
          <View style={styles.topRow}>
            <Badge label={product.fulfillmentType} tone="primary" />
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <TouchableOpacity
                style={styles.iconBtn}
                onPress={() => toggleCompare(product.id)}
                accessibilityLabel="Compare product"
              >
                <Scale
                  size={18}
                  color={compareIds.includes(product.id) ? COLORS.primary : COLORS.ink}
                />
              </TouchableOpacity>
              {user && (
                <TouchableOpacity
                  style={styles.iconBtn}
                  onPress={() => void toggleWishlist(product.id)}
                  accessibilityLabel="Save to wishlist"
                >
                  <Heart
                    size={18}
                    color={wishlistIds.includes(product.id) ? COLORS.danger : COLORS.ink}
                    fill={wishlistIds.includes(product.id) ? COLORS.danger : 'transparent'}
                  />
                </TouchableOpacity>
              )}
            </View>
          </View>

          <Text style={styles.title}>{product.title}</Text>
          {product.subtitle ? <Text style={styles.subtitle}>{product.subtitle}</Text> : null}

          <View style={styles.priceRow}>
            <Text style={styles.price}>{formatMoney(unitCents, store.currency)}</Text>
            {product.compareAtPriceCents && product.compareAtPriceCents > unitCents ? (
              <Text style={styles.comparePrice}>
                {formatMoney(product.compareAtPriceCents, store.currency)}
              </Text>
            ) : null}
            <View style={styles.ratingBox}>
              <Star size={14} color="#D97706" fill="#D97706" />
              <Text style={styles.ratingTxt}>
                {product.ratingAvg.toFixed(1)} ({product.ratingCount})
              </Text>
            </View>
          </View>

          <TouchableOpacity
            style={styles.visitStoreBanner}
            onPress={() =>
              navigation.navigate('Storefront', { slug: store.slug, storeId: store.id })
            }
          >
            <View style={styles.storeBadgeIcon}>
              <StoreIcon size={18} color="#FFFFFF" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.visitStoreLabel}>Visit Store: {store.name}</Text>
              <Text style={styles.visitStoreSub}>
                Explore full custom storefront &amp; chat with Store AI
              </Text>
            </View>
            <Text style={styles.visitArrow}>→</Text>
          </TouchableOpacity>

          {variants.length > 0 && (
            <View style={styles.block}>
              <Text style={styles.blockTitle}>Select Option</Text>
              <View style={styles.chipsWrap}>
                {variants.map((v) => {
                  const active = v.id === activeVariant?.id;
                  return (
                    <TouchableOpacity
                      key={v.id}
                      style={[styles.chip, active ? styles.chipActive : null]}
                      onPress={() => setSelectedVariantId(v.id)}
                    >
                      <Text style={[styles.chipText, active ? { color: '#FFFFFF' } : null]}>
                        {v.title} · {formatMoney(v.priceCents, store.currency)}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>
          )}

          {/* Size guide (migration 2018, mobile parity with web #466): the
             affordance lives with the variant picker, renders ONLY the
             seller-authored chart verbatim, and disappears entirely when the
             seller has authored none — the platform never fabricates
             measurements. */}
          {sizeGuide ? (
            <View style={styles.block}>
              <TouchableOpacity
                style={styles.sizeGuideBtn}
                onPress={() => setSizeGuideOpen(true)}
                accessibilityRole="button"
                accessibilityLabel={
                  `Size guide${sizeGuide.unit ? ` (${sizeGuide.unit})` : ''}. ` +
                  'Opens the seller-authored measurements table.'
                }
              >
                <Text style={styles.sizeGuideBtnText}>
                  Size guide{sizeGuide.unit ? ` (${sizeGuide.unit})` : ''}
                </Text>
                <Text style={styles.sizeGuideArrow}>→</Text>
              </TouchableOpacity>
            </View>
          ) : null}

          {product.fulfillmentType === 'service' && (
            <View style={styles.block}>
              <Text style={styles.blockTitle}>
                Book Service Time {product.serviceDurationMins ? `(${product.serviceDurationMins} min)` : ''}
              </Text>
              {product.serviceSlots.length > 0 && (
                <View style={styles.chipsWrap}>
                  {product.serviceSlots.map((slot, i) => {
                    const active = !useCustomSlot && selectedSlotIdx === i;
                    return (
                      <TouchableOpacity
                        key={i}
                        style={[styles.chip, active ? styles.chipActive : null]}
                        onPress={() => {
                          setUseCustomSlot(false);
                          setSelectedSlotIdx(i);
                        }}
                      >
                        <Text style={[styles.chipText, active ? { color: '#FFFFFF' } : null]}>
                          {formatServiceSlot(slot)}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                  <TouchableOpacity
                    style={[styles.chip, useCustomSlot ? styles.chipActive : null]}
                    onPress={() => setUseCustomSlot(true)}
                  >
                    <Text style={[styles.chipText, useCustomSlot ? { color: '#FFFFFF' } : null]}>
                      Custom Date &amp; Time
                    </Text>
                  </TouchableOpacity>
                </View>
              )}
              {(product.serviceSlots.length === 0 || useCustomSlot) && (
                <View style={{ gap: 8, marginTop: 4 }}>
                  <View style={{ flexDirection: 'row', gap: 8 }}>
                    <TextInput
                      style={[styles.input, { flex: 1 }]}
                      placeholder="YYYY-MM-DD"
                      placeholderTextColor={COLORS.inkMuted}
                      value={customSlotDate}
                      onChangeText={setCustomSlotDate}
                      autoCapitalize="none"
                    />
                    <TextInput
                      style={[styles.input, { flex: 1 }]}
                      placeholder="HH:MM (e.g. 14:00)"
                      placeholderTextColor={COLORS.inkMuted}
                      value={customSlotTime}
                      onChangeText={setCustomSlotTime}
                      autoCapitalize="none"
                    />
                  </View>
                  {activeSlot ? (
                    <Text style={styles.muted}>Selected: {formatServiceSlot(activeSlot)}</Text>
                  ) : null}
                </View>
              )}
            </View>
          )}

          {product.wholesaleTiers.length > 0 && (
            <View style={styles.block}>
              <Text style={styles.blockTitle}>Wholesale Tiered Pricing</Text>
              {product.wholesaleTiers.map((t, i) => (
                <View key={i} style={styles.tierRow}>
                  <Text style={styles.tierText}>{t.minQty}+ units</Text>
                  <Text style={styles.tierPrice}>
                    {formatMoney(t.unitPriceCents, store.currency)} / unit
                  </Text>
                </View>
              ))}
              <TouchableOpacity style={styles.quoteBtn} onPress={() => setQuoteModal(true)}>
                <Text style={styles.quoteBtnText}>Request B2B Quote</Text>
              </TouchableOpacity>
            </View>
          )}

          <View style={styles.qtyRow}>
            <Text style={styles.blockTitle}>Quantity</Text>
            <View style={styles.qtyControls}>
              <TouchableOpacity
                style={styles.qtyBtn}
                onPress={() => setQuantity((q) => Math.max(1, q - 1))}
              >
                <Text style={styles.qtyBtnTxt}>−</Text>
              </TouchableOpacity>
              <Text style={styles.qtyVal}>{quantity}</Text>
              <TouchableOpacity style={styles.qtyBtn} onPress={() => setQuantity((q) => q + 1)}>
                <Text style={styles.qtyBtnTxt}>+</Text>
              </TouchableOpacity>
            </View>
          </View>

          <View style={styles.block}>
            <Text style={styles.blockTitle}>Description</Text>
            <Text style={styles.desc}>{product.description}</Text>
          </View>

          {Object.keys(product.specs || {}).length > 0 && (
            <View style={styles.block}>
              <Text style={styles.blockTitle}>Specifications</Text>
              {Object.entries(product.specs).map(([k, v]) => (
                <View key={k} style={styles.specRow}>
                  <Text style={styles.specKey}>{k}</Text>
                  <Text style={styles.specVal}>{v}</Text>
                </View>
              ))}
            </View>
          )}

          <View style={styles.block}>
            <Text style={styles.blockTitle}>Product Q&amp;A ({qna.length})</Text>
            {qna.map((item) => (
              <View key={item.id} style={styles.cardRow}>
                <Text style={styles.bold}>Q: {item.question}</Text>
                {item.answer ? (
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6, marginTop: 4 }}>
                    <Badge label={item.answeredBy === 'ai' ? 'Store AI' : 'Seller'} />
                    <Text style={styles.muted}>{item.answer}</Text>
                  </View>
                ) : (
                  <Text style={styles.muted}>Awaiting seller / Store AI answer</Text>
                )}
              </View>
            ))}
            <View style={{ flexDirection: 'row', gap: 8, marginTop: 6 }}>
              <TextInput
                style={[styles.input, { flex: 1 }]}
                placeholder="Ask a question about this product..."
                placeholderTextColor={COLORS.inkMuted}
                value={questionText}
                onChangeText={setQuestionText}
              />
              <PrimaryButton label="Ask" onPress={() => void handleAskQuestion()} />
            </View>
          </View>

          <View style={styles.block}>
            <Text style={styles.blockTitle}>Customer Reviews ({reviews.length})</Text>
            {reviews.map((r) => {
              const helpful = r.helpfulCount ?? 0;
              const notHelpful = r.notHelpfulCount ?? 0;
              return (
                <View key={r.id} style={styles.cardRow}>
                  <Text style={styles.bold}>
                    {r.rating}/5 {r.title}
                  </Text>
                  <Text style={styles.muted}>{r.body}</Text>
                  {r.authorName ? (
                    <Text style={[styles.muted, { fontSize: 11, marginTop: 2 }]}>
                      {r.authorName} · {r.createdAt.slice(0, 10)}
                    </Text>
                  ) : null}
                  <View style={styles.voteRow}>
                    <TouchableOpacity
                      disabled={voteBusyId === r.id}
                      style={[styles.voteBtn, r.userVote === 1 ? styles.voteBtnActive : null]}
                      onPress={() => void handleVoteReview(r.id, 1)}
                    >
                      <ThumbsUp size={13} color={r.userVote === 1 ? '#FFFFFF' : COLORS.inkMuted} />
                      <Text style={[styles.voteBtnText, r.userVote === 1 ? styles.voteBtnTextActive : null]}>
                        Helpful ({helpful})
                      </Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      disabled={voteBusyId === r.id}
                      style={[styles.voteBtn, r.userVote === -1 ? styles.voteBtnActive : null]}
                      onPress={() => void handleVoteReview(r.id, -1)}
                    >
                      <ThumbsDown size={13} color={r.userVote === -1 ? '#FFFFFF' : COLORS.inkMuted} />
                      <Text style={[styles.voteBtnText, r.userVote === -1 ? styles.voteBtnTextActive : null]}>
                        ({notHelpful})
                      </Text>
                    </TouchableOpacity>
                  </View>
                </View>
              );
            })}
            <View style={{ gap: 8, marginTop: 8 }}>
              <View style={{ flexDirection: 'row', gap: 6 }}>
                {[1, 2, 3, 4, 5].map((star) => (
                  <TouchableOpacity
                    key={star}
                    style={[styles.starChip, reviewRating === star ? styles.chipActive : null]}
                    onPress={() => setReviewRating(star)}
                  >
                    <Text style={{ color: reviewRating === star ? '#FFFFFF' : COLORS.ink }}>
                      {star}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
              <TextInput
                style={styles.input}
                placeholder="Write your review..."
                placeholderTextColor={COLORS.inkMuted}
                value={reviewText}
                onChangeText={setReviewText}
              />
              <PrimaryButton
                label="Post Review"
                variant="outline"
                onPress={() => void handleSubmitReview()}
              />
            </View>
          </View>

          {crossSellProducts.length > 0 && (
            <View style={styles.block}>
              <Text style={styles.blockTitle}>You May Also Like</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 8 }}>
                {crossSellProducts.map((cp) => (
                  <ProductCard
                    key={cp.id}
                    product={cp}
                    compact
                    onPress={() =>
                      navigation.push('ProductDetail', {
                        idOrSlug: cp.slug || cp.id,
                        storeSlug: cp.storeSlug,
                      })
                    }
                  />
                ))}
              </ScrollView>
            </View>
          )}
        </View>
      </ScrollView>

      <View style={styles.stickyFooter}>
        <PrimaryButton
          label="Add to Cart"
          variant="outline"
          loading={adding}
          onPress={() => void handleAddToCart(false)}
          style={{ flex: 1 }}
        />
        <PrimaryButton
          label="Buy Now"
          variant="secondary"
          loading={adding}
          onPress={() => void handleAddToCart(true)}
          style={{ flex: 1 }}
        />
      </View>

      <Modal visible={quoteModal} transparent animationType="fade">
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.blockTitle}>Request Wholesale Quote</Text>
            <TextInput
              style={styles.input}
              placeholder="Quantity"
              placeholderTextColor={COLORS.inkMuted}
              keyboardType="numeric"
              value={quoteQty}
              onChangeText={setQuoteQty}
            />
            <TextInput
              style={[styles.input, { minHeight: 80 }]}
              placeholder="Target price or delivery requirements..."
              placeholderTextColor={COLORS.inkMuted}
              multiline
              value={quoteNotes}
              onChangeText={setQuoteNotes}
            />
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <PrimaryButton
                label="Cancel"
                variant="outline"
                onPress={() => setQuoteModal(false)}
                style={{ flex: 1 }}
              />
              <PrimaryButton
                label="Submit Quote"
                onPress={() => void handleSubmitQuote()}
                style={{ flex: 1 }}
              />
            </View>
          </View>
        </View>
      </Modal>

      {sizeGuide ? (
        <SizeGuideModal
          guide={sizeGuide}
          visible={sizeGuideOpen}
          onClose={() => setSizeGuideOpen(false)}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.bg },
  heroImg: { width: 390, height: 310, backgroundColor: COLORS.surfaceAlt },
  body: { padding: 16, gap: 14 },
  topRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  iconBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { fontSize: 22, fontWeight: '800', color: COLORS.ink },
  subtitle: { fontSize: 14, color: COLORS.inkMuted },
  priceRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  price: { fontSize: 24, fontWeight: '800', color: COLORS.ink },
  comparePrice: { fontSize: 16, color: COLORS.inkMuted, textDecorationLine: 'line-through' },
  ratingBox: { flexDirection: 'row', alignItems: 'center', gap: 4, marginLeft: 'auto' },
  ratingTxt: { fontSize: 13, fontWeight: '600', color: COLORS.inkSoft },
  visitStoreBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.ink,
    borderRadius: RADII.lg,
    padding: 12,
  },
  storeBadgeIcon: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: COLORS.ink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  visitStoreLabel: { fontSize: 14, fontWeight: '700', color: COLORS.ink },
  visitStoreSub: { fontSize: 12, color: COLORS.inkMuted },
  visitArrow: { fontSize: 18, fontWeight: '700', color: COLORS.primary },
  block: {
    backgroundColor: COLORS.surface,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 14,
    gap: 8,
  },
  blockTitle: { fontSize: 15, fontWeight: '700', color: COLORS.ink },
  chipsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: RADII.pill,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.bg,
  },
  chipActive: { backgroundColor: COLORS.ink, borderColor: COLORS.ink },
  chipText: { fontSize: 12, fontWeight: '600', color: COLORS.ink },
  tierRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 4 },
  tierText: { fontSize: 13, color: COLORS.inkSoft },
  tierPrice: { fontSize: 13, fontWeight: '700', color: COLORS.primary },
  quoteBtn: {
    marginTop: 4,
    paddingVertical: 9,
    borderRadius: RADII.md,
    backgroundColor: COLORS.primarySoft,
    alignItems: 'center',
  },
  quoteBtnText: { color: COLORS.primary, fontWeight: '700', fontSize: 13 },
  qtyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: COLORS.surface,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 14,
  },
  qtyControls: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  qtyBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: COLORS.surfaceAlt,
    alignItems: 'center',
    justifyContent: 'center',
  },
  qtyBtnTxt: { fontSize: 18, fontWeight: '700', color: COLORS.ink },
  qtyVal: { fontSize: 16, fontWeight: '700', minWidth: 24, textAlign: 'center' },
  desc: { fontSize: 14, color: COLORS.inkSoft, lineHeight: 21 },
  specRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    borderTopWidth: 1,
    borderColor: COLORS.border,
    paddingTop: 6,
  },
  specKey: { fontSize: 13, color: COLORS.inkMuted },
  specVal: { fontSize: 13, fontWeight: '600', color: COLORS.ink },
  cardRow: {
    padding: 10,
    borderRadius: RADII.md,
    backgroundColor: COLORS.bg,
    gap: 4,
  },
  bold: { fontSize: 13, fontWeight: '700', color: COLORS.ink },
  muted: { fontSize: 13, color: COLORS.inkSoft },
  voteRow: { flexDirection: 'row', gap: 8, marginTop: 6 },
  voteBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surface,
  },
  voteBtnActive: { backgroundColor: COLORS.ink, borderColor: COLORS.ink },
  voteBtnText: { fontSize: 12, fontWeight: '600', color: COLORS.inkMuted },
  voteBtnTextActive: { color: '#FFFFFF' },
  input: {
    backgroundColor: COLORS.bg,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.md,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 14,
    color: COLORS.ink,
  },
  starChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: RADII.pill,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  stickyFooter: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    gap: 10,
    padding: 12,
    paddingBottom: 22,
    backgroundColor: COLORS.surface,
    borderTopWidth: 1,
    borderColor: COLORS.border,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'center',
    padding: 20,
  },
  modalCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADII.xl,
    padding: 18,
    gap: 12,
  },
  sizeGuideCard: { maxHeight: '82%', width: '100%' },
  sizeGuideHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  sizeGuideTitle: { fontSize: 16, fontWeight: '800', color: COLORS.ink, flex: 1 },
  sizeGuideClose: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.surfaceAlt,
  },
  sizeGuideCloseText: { fontSize: 15, color: COLORS.inkMuted },
  sizeGuideBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.md,
    paddingVertical: 10,
    paddingHorizontal: 12,
  },
  sizeGuideBtnText: { fontSize: 14, fontWeight: '700', color: COLORS.ink },
  sizeGuideArrow: { fontSize: 14, color: COLORS.inkMuted },
  sizeGuideTable: {
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.md,
    overflow: 'hidden',
  },
  sizeGuideRow: { flexDirection: 'row', backgroundColor: COLORS.surface },
  sizeGuideHeadRow: { backgroundColor: COLORS.surfaceAlt },
  sizeGuideRowDivider: { borderBottomWidth: 1, borderBottomColor: COLORS.border },
  sizeGuideLabelHeadCell: {
    flex: 1.2,
    padding: 8,
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.ink,
  },
  sizeGuideHeadCell: {
    flex: 1,
    padding: 8,
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.ink,
  },
  sizeGuideLabelCell: {
    flex: 1.2,
    padding: 8,
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.ink,
  },
  sizeGuideCell: { flex: 1, padding: 8, fontSize: 13, color: COLORS.inkSoft },
  sizeGuideNote: { fontSize: 12, color: COLORS.inkMuted },
});
