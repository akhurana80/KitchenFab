import React, { useState } from 'react';
import {
  KeyboardAvoidingView, Platform, Pressable, StyleSheet,
  Text, TextInput, View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { api } from '../../api';
import { showToast } from '../../components/Toast';
import { successFeedback } from '../../utils/haptics';
import { colors } from '../../theme';
import type { QuickDineInTableScreenProps } from '../../navigation/types';

const AMBER = '#d97706';

export default function QuickDineInTableScreen({ navigation, route }: QuickDineInTableScreenProps) {
  const { orderId, totalPaise } = route.params;
  const [tableNumber, setTableNumber] = useState('');
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(false);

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
          <View style={styles.doneIconWrap}>
            <Text style={styles.doneEmoji}>⚡</Text>
          </View>
          <Text style={styles.doneTitle}>You're all set!</Text>
          <Text style={styles.doneSub}>
            Table {tableNumber} · ₹{Math.round(totalPaise / 100)}
          </Text>
          <Text style={styles.doneDesc}>
            The kitchen has your order. Sit back — your food is on its way to your table.
            Payment will be charged once your food is served.
          </Text>
          <Pressable
            style={styles.doneBtn}
            onPress={() => navigation.getParent()?.navigate('TrackExploreTab', {
              screen: 'OrderDetail',
              params: { orderId },
            })}
          >
            <Text style={styles.doneBtnText}>Track Order</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={styles.container}>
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

          <Pressable
            style={[styles.confirmBtn, (loading || !tableNumber.trim()) && styles.confirmBtnDisabled]}
            onPress={confirmTable}
            disabled={loading || !tableNumber.trim()}
          >
            <Text style={styles.confirmBtnText}>
              {loading ? 'Confirming…' : 'Confirm Table'}
            </Text>
          </Pressable>

          <Text style={styles.hint}>
            Once confirmed, your food will be brought to this table.
          </Text>
        </View>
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
    backgroundColor: AMBER + '18',
    alignItems: 'center', justifyContent: 'center',
    borderWidth: 2, borderColor: AMBER + '40',
  },
  icon: { fontSize: 36 },
  title: {
    fontSize: 26, fontWeight: '800', color: colors.text,
    textAlign: 'center', marginBottom: 10, letterSpacing: -0.5,
  },
  sub: {
    fontSize: 15, color: colors.textMuted,
    textAlign: 'center', lineHeight: 22, marginBottom: 32,
  },
  inputWrap: {
    flexDirection: 'row', alignItems: 'center',
    backgroundColor: colors.surface,
    borderWidth: 1.5, borderColor: colors.border,
    borderRadius: 14, paddingHorizontal: 16, marginBottom: 20,
  },
  inputIcon: { marginRight: 10 },
  input: {
    flex: 1, fontSize: 20, fontWeight: '700',
    color: colors.text, paddingVertical: 16,
    letterSpacing: 1,
  },
  confirmBtn: {
    backgroundColor: AMBER, borderRadius: 14,
    paddingVertical: 17, alignItems: 'center', marginBottom: 16,
  },
  confirmBtnDisabled: { opacity: 0.45 },
  confirmBtnText: { color: '#000', fontSize: 16, fontWeight: '800' },
  hint: {
    fontSize: 13, color: colors.textMuted,
    textAlign: 'center', lineHeight: 19,
  },
  // Done state
  doneContainer: {
    flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32,
  },
  doneIconWrap: {
    width: 100, height: 100, borderRadius: 50,
    backgroundColor: AMBER + '18',
    alignItems: 'center', justifyContent: 'center',
    borderWidth: 2, borderColor: AMBER + '50',
    marginBottom: 28,
  },
  doneEmoji: { fontSize: 48 },
  doneTitle: {
    fontSize: 28, fontWeight: '800', color: colors.text,
    marginBottom: 8, letterSpacing: -0.5,
  },
  doneSub: {
    fontSize: 15, color: AMBER, fontWeight: '700',
    marginBottom: 16,
  },
  doneDesc: {
    fontSize: 15, color: colors.textMuted,
    textAlign: 'center', lineHeight: 23, marginBottom: 36,
  },
  doneBtn: {
    backgroundColor: AMBER, borderRadius: 14,
    paddingVertical: 16, paddingHorizontal: 40, alignItems: 'center',
  },
  doneBtnText: { color: '#000', fontSize: 16, fontWeight: '800' },
});
