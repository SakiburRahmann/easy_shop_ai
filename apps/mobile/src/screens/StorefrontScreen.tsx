import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Alert,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { MessageCircle } from 'lucide-react-native';
import {
  createDefaultAst,
  type PageBuilderAST,
  type ProductDTO,
  type StoreDTO,
} from '@easyshop/shared';
import type { MarketplaceStackParamList } from '../navigation/types';
import { apiGet, apiPost } from '../lib/api';
import { pickMobileStoreContents, type MobileStoreContentCard } from '../lib/commerce-helpers';
import { trackStoreEvent } from '../lib/analytics';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';
import { COLORS, RADII } from '../lib/theme';
import { AstStorefrontRenderer } from '../components/AstStorefrontRenderer';
import { StoreChatModal } from '../components/StoreChatModal';
import { StoreContactFloat } from '../components/StoreContactFloat';
import { ErrorView, LoadingView, PrimaryButton } from '../components/UIKit';

type Props = NativeStackScreenProps<MarketplaceStackParamList, 'Storefront'>;

interface StorePayload {
  store: StoreDTO;
  website?: { ast?: PageBuilderAST | null; publishedAst?: PageBuilderAST | null; draftAst?: PageBuilderAST | null } | null;
  collections: Array<{ id: string; title: string; description?: string; imageUrl?: string | null }>;
  products: ProductDTO[];
  reviews: Array<{ id: string; rating: number; title: string; body: string; authorName?: string; createdAt?: string }>;
  aiChat?: { enabled: boolean; personaName: string } | null;
  contents?: Array<Record<string, unknown>>;
}

export function StorefrontScreen({ route, navigation }: Props) {
  const { slug } = route.params;
  const { user } = useAuth();
  const { followedStoreIds, toggleFollowStore, addItem } = useCart();

  const [data, setData] = useState<StorePayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [chatOpen, setChatOpen] = useState(false);
  const [reviewBody, setReviewBody] = useState('');
  const [reviewRating, setReviewRating] = useState(5);
  const [submittingReview, setSubmittingReview] = useState(false);
  const trackedStoreRef = useRef<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiGet<StorePayload>(`/stores/${encodeURIComponent(slug)}`);
      setData(res.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load storefront');
    } finally {
      setLoading(false);
    }
  }, [slug]);

  useEffect(() => {
    void load();
  }, [load]);

  const loadedStoreId = data?.store.id;
  useEffect(() => {
    if (!loadedStoreId || trackedStoreRef.current === loadedStoreId) return;
    trackedStoreRef.current = loadedStoreId;
    // sessionId comes from the guest token inside trackStoreEvent — the
    // server rejects /analytics/track without it (400), which used to make
    // mobile storefront traffic invisible in the seller's Live View.
    void trackStoreEvent({
      storeId: loadedStoreId,
      eventType: 'page_view',
      path: `/store/${slug}`,
      metadata: { source: 'mobile_storefront', slug },
    });
  }, [loadedStoreId, slug]);

  if (loading && !data) return <LoadingView label="Opening storefront..." />;
  if (error || !data) {
    return <ErrorView message={error || 'Store not found'} onRetry={() => void load()} />;
  }

  const { store, website, collections, products, reviews } = data;
  const contentCards: MobileStoreContentCard[] = pickMobileStoreContents(
    data.contents as Parameters<typeof pickMobileStoreContents>[0]
  );
  const ast =
    website?.ast ||
    website?.publishedAst ||
    website?.draftAst ||
    createDefaultAst({ storeName: store.name, tagline: store.tagline || store.description });
  const isFollowing = followedStoreIds.includes(store.id);

  async function handleToggleFollow() {
    try {
      await toggleFollowStore(store.id);
    } catch (err) {
      Alert.alert('Follow failed', err instanceof Error ? err.message : 'Unable to update follow status');
    }
  }

  async function handleQuickAdd(product: ProductDTO) {
    try {
      await addItem({ productId: product.id, quantity: 1 });
      Alert.alert('Added to cart', `${product.title} was added to your cart.`);
    } catch (err) {
      Alert.alert('Could not add', err instanceof Error ? err.message : 'Unable to add item to cart');
    }
  }

  async function submitStoreReview() {
    if (!user) {
      Alert.alert('Sign in required', 'Sign in on the Account tab to leave a store review.');
      return;
    }
    if (reviewBody.trim().length < 2) {
      Alert.alert('Review too short', 'Please write at least 2 characters before posting.');
      return;
    }
    setSubmittingReview(true);
    try {
      await apiPost(`/stores/${store.id}/reviews`, {
        rating: reviewRating,
        title: `Store Review (${reviewRating}/5)`,
        body: reviewBody.trim(),
      });
      setReviewBody('');
      await load();
    } catch (err) {
      Alert.alert('Error', err instanceof Error ? err.message : 'Unable to submit review');
    } finally {
      setSubmittingReview(false);
    }
  }

  return (
    <View style={styles.screen}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={styles.topHeader}>
          <View style={{ flex: 1 }}>
            <Text style={styles.storeName}>{store.name}</Text>
            <Text style={styles.storeMeta}>
              {store.ratingAvg.toFixed(1)} / 5 ({store.ratingCount}) · {store.followerCount} followers
            </Text>
          </View>
          {user && (
            <TouchableOpacity
              style={[styles.followBtn, isFollowing ? styles.followBtnActive : null]}
              onPress={() => void handleToggleFollow()}
            >
              <Text style={[styles.followTxt, isFollowing ? { color: '#FFFFFF' } : null]}>
                {isFollowing ? 'Following' : 'Follow'}
              </Text>
            </TouchableOpacity>
          )}
        </View>

        <AstStorefrontRenderer
          ast={ast}
          storeSlug={store.slug}
          products={products}
          collections={collections}
          onSelectProduct={(p) =>
            navigation.navigate('ProductDetail', { idOrSlug: p.slug || p.id, storeSlug: store.slug })
          }
          onQuickAdd={(p) => void handleQuickAdd(p)}
        />

        <View style={styles.reviewBox}>
          <Text style={styles.reviewTitle}>Store Reviews ({reviews.length})</Text>
          {reviews.map((r) => (
            <View key={r.id} style={styles.reviewCard}>
              <Text style={{ fontWeight: '700', fontSize: 13 }}>
                {r.rating}/5 {r.title}
              </Text>
              <Text style={{ fontSize: 13, color: COLORS.inkSoft, marginTop: 2 }}>{r.body}</Text>
              {r.authorName ? (
                <Text style={{ fontSize: 11, color: COLORS.inkMuted, marginTop: 4 }}>
                  {r.authorName}
                  {r.createdAt ? ` · ${r.createdAt.slice(0, 10)}` : ''}
                </Text>
              ) : null}
            </View>
          ))}
          <View style={{ flexDirection: 'row', gap: 6, marginTop: 6 }}>
            {[1, 2, 3, 4, 5].map((s) => (
              <TouchableOpacity
                key={s}
                style={[styles.starBtn, reviewRating === s ? styles.followBtnActive : null]}
                onPress={() => setReviewRating(s)}
              >
                <Text style={{ color: reviewRating === s ? '#FFFFFF' : COLORS.ink }}>{s}</Text>
              </TouchableOpacity>
            ))}
          </View>
          <TextInput
            style={styles.input}
            placeholder="Share your experience with this store..."
            placeholderTextColor={COLORS.inkMuted}
            value={reviewBody}
            onChangeText={setReviewBody}
          />
          <PrimaryButton
            label="Post Store Review"
            variant="outline"
            loading={submittingReview}
            onPress={() => void submitStoreReview()}
          />
        </View>

        {contentCards.length > 0 ? (
          <View style={styles.reviewBox}>
            <Text style={styles.reviewTitle}>Store Info</Text>
            {contentCards.map((card) => (
              <View key={card.id} style={styles.reviewCard}>
                <Text style={{ fontSize: 10, fontWeight: '700', color: COLORS.primary, letterSpacing: 0.5 }}>
                  {card.kind.toUpperCase()}
                </Text>
                <Text style={{ fontWeight: '700', fontSize: 13, marginTop: 2 }}>{card.title}</Text>
                {card.body ? (
                  <Text style={{ fontSize: 12, color: COLORS.inkSoft, marginTop: 2 }}>{card.body}</Text>
                ) : null}
              </View>
            ))}
          </View>
        ) : null}
      </ScrollView>

      <TouchableOpacity
        style={styles.chatFab}
        onPress={() => setChatOpen(true)}
        accessibilityRole="button"
        accessibilityLabel="Chat with Store AI"
      >
        <MessageCircle size={20} color="#FFFFFF" />
        <Text style={styles.chatFabText}>Store AI Chat</Text>
      </TouchableOpacity>

      {/* Off-platform contact channels (WhatsApp/Messenger) stacked above the
          chat FAB — the web storefront's #485 float, now at feature parity on
          native. Renders nothing unless the seller configured a channel. */}
      <StoreContactFloat store={store} storeId={store.id} chatFabVisible />

      <StoreChatModal
        visible={chatOpen}
        storeId={store.id}
        storeName={store.name}
        onClose={() => setChatOpen(false)}
        onRequireSignIn={() => {
          const root = navigation.getParent();
          root?.navigate('AccountTab');
        }}
        onNavigateProduct={(productId) =>
          navigation.navigate('ProductDetail', { idOrSlug: productId, storeSlug: store.slug })
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.bg },
  scroll: { padding: 14, paddingBottom: 92, gap: 14 },
  topHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.surface,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 14,
    gap: 10,
  },
  storeName: { fontSize: 18, fontWeight: '800', color: COLORS.ink },
  storeMeta: { fontSize: 12, color: COLORS.inkMuted, marginTop: 2 },
  followBtn: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: RADII.pill,
    borderWidth: 1,
    borderColor: COLORS.ink,
  },
  followBtnActive: { backgroundColor: COLORS.ink, borderColor: COLORS.ink },
  followTxt: { fontSize: 12, fontWeight: '700', color: COLORS.ink },
  reviewBox: {
    backgroundColor: COLORS.surface,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 14,
    gap: 8,
  },
  reviewTitle: { fontSize: 16, fontWeight: '700', color: COLORS.ink },
  reviewCard: { backgroundColor: COLORS.bg, padding: 10, borderRadius: RADII.md },
  starBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: RADII.pill,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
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
  chatFab: {
    position: 'absolute',
    bottom: 18,
    right: 18,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: COLORS.primary,
    paddingHorizontal: 18,
    paddingVertical: 13,
    borderRadius: RADII.pill,
    elevation: 4,
  },
  chatFabText: { color: '#FFFFFF', fontWeight: '700', fontSize: 14 },
});
