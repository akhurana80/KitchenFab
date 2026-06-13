import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert, KeyboardAvoidingView, Modal, Platform, Pressable,
  ScrollView, StyleSheet, Text, TextInput, View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as SecureStore from 'expo-secure-store';
import { colors, fontWeights, letterSpacing, radius, shadows, spacing, typography } from '../theme';
import { Badge, Button, EmptyState, FadeSlideIn, PressableScale } from './ui';
import { lightImpact, selectionTap, warningFeedback } from '../utils/haptics';

const STORE_KEY = 'amber_saved_addresses_v1';

interface SavedAddress {
  id: string;
  label: string;
  address: string;
  isDefault: boolean;
}

async function loadAddresses(): Promise<SavedAddress[]> {
  try {
    const raw = await SecureStore.getItemAsync(STORE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

async function saveAddresses(addresses: SavedAddress[]): Promise<void> {
  await SecureStore.setItemAsync(STORE_KEY, JSON.stringify(addresses));
}

function genId(): string {
  return Math.random().toString(36).slice(2) + Date.now().toString(36);
}

type ModalView = 'list' | 'add';

interface Props {
  visible: boolean;
  onClose: () => void;
  onSelect?: (address: string) => void;
}

export function SavedAddressesModal({ visible, onClose, onSelect }: Props) {
  const [view, setView] = useState<ModalView>('list');
  const [addresses, setAddresses] = useState<SavedAddress[]>([]);
  const [loading, setLoading] = useState(true);
  const [label, setLabel] = useState('');
  const [address, setAddress] = useState('');
  const [saving, setSaving] = useState(false);

  const refresh = useCallback(async () => {
    setLoading(true);
    const a = await loadAddresses();
    setAddresses(a);
    setLoading(false);
  }, []);

  useEffect(() => {
    if (visible) { refresh(); setView('list'); resetForm(); }
  }, [visible, refresh]);

  function resetForm() { setLabel(''); setAddress(''); }

  async function handleAdd() {
    if (!address.trim()) { Alert.alert('Required', 'Enter an address.'); return; }
    setSaving(true);
    const newAddr: SavedAddress = {
      id: genId(),
      label: label.trim() || 'Address',
      address: address.trim(),
      isDefault: addresses.length === 0,
    };
    const updated = [...addresses, newAddr];
    await saveAddresses(updated);
    setAddresses(updated);
    setSaving(false);
    resetForm();
    setView('list');
  }

  async function handleDelete(id: string) {
    warningFeedback();
    Alert.alert('Remove Address', 'Remove this saved address?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove', style: 'destructive', onPress: async () => {
          let updated = addresses.filter(a => a.id !== id);
          if (updated.length > 0 && !updated.some(a => a.isDefault)) {
            updated = updated.map((a, i) => ({ ...a, isDefault: i === 0 }));
          }
          await saveAddresses(updated);
          setAddresses(updated);
        },
      },
    ]);
  }

  async function handleSetDefault(id: string) {
    selectionTap();
    const updated = addresses.map(a => ({ ...a, isDefault: a.id === id }));
    await saveAddresses(updated);
    setAddresses(updated);
  }

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <KeyboardAvoidingView style={styles.root} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        {/* Grabber */}
        <View style={styles.handle} />

        {/* Header */}
        <View style={styles.header}>
          {view === 'add' ? (
            <Pressable onPress={() => { lightImpact(); setView('list'); resetForm(); }} hitSlop={8}>
              <Ionicons name="arrow-back" size={24} color={colors.text} />
            </Pressable>
          ) : (
            <Pressable onPress={() => { lightImpact(); onClose(); }} hitSlop={8}>
              <Ionicons name="close" size={24} color={colors.text} />
            </Pressable>
          )}
          <Text style={styles.headerTitle}>
            {view === 'list' ? 'Saved Addresses' : 'Add Address'}
          </Text>
          {view === 'list' ? (
            <Pressable onPress={() => { lightImpact(); setView('add'); }} hitSlop={8}>
              <Ionicons name="add-circle-outline" size={26} color={colors.primary} />
            </Pressable>
          ) : (
            <View style={{ width: 26 }} />
          )}
        </View>

        {view === 'list' ? (
          <ScrollView style={styles.scroll} contentContainerStyle={styles.listContent} showsVerticalScrollIndicator={false}>
            {loading ? (
              <View style={styles.loadingState}>
                <Text style={styles.loadingText}>Loading…</Text>
              </View>
            ) : addresses.length === 0 ? (
              <EmptyState
                icon={<Ionicons name="location-outline" size={36} color={colors.primary} />}
                title="No saved addresses"
                subtitle="Save your home, work or favourite locations"
                cta={{ label: 'Add Address', onPress: () => setView('add') }}
              />
            ) : (
              addresses.map((addr, i) => (
                <FadeSlideIn key={addr.id} delay={Math.min(i, 8) * 60}>
                  <AddressTile
                    addr={addr}
                    onDelete={() => handleDelete(addr.id)}
                    onSetDefault={() => handleSetDefault(addr.id)}
                    onSelect={onSelect ? () => { selectionTap(); onSelect(addr.address); onClose(); } : undefined}
                  />
                </FadeSlideIn>
              ))
            )}
          </ScrollView>
        ) : (
          <ScrollView style={styles.scroll} contentContainerStyle={styles.formContent} keyboardShouldPersistTaps="handled">
            <FadeSlideIn style={styles.formInner}>
              <View style={styles.fieldGroup}>
                <Text style={styles.fieldLabel}>Label (optional)</Text>
                <TextInput
                  style={styles.fieldInput}
                  value={label}
                  onChangeText={setLabel}
                  placeholder="Home, Work, Parents…"
                  placeholderTextColor={colors.textMuted}
                />
              </View>
              <View style={styles.fieldGroup}>
                <Text style={styles.fieldLabel}>Full Address</Text>
                <TextInput
                  style={[styles.fieldInput, { minHeight: 100, textAlignVertical: 'top' }]}
                  value={address}
                  onChangeText={setAddress}
                  placeholder="Building, street, area, city, pincode"
                  placeholderTextColor={colors.textMuted}
                  multiline
                  numberOfLines={4}
                  autoFocus
                />
              </View>
              <Button
                label={saving ? 'Saving…' : 'Save Address'}
                size="lg"
                fullWidth
                loading={saving}
                leftIcon={<Ionicons name="location" size={16} color={colors.onPrimary} />}
                onPress={handleAdd}
              />
            </FadeSlideIn>
          </ScrollView>
        )}
      </KeyboardAvoidingView>
    </Modal>
  );
}

function AddressTile({ addr, onDelete, onSetDefault, onSelect }: {
  addr: SavedAddress;
  onDelete: () => void;
  onSetDefault: () => void;
  onSelect?: () => void;
}) {
  return (
    <PressableScale
      scaleTo={onSelect ? 0.98 : 1}
      style={[styles.tile, addr.isDefault && styles.tileDefault]}
      onPress={onSelect}
    >
      <View style={styles.tileIcon}>
        <Ionicons name="location-outline" size={20} color={addr.isDefault ? colors.primary : colors.textSub} />
      </View>
      <View style={styles.tileBody}>
        <View style={styles.tileTop}>
          <Text style={styles.tileLabel}>{addr.label}</Text>
          {addr.isDefault && <Badge label="Default" color={colors.primary} size="sm" />}
        </View>
        <Text style={styles.tileAddress} numberOfLines={2}>{addr.address}</Text>
      </View>
      <View style={styles.tileActions}>
        {!addr.isDefault && (
          <PressableScale onPress={onSetDefault} hitSlop={8} scaleTo={0.88} style={styles.tileBtn}>
            <Ionicons name="star-outline" size={18} color={colors.primary} />
          </PressableScale>
        )}
        <PressableScale onPress={onDelete} hitSlop={8} scaleTo={0.88} style={styles.tileBtn}>
          <Ionicons name="trash-outline" size={18} color={colors.error} />
        </PressableScale>
      </View>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  handle: {
    width: 40, height: 4, borderRadius: radius.full,
    backgroundColor: colors.borderStrong,
    alignSelf: 'center', marginTop: spacing.sm,
  },
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: spacing.lg, paddingTop: spacing.md, paddingBottom: spacing.md,
    borderBottomWidth: 1, borderBottomColor: colors.border,
  },
  headerTitle: { fontSize: 17, fontWeight: fontWeights.heavy, color: colors.text, letterSpacing: letterSpacing.snug },
  scroll: { flex: 1 },
  listContent: { padding: spacing.lg, gap: spacing.sm, paddingBottom: spacing.xxxl },
  formContent: { padding: spacing.lg, paddingBottom: spacing.xxxl },
  formInner: { gap: spacing.lg },

  loadingState: { alignItems: 'center', paddingTop: spacing.xxxl * 2, gap: spacing.md },
  loadingText: { color: colors.textSub, fontSize: 15 },

  tile: {
    backgroundColor: colors.card, borderRadius: radius.lg,
    borderWidth: 1, borderColor: colors.border,
    flexDirection: 'row', alignItems: 'flex-start', padding: spacing.md, gap: spacing.sm,
    ...shadows.sm,
  },
  tileDefault: {
    borderColor: colors.primary,
    ...shadows.glowSoft,
  },
  tileIcon: {
    width: 36, height: 36, borderRadius: 18,
    backgroundColor: colors.primaryFaded,
    alignItems: 'center', justifyContent: 'center',
    marginTop: 2,
  },
  tileBody: { flex: 1, gap: 3 },
  tileTop: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  tileLabel: { fontSize: 14, fontWeight: fontWeights.bold, color: colors.text },
  tileAddress: { ...typography.sm, color: colors.textSub, lineHeight: 18 },
  tileActions: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, paddingTop: 4 },
  tileBtn: { padding: spacing.xs },

  fieldGroup: { gap: spacing.xs },
  fieldLabel: {
    fontSize: 11, fontWeight: fontWeights.bold, color: colors.textSub,
    textTransform: 'uppercase', letterSpacing: letterSpacing.wider,
  },
  fieldInput: {
    backgroundColor: colors.surface, borderRadius: radius.sm,
    borderWidth: 1, borderColor: colors.border,
    paddingHorizontal: spacing.md, paddingVertical: spacing.md,
    color: colors.text, fontSize: 15,
  },
});
