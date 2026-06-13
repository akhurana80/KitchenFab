import React, { useState } from 'react';
import {
  KeyboardAvoidingView, Platform, StyleSheet,
  Text, TextInput, View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { api } from '../../api';
import { showToast } from '../../components/Toast';
import { successFeedback } from '../../utils/haptics';
import { consumePendingTableNumber } from '../../utils/tableLink';
import { colors, fontWeights, letterSpacing, modeMeta, radius, shadows, spacing, typography } from '../../theme';
import { Badge, Button, Celebration, FadeSlideIn } from '../../components/ui';
import type { QuickDineInTableScreenProps } from '../../navigation/types';

export default function QuickDineInTableScreen({ navigation, route }: QuickDineInTableScreenProps) {
  const { orderId, totalPaise, prefillTable } = route.params;
  // Table QR scans prefill the table number (route param or pending deep link).
  const [tableNumber, setTableNumber] = useState(() => prefillTable ?? consumePendingTableNumber() ?? '');
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(false);
  const [celebrate, setCelebrate] = useState(false);

  async function confirmTable() {
    const trimmed = tableNumber.trim();
    if (!trimmed) {
      showToast({ message: 'Enter your table number', type: 'error' });
      return;
    }
    setLoading(true);
    try {
      await api.setOrderTable(orderId, trimmed);
      successFeedback();
      setDone(true);
      setCelebrate(true);
    } catch (e) {
      showToast({ message: e instanceof Error ? e.message : 'Could not set table', type: 'error' });
    } finally {
      setLoading(false);
    }
  }

  if (done) {
    return (
      <SafeAreaView style={styles.safe}>
        <View style={styles.doneContainer}>
          <FadeSlideIn fromY={20} style={styles.doneInner}>
            <View style={styles.doneIconWrap}>
              <Text style={styles.doneEmoji}>⚡</Text>
            </View>
            <Badge
              label="Order confirmed"
              color={colors.success}
              icon={<Ionicons name="checkmark-circle" size={12} color={colors.success} />}
              style={styles.doneBadge}
            />
            <Text style={styles.doneTitle}>You're all set!</Text>
            <Text style={styles.doneSub}>
              Table {tableNumber} · ₹{Math.round(totalPaise / 100)}
            </Text>
            <Text style={styles.doneDesc}>
              The kitchen has your order. Sit back — your food is on its way to your table.
              Payment will be charged once your food is served.
            </Text>
            <Button
              label="Track Order"
              size="lg"
              leftIcon={<Ionicons name="navigate-outline" size={18} color={colors.onPrimary} />}
              style={styles.doneBtn}
              onPress={() => navigation.getParent()?.navigate('TrackExploreTab', {
                screen: 'OrderDetail',
                params: { orderId },
              })}
            />
          </FadeSlideIn>
        </View>
        <Celebration
          visible={celebrate}
          accent={modeMeta.quick_dine_in.color}
          onDone={() => setCelebrate(false)}
        />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <FadeSlideIn style={styles.container}>
          <View style={styles.iconRow}>
            <View style={styles.iconWrap}>
              <Text style={styles.icon}>🪑</Text>
            </View>
          </View>

          <Text style={styles.title}>Which table are you at?</Text>
          <Text style={styles.sub}>
            Look for the table number on the card or QR stand at your table.
          </Text>

          <View style={styles.inputWrap}>
            <Ionicons name="grid-outline" size={20} color={colors.textMuted} style={styles.inputIcon} />
            <TextInput
              style={styles.input}
              value={tableNumber}
              onChangeText={setTableNumber}
              placeholder="e.g. T4 or 12"
              placeholderTextColor={colors.textMuted}
              autoFocus
              returnKeyType="done"
              onSubmitEditing={confirmTable}
            />
          </View>

          <Button
            label="Confirm Table"
            size="lg"
            fullWidth
            loading={loading}
            disabled={!tableNumber.trim()}
            style={styles.confirmBtn}
            onPress={confirmTable}
          />

          <Text style={styles.hint}>
            Once confirmed, your food will be brought to this table.
          </Text>
        </FadeSlideIn>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  flex: { flex: 1 },
  container: {
    flex: 1, padding: 28, justifyContent: 'center',
  },
  iconRow: { alignItems: 'center', marginBottom: 28 },
  iconWrap: {
    width: 80, height: 80, borderRadius: 40,
    backgroundColor: colors.primaryFaded,
    alignItems: 'center', justifyContent: 'center',
    borderWidth: 2, borderColor: colors.primary + '40',
    ...shadows.glowSoft,
  },
  icon: { fontSize: 36 },
  title: {
    fontSize: 26, fontWeight: fontWeights.heavy, color: colors.text,
    textAlign: 'center', marginBottom: 10, letterSpacing: letterSpacing.tight,
  },
  sub: {
    ...typography.base, color: colors.textMuted,
    textAlign: 'center', marginBottom: 32,
  },
  inputWrap: {
    flexDirection: 'row', alignItems: 'center',
    backgroundColor: colors.surface,
    borderWidth: 1.5, borderColor: colors.border,
    borderRadius: radius.lg, paddingHorizontal: spacing.lg, marginBottom: spacing.xl,
  },
  inputIcon: { marginRight: 10 },
  input: {
    flex: 1, fontSize: 20, fontWeight: fontWeights.bold,
    color: colors.text, paddingVertical: spacing.lg,
    letterSpacing: letterSpacing.widest,
  },
  confirmBtn: { marginBottom: spacing.lg },
  hint: {
    ...typography.sm, color: colors.textMuted,
    textAlign: 'center',
  },
  // Done state
  doneContainer: {
    flex: 1, justifyContent: 'center', padding: spacing.xxxl,
  },
  doneInner: { alignItems: 'center' },
  doneIconWrap: {
    width: 100, height: 100, borderRadius: 50,
    backgroundColor: colors.primaryFaded,
    alignItems: 'center', justifyContent: 'center',
    borderWidth: 2, borderColor: colors.primary + '50',
    marginBottom: spacing.xxl,
    ...shadows.glow,
  },
  doneEmoji: { fontSize: 48 },
  doneBadge: { marginBottom: spacing.lg },
  doneTitle: {
    fontSize: 28, fontWeight: fontWeights.heavy, color: colors.text,
    marginBottom: spacing.sm, letterSpacing: letterSpacing.tight,
  },
  doneSub: {
    ...typography.base, color: colors.primary, fontWeight: fontWeights.bold,
    marginBottom: spacing.lg,
  },
  doneDesc: {
    ...typography.base, color: colors.textMuted,
    textAlign: 'center', lineHeight: 23, marginBottom: 36,
  },
  doneBtn: { minWidth: 200 },
});
