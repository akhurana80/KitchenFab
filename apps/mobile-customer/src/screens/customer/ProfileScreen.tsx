import React, { useState } from 'react';
import {
  Pressable, ScrollView, StyleSheet, Text, TextInput, View, Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { api } from '../../api';
import { useAuth } from '../../context/AuthContext';
import { showToast } from '../../components/Toast';
import { PaymentMethodsModal } from '../../components/PaymentMethodsModal';
import { SavedAddressesModal } from '../../components/SavedAddressesModal';
import { colors, radius, spacing, typography } from '../../theme';
import type { ProfileScreenProps } from '../../navigation/types';

type SupportCategory = 'general' | 'order' | 'payment' | 'delivery' | 'other';

const CATEGORIES: SupportCategory[] = ['general', 'order', 'payment', 'delivery', 'other'];

function titleCase(s: string) {
  return s.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
}

export default function ProfileScreen({ navigation }: ProfileScreenProps) {
  const { phone, logout } = useAuth();
  const [category, setCategory] = useState<SupportCategory>('general');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);
  const [showPayments, setShowPayments] = useState(false);
  const [showAddresses, setShowAddresses] = useState(false);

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

  function confirmLogout() {
    Alert.alert('Sign Out', 'Are you sure you want to sign out?', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Sign Out', style: 'destructive', onPress: logout },
    ]);
  }

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        {/* Profile header */}
        <View style={styles.profileHeader}>
          <View style={styles.avatar}>
            <Text style={styles.avatarText}>👤</Text>
          </View>
          <View style={styles.profileInfo}>
            <Text style={styles.profileName}>AmberKitchen Customer</Text>
            <Text style={styles.profilePhone}>{phone || 'Not available'}</Text>
          </View>
        </View>

        {/* Quick actions */}
        <View style={styles.actionsCard}>
          <ActionRow icon="📦" label="My Orders" sub="View order history" onPress={() => navigation.navigate('OrdersTab', { screen: 'Orders' })} />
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
          {/* Category */}
          <Text style={styles.inputLabel}>Category</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
            {CATEGORIES.map(c => (
              <Pressable
                key={c}
                style={[styles.chip, category === c && styles.chipActive]}
                onPress={() => setCategory(c)}
              >
                <Text style={[styles.chipText, category === c && styles.chipTextActive]}>
                  {titleCase(c)}
                </Text>
              </Pressable>
            ))}
          </ScrollView>

          {/* Subject */}
          <Text style={styles.inputLabel}>Subject</Text>
          <TextInput
            style={styles.input}
            value={subject}
            onChangeText={setSubject}
            placeholder="Brief description of your issue"
            placeholderTextColor={colors.textMuted}
          />

          {/* Message */}
          <Text style={styles.inputLabel}>Message</Text>
          <TextInput
            style={[styles.input, styles.inputMultiline]}
            value={message}
            onChangeText={setMessage}
            placeholder="Describe your issue in detail…"
            placeholderTextColor={colors.textMuted}
            multiline
            numberOfLines={5}
            textAlignVertical="top"
          />

          <Pressable
            style={[styles.submitBtn, sending && styles.submitBtnDisabled]}
            onPress={submitTicket}
            disabled={sending}
          >
            <Text style={styles.submitBtnText}>{sending ? 'Sending…' : 'Submit Ticket'}</Text>
          </Pressable>
        </View>

        {/* App info */}
        <View style={styles.appInfo}>
          <Text style={styles.appName}>AmberKitchen</Text>
          <Text style={styles.appVersion}>v1.0.0 • Customer App</Text>
        </View>

        {/* Logout */}
        <Pressable style={styles.logoutBtn} onPress={confirmLogout}>
          <Text style={styles.logoutText}>Sign Out</Text>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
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
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.lg,
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.xl,
  },
  avatar: {
    width: 64, height: 64, borderRadius: 32,
    backgroundColor: colors.primaryFaded,
    borderWidth: 2, borderColor: colors.primary,
    alignItems: 'center', justifyContent: 'center',
  },
  avatarText: { fontSize: 30 },
  profileInfo: { flex: 1, gap: 4 },
  profileName: { fontSize: 18, fontWeight: '800', color: colors.text },
  profilePhone: { ...typography.sm, color: colors.textSub },

  actionsCard: {
    backgroundColor: colors.card,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
  },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.lg,
  },
  rowDivider: { height: 1, backgroundColor: colors.border, marginHorizontal: spacing.lg },
  actionIcon: { fontSize: 22, width: 32, textAlign: 'center' },
  actionBody: { flex: 1 },
  actionLabel: { fontSize: 15, fontWeight: '700', color: colors.text },
  actionSub: { ...typography.sm, color: colors.textSub, marginTop: 2 },
  actionArrow: { color: colors.textMuted, fontSize: 22, fontWeight: '300' },

  sectionHeader: { gap: 4 },
  sectionTitle: { fontSize: 18, fontWeight: '800', color: colors.text },
  sectionSub: { ...typography.sm, color: colors.textSub },

  card: {
    backgroundColor: colors.card,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
    gap: spacing.md,
  },
  inputLabel: { fontSize: 13, fontWeight: '700', color: colors.textSub },
  chipRow: { flexDirection: 'row', gap: spacing.sm },
  chip: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.full,
    paddingVertical: spacing.xs,
    paddingHorizontal: spacing.md,
    backgroundColor: colors.surface,
  },
  chipActive: { borderColor: colors.primary, backgroundColor: colors.primaryFaded },
  chipText: { color: colors.textSub, fontWeight: '600', fontSize: 13 },
  chipTextActive: { color: colors.primary },

  input: {
    backgroundColor: colors.surface,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    color: colors.text,
    fontSize: 15,
  },
  inputMultiline: { minHeight: 100 },

  submitBtn: {
    backgroundColor: colors.primary,
    borderRadius: radius.md,
    paddingVertical: spacing.lg,
    alignItems: 'center',
    marginTop: spacing.xs,
  },
  submitBtnDisabled: { opacity: 0.6 },
  submitBtnText: { color: '#fff', fontWeight: '800', fontSize: 15 },

  appInfo: { alignItems: 'center', gap: 4 },
  appName: { fontSize: 16, fontWeight: '800', color: colors.textSub },
  appVersion: { ...typography.sm, color: colors.textMuted },

  logoutBtn: {
    borderWidth: 1.5,
    borderColor: colors.error,
    borderRadius: radius.lg,
    paddingVertical: spacing.lg,
    alignItems: 'center',
  },
  logoutText: { color: colors.error, fontWeight: '700', fontSize: 15 },
});
