import React, { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import {
  Bell,
  Edit3,
  Eye,
  EyeOff,
  KeyRound,
  LogOut,
  MapPin,
  Package,
  Store as StoreIcon,
  Trash2,
} from 'lucide-react-native';
import type { ProductDTO, StoreDTO } from '@easyshop/shared';
import type { AccountStackParamList } from '../navigation/types';
import { useAuth, type SavedAddress } from '../context/AuthContext';
import { useCart, type NotificationItem } from '../context/CartContext';
import { apiGet, apiPatch, apiPost } from '../lib/api';
import { getSupabaseClient } from '../lib/supabase';
import { friendlyResetMessage } from '../lib/auth-errors';
import {
  parseMobileNotificationRoute,
  removeSavedAddress,
  setDefaultSavedAddress,
  validatePasswordChangeInput,
  validateProfileUpdateInput,
} from '../lib/mobile-ux-helpers';
import { COLORS, RADII, formatMoney } from '../lib/theme';
import { Badge, LoadingView, PrimaryButton } from '../components/UIKit';

type Props = NativeStackScreenProps<AccountStackParamList, 'AccountHome'>;

export function AccountScreen({ navigation }: Props) {
  const {
    user,
    profile,
    ownedStores,
    loading,
    signIn,
    signInWithGoogle,
    signUp,
    resetPassword,
    signOut,
    becomeSeller,
    refreshProfile,
  } = useAuth();
  const {
    wishlistIds,
    followedStoreIds,
    notifications,
    unreadCount,
    refreshEngagement,
    markNotificationRead,
    toggleWishlist,
    toggleFollowStore,
  } = useCart();

  const [authMode, setAuthMode] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [busy, setBusy] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);

  const [editProfileOpen, setEditProfileOpen] = useState(false);
  const [profileName, setProfileName] = useState('');
  const [profilePhone, setProfilePhone] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);

  const [changePwOpen, setChangePwOpen] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNewPw, setShowNewPw] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);

  const [becomingSeller, setBecomingSeller] = useState(false);

  const [activeDrawer, setActiveDrawer] = useState<'wishlist' | 'following' | null>(null);
  const [drawerLoading, setDrawerLoading] = useState(false);
  const [wishProducts, setWishProducts] = useState<ProductDTO[]>([]);
  const [followedStores, setFollowedStores] = useState<StoreDTO[]>([]);

  const [showAddrForm, setShowAddrForm] = useState(false);
  const [addrLabel, setAddrLabel] = useState('Home');
  const [addrLine1, setAddrLine1] = useState('');
  const [addrCity, setAddrCity] = useState('');
  const [addrZip, setAddrZip] = useState('');
  const [addrPhone, setAddrPhone] = useState('');

  if (loading) return <LoadingView label="Checking session..." />;

  async function handleAuth() {
    if (busy) return;
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      Alert.alert('Invalid email', 'Enter a valid email address.');
      return;
    }
    if (!password) {
      Alert.alert('Missing password', 'Enter your password.');
      return;
    }
    if (authMode === 'signup' && password.length < 8) {
      Alert.alert('Password too short', 'Use a password with at least 8 characters.');
      return;
    }
    setBusy(true);
    try {
      const res =
        authMode === 'signin'
          ? await signIn(cleanEmail, password)
          : await signUp(cleanEmail, password, fullName.trim() || cleanEmail.split('@')[0] || 'Shopper');
      if (res.error) {
        if (authMode === 'signup' && res.code === 'EMAIL_EXISTS') {
          // Guided flow (parity with web PR #20): the email exists and is
          // confirmed, so offer sign-in / reset instead of a dead-end error.
          Alert.alert('Email already registered', res.error, [
            { text: 'Use a different email', style: 'cancel' },
            {
              text: 'Email me a reset link',
              onPress: () => void sendResetLink(cleanEmail),
            },
            {
              text: 'Sign In Instead',
              onPress: () => {
                setPassword('');
                setAuthMode('signin');
              },
            },
          ]);
        } else {
          Alert.alert('Authentication Error', res.error);
        }
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleGoogleAuth() {
    if (busy) return;
    setBusy(true);
    try {
      const res = await signInWithGoogle();
      if (res.error && res.code !== 'CANCELLED') {
        Alert.alert('Google sign-in failed', res.error);
      }
    } finally {
      setBusy(false);
    }
  }

  /** Password-reset email (mirrors the web Forgot password flow). */
  async function sendResetLink(emailArg?: string) {
    const target = (emailArg ?? email).trim().toLowerCase();
    if (!target || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(target)) {
      Alert.alert('Invalid email', 'Enter a valid email address first.');
      return;
    }
    setBusy(true);
    try {
      const res = await resetPassword(target);
      if (res.error) {
        Alert.alert('Could not send reset link', friendlyResetMessage(res.error));
      } else {
        Alert.alert(
          'Check your inbox',
          `If an account exists for ${target}, a password-reset link is on its way. It opens on the EasyShop AI web app. (Note: emails are limited to 2 per hour.)`
        );
        setResetOpen(false);
      }
    } finally {
      setBusy(false);
    }
  }

  function openEditProfile() {
    if (!editProfileOpen) {
      setProfileName(profile?.fullName ?? '');
      setProfilePhone(profile?.phone ?? '');
    }
    setEditProfileOpen(!editProfileOpen);
  }

  async function saveProfile() {
    const check = validateProfileUpdateInput(profileName, profilePhone);
    if (!check.ok) {
      Alert.alert('Invalid profile', check.error);
      return;
    }
    setSavingProfile(true);
    try {
      await apiPatch('/me', {
        fullName: check.fullName,
        phone: check.phone,
      });
      await refreshProfile();
      setEditProfileOpen(false);
      Alert.alert('Profile updated', 'Your profile details have been saved.');
    } catch (err) {
      Alert.alert('Update failed', err instanceof Error ? err.message : 'Unable to save profile');
    } finally {
      setSavingProfile(false);
    }
  }

  async function handleChangePassword() {
    const errMsg = validatePasswordChangeInput(newPassword, confirmPassword);
    if (errMsg) {
      Alert.alert('Invalid password', errMsg);
      return;
    }
    setSavingPassword(true);
    try {
      const supabase = getSupabaseClient();
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) {
        Alert.alert('Password update failed', error.message);
        return;
      }
      setNewPassword('');
      setConfirmPassword('');
      setChangePwOpen(false);
      Alert.alert('Password updated', 'Your new password is active immediately.');
    } catch (err) {
      Alert.alert('Password update failed', err instanceof Error ? err.message : 'Unable to change password');
    } finally {
      setSavingPassword(false);
    }
  }

  async function toggleDrawer(kind: 'wishlist' | 'following') {
    if (activeDrawer === kind) {
      setActiveDrawer(null);
      return;
    }
    setActiveDrawer(kind);
    setDrawerLoading(true);
    try {
      if (kind === 'wishlist') {
        const res = await apiGet<{ products: ProductDTO[] }>('/me/wishlist');
        setWishProducts(res.data?.products ?? []);
      } else {
        const res = await apiGet<{ stores: StoreDTO[] }>('/me/following');
        setFollowedStores(res.data?.stores ?? []);
      }
    } catch (err) {
      Alert.alert('Unable to load', err instanceof Error ? err.message : 'Could not fetch saved items');
    } finally {
      setDrawerLoading(false);
    }
  }

  async function saveAddress() {
    if (!addrLine1.trim() || !addrCity.trim() || !addrZip.trim() || !addrPhone.trim()) {
      Alert.alert('Missing fields', 'Complete street, city, postal code, and phone.');
      return;
    }
    const next: SavedAddress = {
      id: `addr_${Date.now()}`,
      label: addrLabel.trim() || 'Home',
      recipientName: profile?.fullName || 'Shopper',
      phone: addrPhone.trim(),
      line1: addrLine1.trim(),
      city: addrCity.trim(),
      postalCode: addrZip.trim(),
      country: 'US',
      isDefault: (profile?.savedAddresses?.length ?? 0) === 0,
    };
    try {
      await apiPatch('/me', {
        savedAddresses: [...(profile?.savedAddresses ?? []), next],
      });
      setShowAddrForm(false);
      setAddrLine1('');
      setAddrCity('');
      setAddrZip('');
      setAddrPhone('');
      await refreshProfile();
    } catch (err) {
      Alert.alert('Error', err instanceof Error ? err.message : 'Unable to save address');
    }
  }

  async function updateSavedAddresses(nextAddresses: SavedAddress[]) {
    try {
      await apiPatch('/me', { savedAddresses: nextAddresses });
      await refreshProfile();
    } catch (err) {
      Alert.alert('Error', err instanceof Error ? err.message : 'Unable to update saved addresses');
    }
  }

  async function handleNotificationPress(n: NotificationItem) {
    if (!n.isRead) {
      void markNotificationRead(n.id);
    }
    const route = parseMobileNotificationRoute(n.link);
    if (!route) return;
    const root = navigation.getParent();
    if (route.tab === 'AccountTab') {
      if (route.screen === 'OrderDetail') {
        navigation.navigate('OrderDetail', route.params);
      } else if (route.screen === 'Orders') {
        navigation.navigate('Orders');
      } else {
        navigation.navigate('SellerDashboard', route.params);
      }
    } else if (route.tab === 'StoresTab') {
      root?.navigate('StoresTab', { screen: 'Storefront', params: route.params });
    } else if (route.tab === 'MarketplaceTab') {
      root?.navigate('MarketplaceTab', { screen: 'ProductDetail', params: route.params });
    } else if (route.tab === 'CartTab') {
      root?.navigate('CartTab', { screen: 'Cart' });
    }
  }

  async function markAllNotificationsRead() {
    try {
      await apiPost('/notifications/read-all');
      await refreshEngagement();
    } catch {
      const unread = notifications.filter((n) => !n.isRead);
      for (const item of unread) {
        await markNotificationRead(item.id);
      }
    }
  }

  if (!user) {
    return (
      <ScrollView style={styles.screen} contentContainerStyle={styles.scroll}>
        <View style={styles.card}>
          <Text style={styles.title}>
            {authMode === 'signin' ? 'Sign In to EasyShop AI' : 'Create Your Account'}
          </Text>
          <Text style={styles.muted}>
            Your guest cart automatically merges into your account when you sign in.
          </Text>
          {authMode === 'signup' && (
            <TextInput
              style={styles.input}
              placeholder="Full Name"
              placeholderTextColor={COLORS.inkMuted}
              value={fullName}
              onChangeText={setFullName}
            />
          )}
          <TextInput
            style={styles.input}
            placeholder="Email"
            placeholderTextColor={COLORS.inkMuted}
            autoCapitalize="none"
            keyboardType="email-address"
            value={email}
            onChangeText={setEmail}
          />
          <View>
            <TextInput
              style={styles.input}
              placeholder={authMode === 'signup' ? 'Password (at least 8 chars)' : 'Password'}
              placeholderTextColor={COLORS.inkMuted}
              secureTextEntry={!showPassword}
              value={password}
              onChangeText={setPassword}
              autoCapitalize="none"
            />
            <TouchableOpacity
              style={styles.eyeBtn}
              onPress={() => setShowPassword(!showPassword)}
              accessibilityRole="button"
              accessibilityLabel={showPassword ? 'Hide password' : 'Show password'}
            >
              {showPassword ? (
                <EyeOff size={18} color={COLORS.inkMuted} />
              ) : (
                <Eye size={18} color={COLORS.inkMuted} />
              )}
            </TouchableOpacity>
          </View>
          <PrimaryButton
            label={authMode === 'signin' ? 'Sign In' : 'Create Account'}
            loading={busy}
            onPress={() => void handleAuth()}
          />
          <TouchableOpacity
            style={styles.googleBtn}
            onPress={() => void handleGoogleAuth()}
            disabled={busy}
            accessibilityRole="button"
            accessibilityLabel="Continue with Google"
          >
            <Text style={styles.googleBtnTxt}>Continue with Google</Text>
          </TouchableOpacity>
          {authMode === 'signin' && (
            <TouchableOpacity
              onPress={() => setResetOpen(!resetOpen)}
              accessibilityRole="button"
            >
              <Text style={styles.forgotTxt}>
                {resetOpen ? 'Close password reset' : 'Forgot password?'}
              </Text>
            </TouchableOpacity>
          )}
          {authMode === 'signin' && resetOpen && (
            <View style={styles.resetPanel}>
              <Text style={styles.muted}>
                Enter your account email and we will send a password-reset link (opens on the
                EasyShop AI web app).
              </Text>
              <TextInput
                style={styles.input}
                placeholder="Account email"
                placeholderTextColor={COLORS.inkMuted}
                autoCapitalize="none"
                keyboardType="email-address"
                value={email}
                onChangeText={setEmail}
              />
              <PrimaryButton
                label="Email me a reset link"
                variant="secondary"
                loading={busy}
                onPress={() => void sendResetLink()}
              />
            </View>
          )}
          <TouchableOpacity
            onPress={() => {
              setResetOpen(false);
              setAuthMode(authMode === 'signin' ? 'signup' : 'signin');
            }}
          >
            <Text style={styles.switchTxt}>
              {authMode === 'signin'
                ? 'Need an account? Sign Up'
                : 'Already have an account? Sign In'}
            </Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    );
  }

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.scroll}>
      <View style={styles.card}>
        <View style={styles.rowBetween}>
          <View style={{ flex: 1 }}>
            <Text style={styles.title}>{profile?.fullName || user.email}</Text>
            <Text style={styles.muted}>{user.email}</Text>
            {profile?.phone ? <Text style={styles.muted}>{profile.phone}</Text> : null}
          </View>
          <Badge label={profile?.role || 'customer'} tone="primary" />
        </View>

        <View style={styles.inlineActionRow}>
          <TouchableOpacity style={styles.chipBtn} onPress={openEditProfile}>
            <Edit3 size={14} color={COLORS.ink} />
            <Text style={styles.chipBtnTxt}>{editProfileOpen ? 'Close Edit' : 'Edit Profile'}</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.chipBtn} onPress={() => setChangePwOpen(!changePwOpen)}>
            <KeyRound size={14} color={COLORS.ink} />
            <Text style={styles.chipBtnTxt}>{changePwOpen ? 'Close Security' : 'Change Password'}</Text>
          </TouchableOpacity>
        </View>

        {editProfileOpen && (
          <View style={styles.resetPanel}>
            <TextInput
              style={styles.input}
              placeholder="Full Name"
              placeholderTextColor={COLORS.inkMuted}
              value={profileName}
              onChangeText={setProfileName}
            />
            <TextInput
              style={styles.input}
              placeholder="Phone (optional)"
              placeholderTextColor={COLORS.inkMuted}
              keyboardType="phone-pad"
              value={profilePhone}
              onChangeText={setProfilePhone}
            />
            <PrimaryButton
              label="Save Profile"
              loading={savingProfile}
              onPress={() => void saveProfile()}
            />
          </View>
        )}

        {changePwOpen && (
          <View style={styles.resetPanel}>
            <View>
              <TextInput
                style={styles.input}
                placeholder="New password (min 8 chars)"
                placeholderTextColor={COLORS.inkMuted}
                secureTextEntry={!showNewPw}
                autoCapitalize="none"
                value={newPassword}
                onChangeText={setNewPassword}
              />
              <TouchableOpacity
                style={styles.eyeBtn}
                onPress={() => setShowNewPw(!showNewPw)}
                accessibilityLabel={showNewPw ? 'Hide new password' : 'Show new password'}
              >
                {showNewPw ? <EyeOff size={18} color={COLORS.inkMuted} /> : <Eye size={18} color={COLORS.inkMuted} />}
              </TouchableOpacity>
            </View>
            <TextInput
              style={styles.input}
              placeholder="Confirm new password"
              placeholderTextColor={COLORS.inkMuted}
              secureTextEntry={!showNewPw}
              autoCapitalize="none"
              value={confirmPassword}
              onChangeText={setConfirmPassword}
            />
            <PrimaryButton
              label="Update Password"
              variant="secondary"
              loading={savingPassword}
              onPress={() => void handleChangePassword()}
            />
          </View>
        )}

        <View style={styles.statsRow}>
          <TouchableOpacity
            style={[styles.statPill, activeDrawer === 'wishlist' ? styles.statPillActive : null]}
            onPress={() => void toggleDrawer('wishlist')}
          >
            <Text style={styles.statVal}>{wishlistIds.length}</Text>
            <Text style={styles.statLbl}>Wishlist</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.statPill, activeDrawer === 'following' ? styles.statPillActive : null]}
            onPress={() => void toggleDrawer('following')}
          >
            <Text style={styles.statVal}>{followedStoreIds.length}</Text>
            <Text style={styles.statLbl}>Following</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.statPill}
            onPress={() => {
              if (ownedStores.length > 0) navigation.navigate('SellerDashboard');
            }}
          >
            <Text style={styles.statVal}>{ownedStores.length}</Text>
            <Text style={styles.statLbl}>Stores</Text>
          </TouchableOpacity>
        </View>

        {activeDrawer && (
          <View style={styles.drawer}>
            <View style={styles.rowBetween}>
              <Text style={styles.sectionTitle}>
                {activeDrawer === 'wishlist' ? 'Saved Wishlist Items' : 'Followed Stores'}
              </Text>
              <TouchableOpacity onPress={() => setActiveDrawer(null)}>
                <Text style={{ color: COLORS.primary, fontWeight: '700', fontSize: 12 }}>Close</Text>
              </TouchableOpacity>
            </View>
            {drawerLoading ? (
              <ActivityIndicator size="small" color={COLORS.primary} />
            ) : activeDrawer === 'wishlist' ? (
              wishProducts.length === 0 ? (
                <Text style={styles.muted}>No wishlisted items yet.</Text>
              ) : (
                wishProducts.map((p) => (
                  <View key={p.id} style={styles.drawerRow}>
                    <TouchableOpacity
                      style={{ flex: 1 }}
                      onPress={() =>
                        navigation.getParent()?.navigate('MarketplaceTab', {
                          screen: 'ProductDetail',
                          params: { idOrSlug: p.slug || p.id, storeSlug: p.storeSlug },
                        })
                      }
                    >
                      <Text style={{ fontWeight: '700', fontSize: 13 }} numberOfLines={1}>
                        {p.title}
                      </Text>
                      <Text style={styles.muted}>{formatMoney(p.priceCents)}</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      onPress={() => {
                        void toggleWishlist(p.id)
                          .then(() => setWishProducts((prev) => prev.filter((item) => item.id !== p.id)))
                          .catch(() => Alert.alert('Error', 'Unable to update wishlist'));
                      }}
                    >
                      <Text style={{ color: COLORS.danger, fontSize: 12, fontWeight: '700' }}>Remove</Text>
                    </TouchableOpacity>
                  </View>
                ))
              )
            ) : followedStores.length === 0 ? (
              <Text style={styles.muted}>You are not following any stores yet.</Text>
            ) : (
              followedStores.map((s) => (
                <View key={s.id} style={styles.drawerRow}>
                  <TouchableOpacity
                    style={{ flex: 1 }}
                    onPress={() =>
                      navigation.getParent()?.navigate('StoresTab', {
                        screen: 'Storefront',
                        params: { slug: s.slug, storeId: s.id },
                      })
                    }
                  >
                    <Text style={{ fontWeight: '700', fontSize: 13 }} numberOfLines={1}>
                      {s.name}
                    </Text>
                    <Text style={styles.muted}>{s.tagline || s.categoryId}</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={() => {
                      void toggleFollowStore(s.id)
                        .then(() => setFollowedStores((prev) => prev.filter((item) => item.id !== s.id)))
                        .catch(() => Alert.alert('Error', 'Unable to unfollow store'));
                    }}
                  >
                    <Text style={{ color: COLORS.danger, fontSize: 12, fontWeight: '700' }}>Unfollow</Text>
                  </TouchableOpacity>
                </View>
              ))
            )}
          </View>
        )}
      </View>

      <View style={styles.card}>
        <View style={styles.rowBetween}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <StoreIcon size={18} color={COLORS.primary} />
            <Text style={styles.sectionTitle}>Seller Studio</Text>
          </View>
        </View>
        <Text style={styles.muted}>
          Create multiple stores across 13 verticals, customize websites with Seller AI, and handle live customer handoffs.
        </Text>
        <PrimaryButton
          label={
            ownedStores.length > 0
              ? `Open Seller Studio (${ownedStores.length} store${ownedStores.length > 1 ? 's' : ''})`
              : 'Become a Seller & Create Store'
          }
          variant="secondary"
          loading={becomingSeller}
          onPress={async () => {
            setBecomingSeller(true);
            try {
              if (profile?.role === 'customer') {
                await becomeSeller();
              }
              navigation.navigate('SellerDashboard');
            } catch (err) {
              Alert.alert(
                'Unable to open Seller Studio',
                err instanceof Error ? err.message : 'Please try again in a moment.'
              );
            } finally {
              setBecomingSeller(false);
            }
          }}
        />
      </View>

      <TouchableOpacity style={styles.menuBtn} onPress={() => navigation.navigate('Orders')}>
        <Package size={18} color={COLORS.ink} />
        <Text style={styles.menuBtnTxt}>My Orders, Digital Downloads &amp; Returns</Text>
      </TouchableOpacity>

      <View style={styles.card}>
        <View style={styles.rowBetween}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <MapPin size={18} color={COLORS.ink} />
            <Text style={styles.sectionTitle}>Saved Shipping Addresses</Text>
          </View>
          <TouchableOpacity onPress={() => setShowAddrForm(!showAddrForm)}>
            <Text style={{ color: COLORS.primary, fontWeight: '700', fontSize: 13 }}>
              {showAddrForm ? 'Close' : '+ Add'}
            </Text>
          </TouchableOpacity>
        </View>

        {(profile?.savedAddresses ?? []).length === 0 ? (
          <Text style={styles.muted}>No saved addresses yet.</Text>
        ) : (
          (profile?.savedAddresses ?? []).map((a, idx) => (
            <View key={a.id || idx} style={styles.subItem}>
              <View style={styles.rowBetween}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <Text style={{ fontWeight: '700', fontSize: 13 }}>{a.label}</Text>
                  {a.isDefault ? <Badge label="Default" tone="success" /> : null}
                </View>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  {!a.isDefault && (
                    <TouchableOpacity
                      onPress={() =>
                        void updateSavedAddresses(
                          setDefaultSavedAddress(profile?.savedAddresses ?? [], idx)
                        )
                      }
                    >
                      <Text style={{ fontSize: 12, fontWeight: '700', color: COLORS.primary }}>
                        Make Default
                      </Text>
                    </TouchableOpacity>
                  )}
                  <TouchableOpacity
                    accessibilityLabel={`Delete ${a.label}`}
                    onPress={() =>
                      void updateSavedAddresses(
                        removeSavedAddress(profile?.savedAddresses ?? [], idx)
                      )
                    }
                  >
                    <Trash2 size={15} color={COLORS.danger} />
                  </TouchableOpacity>
                </View>
              </View>
              <Text style={styles.muted}>
                {a.line1}, {a.city} {a.postalCode} ({a.phone})
              </Text>
            </View>
          ))
        )}

        {showAddrForm && (
          <View style={{ gap: 8, marginTop: 6 }}>
            <TextInput style={styles.input} placeholder="Label (e.g. Home)" placeholderTextColor={COLORS.inkMuted} value={addrLabel} onChangeText={setAddrLabel} />
            <TextInput style={styles.input} placeholder="Street Address" placeholderTextColor={COLORS.inkMuted} value={addrLine1} onChangeText={setAddrLine1} />
            <TextInput style={styles.input} placeholder="City" placeholderTextColor={COLORS.inkMuted} value={addrCity} onChangeText={setAddrCity} />
            <TextInput style={styles.input} placeholder="Postal Code" placeholderTextColor={COLORS.inkMuted} value={addrZip} onChangeText={setAddrZip} />
            <TextInput style={styles.input} placeholder="Phone" placeholderTextColor={COLORS.inkMuted} value={addrPhone} onChangeText={setAddrPhone} />
            <PrimaryButton label="Save Address" onPress={() => void saveAddress()} />
          </View>
        )}
      </View>

      <View style={styles.card}>
        <View style={styles.rowBetween}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Bell size={18} color={COLORS.ink} />
            <Text style={styles.sectionTitle}>Notifications ({unreadCount} unread)</Text>
          </View>
          {unreadCount > 0 && (
            <TouchableOpacity onPress={() => void markAllNotificationsRead()}>
              <Text style={{ color: COLORS.primary, fontWeight: '700', fontSize: 12 }}>
                Mark All Read
              </Text>
            </TouchableOpacity>
          )}
        </View>
        {notifications.length === 0 ? (
          <Text style={styles.muted}>No notifications yet.</Text>
        ) : (
          notifications.slice(0, 10).map((n) => (
            <TouchableOpacity
              key={n.id}
              style={[styles.subItem, !n.isRead ? { backgroundColor: COLORS.primarySoft } : null]}
              onPress={() => void handleNotificationPress(n)}
            >
              <Text style={{ fontWeight: '700', fontSize: 13 }}>{n.title}</Text>
              <Text style={styles.muted}>{n.body}</Text>
            </TouchableOpacity>
          ))
        )}
      </View>

      <TouchableOpacity style={styles.signOutBtn} onPress={() => void signOut()}>
        <LogOut size={16} color={COLORS.danger} />
        <Text style={{ color: COLORS.danger, fontWeight: '700' }}>Sign Out</Text>
      </TouchableOpacity>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.bg },
  scroll: { padding: 14, gap: 14, paddingBottom: 40 },
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 16,
    gap: 10,
  },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  title: { fontSize: 19, fontWeight: '800', color: COLORS.ink },
  sectionTitle: { fontSize: 15, fontWeight: '700', color: COLORS.ink },
  muted: { fontSize: 13, color: COLORS.inkMuted, lineHeight: 19 },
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
  inlineActionRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chipBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: RADII.pill,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.bg,
  },
  chipBtnTxt: { fontSize: 12, fontWeight: '700', color: COLORS.ink },
  switchTxt: { color: COLORS.primary, textAlign: 'center', fontWeight: '700', marginTop: 4 },
  eyeBtn: { position: 'absolute', right: 12, top: 10, padding: 2 },
  forgotTxt: { color: COLORS.primary, textAlign: 'center', fontWeight: '600', fontSize: 13 },
  googleBtn: {
    marginTop: 10,
    paddingVertical: 13,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
  },
  googleBtnTxt: { fontSize: 14, fontWeight: '700', color: COLORS.ink },
  resetPanel: {
    backgroundColor: COLORS.bg,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.md,
    padding: 10,
    gap: 8,
  },
  statsRow: { flexDirection: 'row', gap: 10, marginTop: 4 },
  statPill: {
    flex: 1,
    backgroundColor: COLORS.bg,
    borderRadius: RADII.md,
    padding: 10,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'transparent',
  },
  statPillActive: { borderColor: COLORS.primary, backgroundColor: COLORS.primarySoft },
  statVal: { fontSize: 17, fontWeight: '800', color: COLORS.ink },
  statLbl: { fontSize: 11, color: COLORS.inkMuted },
  drawer: {
    backgroundColor: COLORS.bg,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 12,
    gap: 8,
  },
  drawerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    borderTopWidth: 1,
    borderColor: COLORS.border,
    paddingTop: 8,
  },
  menuBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: COLORS.surface,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 15,
  },
  menuBtnTxt: { fontSize: 14, fontWeight: '700', color: COLORS.ink },
  subItem: { padding: 10, borderRadius: RADII.md, backgroundColor: COLORS.bg, gap: 4 },
  signOutBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    padding: 14,
    borderRadius: RADII.lg,
    backgroundColor: COLORS.dangerSoft,
  },
});
