import React, { useEffect, useRef, useState } from 'react';
import {
  Alert, Image, Pressable, ScrollView, StyleSheet, Text, TextInput, View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import * as SecureStore from 'expo-secure-store';
import { api } from '../../api';
import { useAuth } from '../../context/AuthContext';
import { showToast } from '../../components/Toast';
import { PaymentMethodsModal } from '../../components/PaymentMethodsModal';
import { SavedAddressesModal } from '../../components/SavedAddressesModal';
import { LegalModal, LegalSection } from '../../components/LegalModal';
import { colors, fontWeights, letterSpacing, radius, shadows, spacing, typography } from '../../theme';
import { Button, Card, FadeSlideIn, PressableScale } from '../../components/ui';
import { selectionTap, successFeedback, warningFeedback } from '../../utils/haptics';
import type { ProfileScreenProps } from '../../navigation/types';

const PHOTO_KEY = 'amber_profile_photo_uri';

function isoToDMY(iso: string): string {
  if (!iso) return '';
  const dateOnly = iso.split('T')[0];
  const [y, m, d] = dateOnly.split('-');
  if (y && m && d) return `${d}/${m}/${y}`;
  return iso;
}

function dmyToIso(dmy: string): string {
  const parts = dmy.split('/');
  if (parts.length === 3 && parts[2].length === 4) return `${parts[2]}-${parts[1]}-${parts[0]}`;
  return '';
}

function formatDobInput(text: string): string {
  const digits = text.replace(/\D/g, '').slice(0, 8);
  if (digits.length <= 2) return digits;
  if (digits.length <= 4) return `${digits.slice(0, 2)}/${digits.slice(2)}`;
  return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
}

type SupportCategory = 'general' | 'order' | 'payment' | 'delivery' | 'other';
const CATEGORIES: SupportCategory[] = ['general', 'order', 'payment', 'delivery', 'other'];

function titleCase(s: string) {
  return s.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
}

export default function ProfileScreen({ navigation }: ProfileScreenProps) {
  const { phone, profile, refreshProfile, logout } = useAuth();

  // Two-step confirm, then server-side anonymize + local sign-out. Required by
  // the privacy policy and Play Store's account-deletion policy.
  function confirmDeleteAccount() {
    Alert.alert(
      'Delete account?',
      'This permanently deletes your profile, addresses and preferences, and forfeits any remaining OG Money. Order records are retained for tax compliance. This cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete', style: 'destructive',
          onPress: () => Alert.alert(
            'Are you absolutely sure?',
            'Your account cannot be recovered after deletion.',
            [
              { text: 'Keep my account', style: 'cancel' },
              {
                text: 'Delete forever', style: 'destructive',
                onPress: async () => {
                  try {
                    await api.deleteAccount();
                    showToast({ message: 'Your account has been deleted.', type: 'success' });
                    await logout();
                  } catch (e) {
                    showToast({ message: e instanceof Error ? e.message : 'Could not delete account', type: 'error' });
                  }
                },
              },
            ]
          ),
        },
      ]
    );
  }

  const [firstName, setFirstName] = useState(profile?.first_name ?? '');
  const [lastName, setLastName] = useState(profile?.last_name ?? '');
  const [email, setEmail] = useState(profile?.email ?? '');
  const [address, setAddress] = useState(profile?.default_address ?? '');
  const [altAddress, setAltAddress] = useState(profile?.alternate_address ?? '');
  const [dietaryPref, setDietaryPref] = useState<'all' | 'veg' | 'non_veg'>(profile?.dietary_pref ?? 'all');
  const [vegOnlyRestaurants, setVegOnlyRestaurants] = useState(profile?.veg_only_restaurants ?? false);
  const [vegDaysMode, setVegDaysMode] = useState<'all' | 'select'>(profile?.veg_days?.length ? 'select' : 'all');
  const [vegDays, setVegDays] = useState<number[]>(profile?.veg_days ?? []);
  const [dob, setDob] = useState(isoToDMY(profile?.date_of_birth ?? ''));
  const [savingProfile, setSavingProfile] = useState(false);
  const [photoUri, setPhotoUri] = useState<string | null>(null);

  const [category, setCategory] = useState<SupportCategory>('general');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);
  const [showPayments, setShowPayments] = useState(false);
  const [showAddresses, setShowAddresses] = useState(false);
  const [legalSection, setLegalSection] = useState<LegalSection | null>(null);

  useEffect(() => {
    SecureStore.getItemAsync(PHOTO_KEY).then(uri => { if (uri) setPhotoUri(uri); }).catch(() => {});
  }, []);

  // Seed the form from the profile ONCE (when it first loads). Never re-sync on
  // later re-renders, so focus/typing is never interrupted (keyboard stays up).
  const seededRef = useRef(false);
  useEffect(() => {
    if (profile && !seededRef.current) {
      seededRef.current = true;
      setFirstName(profile.first_name ?? '');
      setLastName(profile.last_name ?? '');
      setEmail(profile.email ?? '');
      setAddress(profile.default_address ?? '');
      setAltAddress(profile.alternate_address ?? '');
      setDietaryPref(profile.dietary_pref ?? 'all');
      setVegOnlyRestaurants(profile.veg_only_restaurants ?? false);
      setVegDaysMode(profile.veg_days?.length ? 'select' : 'all');
      setVegDays(profile.veg_days ?? []);
      setDob(isoToDMY(profile.date_of_birth ?? ''));
    }
  }, [profile]);

  // No focus-driven state: re-rendering during the focus event drops the
  // keyboard. Keep the wrapper style static.
  function wrapStyle(_field: string, ...extra: object[]) {
    return [styles.inputWrap, ...extra];
  }

  async function pickPhoto() {
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== 'granted') {
      const camStatus = await ImagePicker.requestCameraPermissionsAsync();
      if (camStatus.status !== 'granted') {
        showToast({ message: 'Photo access required', type: 'error' });
        return;
      }
    }
    Alert.alert('Profile Photo', 'Choose a photo source', [
      {
        text: 'Camera', onPress: async () => {
          const result = await ImagePicker.launchCameraAsync({ quality: 0.7, allowsEditing: true, aspect: [1, 1] });
          if (!result.canceled && result.assets[0]) {
            setPhotoUri(result.assets[0].uri);
            SecureStore.setItemAsync(PHOTO_KEY, result.assets[0].uri).catch(() => {});
          }
        },
      },
      {
        text: 'Photo Library', onPress: async () => {
          const result = await ImagePicker.launchImageLibraryAsync({ quality: 0.7, allowsEditing: true, aspect: [1, 1] });
          if (!result.canceled && result.assets[0]) {
            setPhotoUri(result.assets[0].uri);
            SecureStore.setItemAsync(PHOTO_KEY, result.assets[0].uri).catch(() => {});
          }
        },
      },
      { text: 'Cancel', style: 'cancel' },
    ]);
  }

  const displayName = [profile?.first_name, profile?.last_name].filter(Boolean).join(' ') || 'Your Profile';

  async function saveProfile() {
    setSavingProfile(true);
    try {
      const cleanEmail = email.trim().toLowerCase();
      if (cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
        showToast({ message: 'Enter a valid email address', type: 'error' });
        setSavingProfile(false);
        return;
      }
      await api.updateProfile({
        first_name: firstName.trim() || undefined,
        last_name: lastName.trim() || undefined,
        email: cleanEmail || undefined,
        default_address: address.trim() || undefined,
        alternate_address: altAddress.trim() || undefined,
        dietary_pref: dietaryPref,
        veg_only_restaurants: vegOnlyRestaurants,
        veg_days: dietaryPref === 'veg' && vegDaysMode === 'select' && vegDays.length ? vegDays : null,
        date_of_birth: dmyToIso(dob.trim()) || undefined,
      });
      await refreshProfile();
      successFeedback();
      showToast({ message: 'Profile saved!', type: 'success' });
    } catch (e) {
      showToast({ message: e instanceof Error ? e.message : 'Could not save profile', type: 'error' });
    } finally {
      setSavingProfile(false);
    }
  }

  async function submitTicket() {
    if (!subject.trim() || !message.trim()) {
      showToast({ message: 'Fill in subject and message', type: 'error' });
      return;
    }
    setSending(true);
    try {
      await api.createSupportTicket(category, subject.trim(), message.trim());
      successFeedback();
      showToast({ message: 'Support ticket submitted!', type: 'success' });
      setSubject('');
      setMessage('');
    } catch (e) {
      showToast({ message: e instanceof Error ? e.message : 'Could not submit ticket', type: 'error' });
    } finally {
      setSending(false);
    }
  }

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView style={styles.scroll} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" keyboardDismissMode="none">

        {/* Profile header */}
        <FadeSlideIn>
          <Card elevation="md" noPadding style={styles.profileHeader}>
            <PressableScale haptic style={styles.avatarWrap} onPress={pickPhoto}>
              <View style={styles.avatarRing}>
                {photoUri ? (
                  <Image source={{ uri: photoUri }} style={styles.avatarImg} />
                ) : (
                  <View style={styles.avatar}>
                    <Text style={styles.avatarText}>
                      {profile?.first_name ? profile.first_name[0].toUpperCase() : '👤'}
                    </Text>
                  </View>
                )}
              </View>
              <View style={styles.camerabadge}>
                <Ionicons name="camera" size={11} color={colors.onPrimary} />
              </View>
            </PressableScale>
            <View style={styles.profileInfo}>
              <Text style={styles.profileName}>{displayName}</Text>
              <Text style={styles.profilePhone}>{phone || 'Not available'}</Text>
            </View>
          </Card>
        </FadeSlideIn>

        {/* Edit Profile */}
        <FadeSlideIn delay={60} style={{ gap: spacing.lg }}>
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Edit Profile</Text>
        </View>
        <Card elevation="sm" style={styles.card}>
          <View style={styles.nameRow}>
            <View style={styles.nameField}>
              <Text style={styles.inputLabel}>First Name</Text>
              <View style={wrapStyle('firstName')}>
                <TextInput
                  style={styles.inputInner}
                  value={firstName}
                  onChangeText={setFirstName}
                  placeholder="First name"
                  placeholderTextColor={colors.textMuted}
                  autoCapitalize="words"
                />
                {firstName.length > 0 && (
                  <Pressable onPress={() => setFirstName('')} style={styles.clearBtn} hitSlop={8}>
                    <Ionicons name="close-circle" size={16} color={colors.textMuted} />
                  </Pressable>
                )}
              </View>
            </View>
            <View style={styles.nameField}>
              <Text style={styles.inputLabel}>Last Name</Text>
              <View style={wrapStyle('lastName')}>
                <TextInput
                  style={styles.inputInner}
                  value={lastName}
                  onChangeText={setLastName}
                  placeholder="Last name"
                  placeholderTextColor={colors.textMuted}
                  autoCapitalize="words"
                />
                {lastName.length > 0 && (
                  <Pressable onPress={() => setLastName('')} style={styles.clearBtn} hitSlop={8}>
                    <Ionicons name="close-circle" size={16} color={colors.textMuted} />
                  </Pressable>
                )}
              </View>
            </View>
          </View>

          <Text style={styles.inputLabel}>Phone Number</Text>
          <View style={[styles.inputWrap, styles.inputWrapLocked]}>
            <Text style={styles.inputLockedText}>{phone || '—'}</Text>
            <Ionicons name="lock-closed-outline" size={14} color={colors.textMuted} />
          </View>

          <Text style={styles.inputLabel}>Email</Text>
          <View style={wrapStyle('email')}>
            <TextInput
              style={styles.inputInner}
              value={email}
              onChangeText={setEmail}
              placeholder="you@example.com (for invoices)"
              placeholderTextColor={colors.textMuted}
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
            />
            {email.length > 0 && (
              <Pressable onPress={() => setEmail('')} style={styles.clearBtn} hitSlop={8}>
                <Ionicons name="close-circle" size={16} color={colors.textMuted} />
              </Pressable>
            )}
          </View>

          <Text style={styles.inputLabel}>Date of Birth</Text>
          <View style={wrapStyle('dob')}>
            <TextInput
              style={styles.inputInner}
              value={dob}
              onChangeText={text => setDob(formatDobInput(text))}
              placeholder="DD/MM/YYYY"
              placeholderTextColor={colors.textMuted}
              keyboardType="numbers-and-punctuation"
              maxLength={10}
            />
            {dob.length > 0 && (
              <Pressable onPress={() => setDob('')} style={styles.clearBtn} hitSlop={8}>
                <Ionicons name="close-circle" size={16} color={colors.textMuted} />
              </Pressable>
            )}
          </View>

          <Text style={styles.inputLabel}>Default Delivery Address</Text>
          <View style={wrapStyle('address', styles.inputWrapMultiline)}>
            <TextInput
              style={[styles.inputInner, styles.inputInnerMultiline]}
              value={address}
              onChangeText={setAddress}
              placeholder="Enter your default delivery address"
              placeholderTextColor={colors.textMuted}
              multiline
              numberOfLines={3}
              textAlignVertical="top"
            />
            {address.length > 0 && (
              <Pressable onPress={() => setAddress('')} style={styles.clearBtnTop} hitSlop={8}>
                <Ionicons name="close-circle" size={16} color={colors.textMuted} />
              </Pressable>
            )}
          </View>

          <Text style={styles.inputLabel}>Alternate Address</Text>
          <View style={wrapStyle('altAddress', styles.inputWrapMultiline)}>
            <TextInput
              style={[styles.inputInner, styles.inputInnerMultiline]}
              value={altAddress}
              onChangeText={setAltAddress}
              placeholder="e.g. Work / another address (optional)"
              placeholderTextColor={colors.textMuted}
              multiline
              numberOfLines={3}
              textAlignVertical="top"
            />
            {altAddress.length > 0 && (
              <Pressable onPress={() => setAltAddress('')} style={styles.clearBtnTop} hitSlop={8}>
                <Ionicons name="close-circle" size={16} color={colors.textMuted} />
              </Pressable>
            )}
          </View>

          <Text style={styles.inputLabel}>Food Preference</Text>
          <View style={styles.dietRow}>
            {([['all', 'All'], ['veg', 'Veg only'], ['non_veg', 'Non-veg only']] as const).map(([key, label]) => (
              <PressableScale
                key={key}
                style={[styles.dietChip, dietaryPref === key && styles.dietChipActive]}
                onPress={() => setDietaryPref(key)}
              >
                {key !== 'all' && (
                  <View style={[styles.dietDot, { borderColor: key === 'veg' ? colors.success : colors.error }]}>
                    <View style={[styles.dietDotInner, { backgroundColor: key === 'veg' ? colors.success : colors.error }]} />
                  </View>
                )}
                <Text style={[styles.dietChipText, dietaryPref === key && styles.dietChipTextActive]}>{label}</Text>
              </PressableScale>
            ))}
          </View>
          <Text style={styles.dietHint}>
            {dietaryPref === 'veg' ? 'Non-veg items are hidden across menus.'
              : dietaryPref === 'non_veg' ? 'Only non-veg items are shown across menus.'
              : 'All items are shown.'}
          </Text>

          {dietaryPref === 'veg' && (
            <View style={styles.vegModeBox}>
              <Text style={styles.vegModeTitle}>See veg dishes from</Text>
              {([[false, 'All restaurants'], [true, 'Pure Veg restaurants only']] as const).map(([val, label]) => (
                <Pressable key={label} style={styles.radioLine} onPress={() => setVegOnlyRestaurants(val)}>
                  <Text style={styles.radioLabel}>{label}</Text>
                  <View style={[styles.radioOuter, vegOnlyRestaurants === val && styles.radioOuterOn]}>
                    {vegOnlyRestaurants === val && <View style={styles.radioInner} />}
                  </View>
                </Pressable>
              ))}

              <Text style={[styles.vegModeTitle, { marginTop: spacing.md }]}>Veg Mode days</Text>
              {([['all', 'All days'], ['select', 'Select days of the week']] as const).map(([val, label]) => (
                <Pressable key={val} style={styles.radioLine} onPress={() => setVegDaysMode(val)}>
                  <Text style={styles.radioLabel}>{label}</Text>
                  <View style={[styles.radioOuter, vegDaysMode === val && styles.radioOuterOn]}>
                    {vegDaysMode === val && <View style={styles.radioInner} />}
                  </View>
                </Pressable>
              ))}
              {vegDaysMode === 'select' && (
                <View style={styles.dayRow}>
                  {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, i) => {
                    const on = vegDays.includes(i);
                    return (
                      <PressableScale
                        key={i}
                        style={[styles.dayChip, on && styles.dayChipActive]}
                        onPress={() => { selectionTap(); setVegDays(p => (p.includes(i) ? p.filter(x => x !== i) : [...p, i])); }}
                      >
                        <Text style={[styles.dayChipText, on && styles.dayChipTextActive]}>{d}</Text>
                      </PressableScale>
                    );
                  })}
                </View>
              )}
            </View>
          )}

          <Button
            label="Save Profile"
            loading={savingProfile}
            onPress={saveProfile}
            fullWidth
            style={styles.saveBtn}
          />
        </Card>
        </FadeSlideIn>

        {/* Quick actions */}
        <FadeSlideIn delay={120}>
          <Card elevation="sm" noPadding style={styles.actionsCard}>
            <ActionRow icon="💰" label="OG Money" sub="Wallet balance, refunds & credits" onPress={() => navigation.navigate('OGMoney')} />
            <View style={styles.rowDivider} />
            <ActionRow icon="📦" label="My Orders" sub="View order history & tracking" onPress={() => navigation.getParent()?.navigate('TrackExploreTab', { screen: 'TrackExplore' })} />
            <View style={styles.rowDivider} />
            <ActionRow icon="💳" label="Payment Methods" sub="Manage saved cards" onPress={() => setShowPayments(true)} />
            <View style={styles.rowDivider} />
            <ActionRow icon="📍" label="Saved Addresses" sub="Manage delivery addresses" onPress={() => setShowAddresses(true)} />
          </Card>
        </FadeSlideIn>

        <PaymentMethodsModal visible={showPayments} onClose={() => setShowPayments(false)} />
        <SavedAddressesModal visible={showAddresses} onClose={() => setShowAddresses(false)} />

        {/* Legal & policies */}
        <FadeSlideIn delay={150}>
          <Card elevation="sm" noPadding style={styles.actionsCard}>
            <ActionRow icon="🛡️" label="Privacy Policy" sub="How we use your data" onPress={() => setLegalSection('privacy')} />
            <View style={styles.rowDivider} />
            <ActionRow icon="📄" label="Terms of Service" sub="The rules for using OG" onPress={() => setLegalSection('terms')} />
            <View style={styles.rowDivider} />
            <ActionRow icon="⚖️" label="Grievance & Support" sub="Raise a complaint or data request" onPress={() => setLegalSection('grievance')} />
            <View style={styles.rowDivider} />
            <ActionRow icon="🗑️" label="Delete Account" sub="Permanently delete your account & data" onPress={confirmDeleteAccount} />
          </Card>
        </FadeSlideIn>

        <LegalModal
          visible={legalSection !== null}
          section={legalSection ?? 'privacy'}
          onClose={() => setLegalSection(null)}
        />

        {/* Support */}
        <FadeSlideIn delay={180} style={{ gap: spacing.lg }}>
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Contact Support</Text>
          <Text style={styles.sectionSub}>We typically reply within 24 hours</Text>
        </View>
        <Card elevation="sm" style={styles.card}>
          <Text style={styles.inputLabel}>Category</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
            {CATEGORIES.map(c => (
              <PressableScale
                key={c}
                scaleTo={0.94}
                style={[styles.chip, category === c && styles.chipActive]}
                onPress={() => { selectionTap(); setCategory(c); }}
              >
                <Text style={[styles.chipText, category === c && styles.chipTextActive]}>{titleCase(c)}</Text>
              </PressableScale>
            ))}
          </ScrollView>
          <Text style={styles.inputLabel}>Subject</Text>
          <View style={wrapStyle('subject')}>
            <TextInput
              style={styles.inputInner}
              value={subject}
              onChangeText={setSubject}
              placeholder="Brief description of your issue"
              placeholderTextColor={colors.textMuted}
            />
            {subject.length > 0 && (
              <Pressable onPress={() => setSubject('')} style={styles.clearBtn} hitSlop={8}>
                <Ionicons name="close-circle" size={16} color={colors.textMuted} />
              </Pressable>
            )}
          </View>
          <Text style={styles.inputLabel}>Message</Text>
          <View style={wrapStyle('message', styles.inputWrapMultiline)}>
            <TextInput
              style={[styles.inputInner, styles.inputInnerMultiline]}
              value={message}
              onChangeText={setMessage}
              placeholder="Describe your issue in detail…"
              placeholderTextColor={colors.textMuted}
              multiline
              numberOfLines={5}
              textAlignVertical="top"
            />
            {message.length > 0 && (
              <Pressable onPress={() => setMessage('')} style={styles.clearBtnTop} hitSlop={8}>
                <Ionicons name="close-circle" size={16} color={colors.textMuted} />
              </Pressable>
            )}
          </View>
          <Button
            label="Submit Ticket"
            loading={sending}
            onPress={submitTicket}
            fullWidth
            style={styles.submitBtn}
          />
        </Card>
        </FadeSlideIn>

        <FadeSlideIn delay={240} style={{ gap: spacing.lg }}>
          <View style={styles.appInfo}>
            <Text style={styles.appName}>OG 🔥</Text>
            <Text style={styles.appVersion}>v1.0.0 • Customer App</Text>
          </View>

          <LogoutButton />
        </FadeSlideIn>
      </ScrollView>
    </SafeAreaView>
  );
}

function LogoutButton() {
  const { logout } = useAuth();
  function confirm() {
    Alert.alert('Sign Out', 'Are you sure you want to sign out?', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Sign Out', style: 'destructive', onPress: () => { warningFeedback(); logout(); } },
    ]);
  }
  return (
    <Button
      label="Sign Out"
      variant="secondary"
      fullWidth
      onPress={confirm}
      style={styles.logoutBtn}
      textStyle={styles.logoutText}
    />
  );
}

function ActionRow({ icon, label, sub, onPress }: { icon: string; label: string; sub: string; onPress?: () => void }) {
  return (
    <PressableScale haptic scaleTo={0.98} style={styles.actionRow} onPress={onPress}>
      <Text style={styles.actionIcon}>{icon}</Text>
      <View style={styles.actionBody}>
        <Text style={styles.actionLabel}>{label}</Text>
        <Text style={styles.actionSub}>{sub}</Text>
      </View>
      <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  scroll: { flex: 1 },
  content: { padding: spacing.lg, paddingBottom: spacing.xxxl, gap: spacing.lg },

  profileHeader: {
    flexDirection: 'row', alignItems: 'center', gap: spacing.lg,
    backgroundColor: colors.surface, borderRadius: radius.xl,
    padding: spacing.xl,
  },
  avatarWrap: { width: 72, height: 72, position: 'relative' },
  avatarRing: {
    width: 72, height: 72, borderRadius: 36,
    borderWidth: 2, borderColor: colors.primary,
    alignItems: 'center', justifyContent: 'center',
    backgroundColor: colors.surfaceSunken,
    ...shadows.glowSoft,
  },
  avatarImg: { width: 62, height: 62, borderRadius: 31 },
  avatar: {
    width: 62, height: 62, borderRadius: 31,
    backgroundColor: colors.primaryFaded,
    alignItems: 'center', justifyContent: 'center',
  },
  avatarText: { fontSize: 28, fontWeight: fontWeights.heavy, color: colors.primary },
  camerabadge: {
    position: 'absolute', bottom: 0, right: 0,
    width: 22, height: 22, borderRadius: 11,
    backgroundColor: colors.primary,
    alignItems: 'center', justifyContent: 'center',
    borderWidth: 1.5, borderColor: colors.bg,
  },
  profileInfo: { flex: 1, gap: 4 },
  profileName: { fontSize: 18, fontWeight: fontWeights.heavy, color: colors.text, letterSpacing: letterSpacing.snug },
  profilePhone: { ...typography.sm, color: colors.textSub },

  sectionHeader: { gap: 4 },
  sectionTitle: { fontSize: 18, fontWeight: fontWeights.heavy, color: colors.text, letterSpacing: letterSpacing.snug },
  sectionSub: { ...typography.sm, color: colors.textSub },

  card: {
    borderRadius: radius.xl,
    gap: spacing.md,
  },
  nameRow: { flexDirection: 'row', gap: spacing.md },
  nameField: { flex: 1, gap: spacing.xs },
  inputLabel: { fontSize: 13, fontWeight: fontWeights.bold, color: colors.textSub },
  inputWrap: {
    flexDirection: 'row', alignItems: 'center',
    backgroundColor: colors.surface, borderRadius: radius.sm,
    borderWidth: 1.5, borderColor: colors.border,
  },
  inputWrapFocused: {
    borderColor: colors.primary,
    ...shadows.glowSoft,
  },
  inputWrapMultiline: { alignItems: 'flex-start' },
  inputWrapLocked: { paddingHorizontal: spacing.md, paddingVertical: spacing.md },
  inputInner: {
    flex: 1, paddingHorizontal: spacing.md, paddingVertical: spacing.md,
    color: colors.text, fontSize: 15,
  },
  inputInnerMultiline: { minHeight: 80 },
  inputLockedText: { flex: 1, color: colors.textMuted, fontSize: 15 },
  clearBtn: { paddingRight: spacing.sm },
  clearBtnTop: { paddingRight: spacing.sm, paddingTop: spacing.md },
  saveBtn: { marginTop: spacing.xs },
  dietRow: { flexDirection: 'row', gap: spacing.sm, marginTop: 2 },
  dietChip: {
    flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
    paddingVertical: 10, borderRadius: radius.md, borderWidth: 1,
    borderColor: colors.border, backgroundColor: colors.surface,
  },
  dietChipActive: { borderColor: colors.primary, backgroundColor: colors.primaryFaded ?? colors.surface },
  dietChipText: { fontSize: 13, fontWeight: fontWeights.bold, color: colors.textSub },
  dietChipTextActive: { color: colors.primary },
  dietDot: { width: 13, height: 13, borderRadius: 3, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  dietDotInner: { width: 6, height: 6, borderRadius: 3 },
  dietHint: { fontSize: 11.5, color: colors.textMuted, marginTop: 6, marginBottom: 2 },
  vegModeBox: { marginTop: spacing.md, backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, padding: spacing.md },
  vegModeTitle: { fontSize: 13, fontWeight: fontWeights.bold, color: colors.text, marginBottom: 4 },
  radioLine: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  radioLabel: { fontSize: 14, color: colors.text },
  radioOuter: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: colors.textMuted, alignItems: 'center', justifyContent: 'center' },
  radioOuterOn: { borderColor: colors.success },
  radioInner: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.success },
  dayRow: { flexDirection: 'row', gap: 8, marginTop: 12, flexWrap: 'wrap' },
  dayChip: { width: 38, height: 38, borderRadius: 19, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' },
  dayChipActive: { backgroundColor: colors.success, borderColor: colors.success },
  dayChipText: { fontSize: 13, fontWeight: fontWeights.bold, color: colors.textSub },
  dayChipTextActive: { color: colors.onPrimary },

  actionsCard: {
    borderRadius: radius.xl,
    overflow: 'hidden',
  },
  actionRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.lg },
  rowDivider: { height: 1, backgroundColor: colors.border, marginHorizontal: spacing.lg },
  actionIcon: { fontSize: 22, width: 32, textAlign: 'center' },
  actionBody: { flex: 1 },
  actionLabel: { fontSize: 15, fontWeight: fontWeights.bold, color: colors.text },
  actionSub: { ...typography.sm, color: colors.textSub, marginTop: 2 },

  chipRow: { flexDirection: 'row', gap: spacing.sm },
  chip: {
    borderWidth: 1, borderColor: colors.border, borderRadius: radius.full,
    paddingVertical: spacing.xs + 2, paddingHorizontal: spacing.md,
    backgroundColor: colors.surface,
  },
  chipActive: {
    borderColor: colors.primary,
    backgroundColor: colors.primaryFaded,
    ...shadows.glowSoft,
  },
  chipText: { color: colors.textSub, fontWeight: fontWeights.semibold, fontSize: 13 },
  chipTextActive: { color: colors.primary, fontWeight: fontWeights.bold },

  submitBtn: { marginTop: spacing.xs },

  appInfo: { alignItems: 'center', gap: 4 },
  appName: { fontSize: 16, fontWeight: fontWeights.heavy, color: colors.textSub },
  appVersion: { ...typography.sm, color: colors.textMuted },

  logoutBtn: { borderColor: colors.error },
  logoutText: { color: colors.error },
});
