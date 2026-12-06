import React, { useState } from 'react';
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
import { Bell, Eye, EyeOff, LogOut, MapPin, Package, Store as StoreIcon } from 'lucide-react-native';
import type { AccountStackParamList } from '../navigation/types';
import { useAuth, type SavedAddress } from '../context/AuthContext';
import { useCart } from '../context/CartContext';
import { apiPatch } from '../lib/api';
import { friendlyResetMessage } from '../lib/auth-errors';
import { COLORS, RADII } from '../lib/theme';
import { Badge, LoadingView, PrimaryButton } from '../components/UIKit';

type Props = NativeStackScreenProps<AccountStackParamList, 'AccountHome'>;

export function AccountScreen({ navigation }: Props) {
  const {
    user,
    profile,
    ownedStores,
    loading,
    signIn,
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
    markNotificationRead,
  } = useCart();

  const [authMode, setAuthMode] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [busy, setBusy] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);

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
              value={fullName}
              onChangeText={setFullName}
            />
          )}
          <TextInput
            style={styles.input}
            placeholder="Email"
            autoCapitalize="none"
            keyboardType="email-address"
            value={email}
            onChangeText={setEmail}
          />
          <View>
            <TextInput
              style={styles.input}
              placeholder={authMode === 'signup' ? 'Password (at least 8 chars)' : 'Password'}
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
          </View>
          <Badge label={profile?.role || 'customer'} tone="primary" />
        </View>

        <View style={styles.statsRow}>
          <View style={styles.statPill}>
            <Text style={styles.statVal}>{wishlistIds.length}</Text>
            <Text style={styles.statLbl}>Wishlist</Text>
          </View>
          <View style={styles.statPill}>
            <Text style={styles.statVal}>{followedStoreIds.length}</Text>
            <Text style={styles.statLbl}>Following</Text>
          </View>
          <View style={styles.statPill}>
            <Text style={styles.statVal}>{ownedStores.length}</Text>
            <Text style={styles.statLbl}>Stores</Text>
          </View>
        </View>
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
          onPress={async () => {
            if (profile?.role === 'customer') {
              await becomeSeller();
            }
            navigation.navigate('SellerDashboard');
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

        {(profile?.savedAddresses ?? []).map((a, idx) => (
          <View key={idx} style={styles.subItem}>
            <Text style={{ fontWeight: '700', fontSize: 13 }}>{a.label}</Text>
            <Text style={styles.muted}>
              {a.line1}, {a.city} {a.postalCode} ({a.phone})
            </Text>
          </View>
        ))}

        {showAddrForm && (
          <View style={{ gap: 8, marginTop: 6 }}>
            <TextInput style={styles.input} placeholder="Label (e.g. Home)" value={addrLabel} onChangeText={setAddrLabel} />
            <TextInput style={styles.input} placeholder="Street Address" value={addrLine1} onChangeText={setAddrLine1} />
            <TextInput style={styles.input} placeholder="City" value={addrCity} onChangeText={setAddrCity} />
            <TextInput style={styles.input} placeholder="Postal Code" value={addrZip} onChangeText={setAddrZip} />
            <TextInput style={styles.input} placeholder="Phone" value={addrPhone} onChangeText={setAddrPhone} />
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
        </View>
        {notifications.length === 0 ? (
          <Text style={styles.muted}>No notifications yet.</Text>
        ) : (
          notifications.slice(0, 10).map((n) => (
            <TouchableOpacity
              key={n.id}
              style={[styles.subItem, !n.isRead ? { backgroundColor: COLORS.primarySoft } : null]}
              onPress={() => void markNotificationRead(n.id)}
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
  },
  switchTxt: { color: COLORS.primary, textAlign: 'center', fontWeight: '700', marginTop: 4 },
  eyeBtn: { position: 'absolute', right: 12, top: 10, padding: 2 },
  forgotTxt: { color: COLORS.primary, textAlign: 'center', fontWeight: '600', fontSize: 13 },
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
  },
  statVal: { fontSize: 17, fontWeight: '800', color: COLORS.ink },
  statLbl: { fontSize: 11, color: COLORS.inkMuted },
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
  subItem: { padding: 10, borderRadius: RADII.md, backgroundColor: COLORS.bg, gap: 2 },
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
