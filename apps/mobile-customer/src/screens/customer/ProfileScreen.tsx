import React, { useEffect, useState } from 'react';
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
import { colors, radius, spacing, typography } from '../../theme';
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
  const { phone, profile, refreshProfile } = useAuth();

  const [firstName, setFirstName] = useState(profile?.first_name ?? '');
  const [lastName, setLastName] = useState(profile?.last_name ?? '');
  const [address, setAddress] = useState(profile?.default_address ?? '');
  const [dob, setDob] = useState(isoToDMY(profile?.date_of_birth ?? ''));
  const [savingProfile, setSavingProfile] = useState(false);
  const [photoUri, setPhotoUri] = useState<string | null>(null);

  const [category, setCategory] = useState<SupportCategory>('general');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);
  const [showPayments, setShowPayments] = useState(false);
  const [showAddresses, setShowAddresses] = useState(false);

  useEffect(() => {
    SecureStore.getItemAsync(PHOTO_KEY).then(uri => { if (uri) setPhotoUri(uri); }).catch(() => {});
  }, []);

  useEffect(() => {
    if (profile) {
      setFirstName(profile.first_name ?? '');
      setLastName(profile.last_name ?? '');
      setAddress(profile.default_address ?? '');
      setDob(isoToDMY(profile.date_of_birth ?? ''));
    }
  }, [profile]);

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
      await api.updateProfile({
        first_name: firstName.trim() || undefined,
        last_name: lastName.trim() || undefined,
        default_address: address.trim() || undefined,
        date_of_birth: dmyToIso(dob.trim()) || undefined,
      });
      await refreshProfile();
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
      <ScrollView style={styles.scroll} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>

        {/* Profile header */}
        <View style={styles.profileHeader}>
          <Pressable style={styles.avatarWrap} onPress={pickPhoto}>
            {photoUri ? (
              <Image source={{ uri: photoUri }} style={styles.avatarImg} />
            ) : (
              <View style={styles.avatar}>
                <Text style={styles.avatarText}>
                  {profile?.first_name ? profile.first_name[0].toUpperCase() : '👤'}
                </Text>
              </View>
            )}
            <View style={styles.camerabadge}>
              <Ionicons name="camera" size={11} color="#fff" />
            </View>
          </Pressable>
          <View style={styles.profileInfo}>
            <Text style={styles.profileName}>{displayName}</Text>
            <Text style={styles.profilePhone}>{phone || 'Not available'}</Text>
          </View>
        </View>

        {/* Edit Profile */}
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Edit Profile</Text>
        </View>
        <View style={styles.card}>
          <View style={styles.nameRow}>
            <View style={styles.nameField}>
              <Text style={styles.inputLabel}>First Name</Text>
              <View style={styles.inputWrap}>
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
              <View style={styles.inputWrap}>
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

          <Text style={styles.inputLabel}>Date of Birth</Text>
          <View style={styles.inputWrap}>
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
          <View style={[styles.inputWrap, styles.inputWrapMultiline]}>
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

          <Pressable
            style={[styles.saveBtn, savingProfile && styles.saveBtnDisabled]}
            onPress={saveProfile}
            disabled={savingProfile}
          >
            <Text style={styles.saveBtnText}>{savingProfile ? 'Saving…' : 'Save Profile'}</Text>
          </Pressable>
        </View>

        {/* Quick actions */}
        <View style={styles.actionsCard}>
          <ActionRow icon="📦" label="My Orders" sub="View order history & tracking" onPress={() => navigation.navigate('TrackExploreTab', { screen: 'TrackExplore' })} />
          <View style={styles.rowDivider} />
          <ActionRow icon="💳" label="Payment Methods" sub="Manage saved cards" onPress={() => setShowPayments(true)} />
          <View style={styles.rowDivider} />
          <ActionRow icon="📍" label="Saved Addresses" sub="Manage delivery addresses" onPress={() => setShowAddresses(true)} />
        </View>

        <PaymentMethodsModal visible={showPayments} onClose={() => setShowPayments(false)} />
        <SavedAddressesModal visible={showAddresses} onClose={() => setShowAddresses(false)} />

        {/* Support */}
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Contact Support</Text>
          <Text style={styles.sectionSub}>We typically reply within 24 hours</Text>
        </View>
        <View style={styles.card}>
          <Text style={styles.inputLabel}>Category</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
            {CATEGORIES.map(c => (
              <Pressable key={c} style={[styles.chip, category === c && styles.chipActive]} onPress={() => setCategory(c)}>
                <Text style={[styles.chipText, category === c && styles.chipTextActive]}>{titleCase(c)}</Text>
              </Pressable>
            ))}
          </ScrollView>
          <Text style={styles.inputLabel}>Subject</Text>
          <View style={styles.inputWrap}>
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
          <View style={[styles.inputWrap, styles.inputWrapMultiline]}>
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
          <Pressable style={[styles.submitBtn, sending && styles.submitBtnDisabled]} onPress={submitTicket} disabled={sending}>
            <Text style={styles.submitBtnText}>{sending ? 'Sending…' : 'Submit Ticket'}</Text>
          </Pressable>
        </View>

        <View style={styles.appInfo}>
          <Text style={styles.appName}>AmberKitchen</Text>
          <Text style={styles.appVersion}>v1.0.0 • Customer App</Text>
        </View>

        <LogoutButton />
      </ScrollView>
    </SafeAreaView>
  );
}

function LogoutButton() {
  const { logout } = useAuth();
  function confirm() {
    Alert.alert('Sign Out', 'Are you sure you want to sign out?', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Sign Out', style: 'destructive', onPress: logout },
    ]);
  }
  return (
    <Pressable style={styles.logoutBtn} onPress={confirm}>
      <Text style={styles.logoutText}>Sign Out</Text>
    </Pressable>
  );
}

function ActionRow({ icon, label, sub, onPress }: { icon: string; label: string; sub: string; onPress?: () => void }) {
  return (
    <Pressable style={({ pressed }) => [styles.actionRow, pressed && { opacity: 0.7 }]} onPress={onPress}>
      <Text style={styles.actionIcon}>{icon}</Text>
      <View style={styles.actionBody}>
        <Text style={styles.actionLabel}>{label}</Text>
        <Text style={styles.actionSub}>{sub}</Text>
      </View>
      <Text style={styles.actionArrow}>›</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  scroll: { flex: 1 },
  content: { padding: spacing.lg, paddingBottom: spacing.xxxl, gap: spacing.lg },

  profileHeader: {
    flexDirection: 'row', alignItems: 'center', gap: spacing.lg,
    backgroundColor: colors.surface, borderRadius: radius.xl,
    borderWidth: 1, borderColor: colors.border, padding: spacing.xl,
  },
  avatarWrap: { width: 64, height: 64, position: 'relative' },
  avatarImg: {
    width: 64, height: 64, borderRadius: 32,
    borderWidth: 2, borderColor: colors.primary,
  },
  avatar: {
    width: 64, height: 64, borderRadius: 32,
    backgroundColor: colors.primaryFaded,
    borderWidth: 2, borderColor: colors.primary,
    alignItems: 'center', justifyContent: 'center',
  },
  avatarText: { fontSize: 28, fontWeight: '800', color: colors.primary },
  camerabadge: {
    position: 'absolute', bottom: 0, right: 0,
    width: 20, height: 20, borderRadius: 10,
    backgroundColor: colors.primary,
    alignItems: 'center', justifyContent: 'center',
    borderWidth: 1.5, borderColor: colors.bg,
  },
  profileInfo: { flex: 1, gap: 4 },
  profileName: { fontSize: 18, fontWeight: '800', color: colors.text },
  profilePhone: { ...typography.sm, color: colors.textSub },

  sectionHeader: { gap: 4 },
  sectionTitle: { fontSize: 18, fontWeight: '800', color: colors.text },
  sectionSub: { ...typography.sm, color: colors.textSub },

  card: {
    backgroundColor: colors.card, borderRadius: radius.xl,
    borderWidth: 1, borderColor: colors.border,
    padding: spacing.lg, gap: spacing.md,
  },
  nameRow: { flexDirection: 'row', gap: spacing.md },
  nameField: { flex: 1, gap: spacing.xs },
  inputLabel: { fontSize: 13, fontWeight: '700', color: colors.textSub },
  inputWrap: {
    flexDirection: 'row', alignItems: 'center',
    backgroundColor: colors.surface, borderRadius: radius.sm,
    borderWidth: 1, borderColor: colors.border,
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
  saveBtn: {
    backgroundColor: colors.primary, borderRadius: radius.md,
    paddingVertical: spacing.lg, alignItems: 'center',
  },
  saveBtnDisabled: { opacity: 0.6 },
  saveBtnText: { color: '#fff', fontWeight: '800', fontSize: 15 },

  actionsCard: {
    backgroundColor: colors.card, borderRadius: radius.xl,
    borderWidth: 1, borderColor: colors.border, overflow: 'hidden',
  },
  actionRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.lg },
  rowDivider: { height: 1, backgroundColor: colors.border, marginHorizontal: spacing.lg },
  actionIcon: { fontSize: 22, width: 32, textAlign: 'center' },
  actionBody: { flex: 1 },
  actionLabel: { fontSize: 15, fontWeight: '700', color: colors.text },
  actionSub: { ...typography.sm, color: colors.textSub, marginTop: 2 },
  actionArrow: { color: colors.textMuted, fontSize: 22, fontWeight: '300' },

  chipRow: { flexDirection: 'row', gap: spacing.sm },
  chip: {
    borderWidth: 1, borderColor: colors.border, borderRadius: radius.full,
    paddingVertical: spacing.xs, paddingHorizontal: spacing.md,
    backgroundColor: colors.surface,
  },
  chipActive: { borderColor: colors.primary, backgroundColor: colors.primaryFaded },
  chipText: { color: colors.textSub, fontWeight: '600', fontSize: 13 },
  chipTextActive: { color: colors.primary },

  submitBtn: {
    backgroundColor: colors.primary, borderRadius: radius.md,
    paddingVertical: spacing.lg, alignItems: 'center', marginTop: spacing.xs,
  },
  submitBtnDisabled: { opacity: 0.6 },
  submitBtnText: { color: '#fff', fontWeight: '800', fontSize: 15 },

  appInfo: { alignItems: 'center', gap: 4 },
  appName: { fontSize: 16, fontWeight: '800', color: colors.textSub },
  appVersion: { ...typography.sm, color: colors.textMuted },

  logoutBtn: {
    borderWidth: 1.5, borderColor: colors.error,
    borderRadius: radius.lg, paddingVertical: spacing.lg, alignItems: 'center',
  },
  logoutText: { color: colors.error, fontWeight: '700', fontSize: 15 },
});
