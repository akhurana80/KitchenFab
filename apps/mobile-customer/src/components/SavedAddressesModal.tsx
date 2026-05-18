import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert, KeyboardAvoidingView, Modal, Platform, Pressable,
  ScrollView, StyleSheet, Text, TextInput, View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as SecureStore from 'expo-secure-store';
import { colors, radius, spacing, typography } from '../theme';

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
    const updated = addresses.map(a => ({ ...a, isDefault: a.id === id }));
    await saveAddresses(updated);
    setAddresses(updated);
  }

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <KeyboardAvoidingView style={styles.root} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        {/* Header */}
        <View style={styles.header}>
          {view === 'add' ? (
            <Pressable onPress={() => { setView('list'); resetForm(); }} hitSlop={8}>
              <Ionicons name="arrow-back" size={24} color={colors.text} />
            </Pressable>
          ) : (
            <Pressable onPress={onClose} hitSlop={8}>
              <Ionicons name="close" size={24} color={colors.text} />
            </Pressable>
          )}
          <Text style={styles.headerTitle}>
            {view === 'list' ? 'Saved Addresses' : 'Add Address'}
          </Text>
          {view === 'list' ? (
            <Pressable onPress={() => setView('add')} hitSlop={8}>
              <Ionicons name="add-circle-outline" size={26} color={colors.primary} />
            </Pressable>
          ) : (
            <View style={{ width: 26 }} />
          )}
        </View>

        {view === 'list' ? (
          <ScrollView style={styles.scroll} contentContainerStyle={styles.listContent} showsVerticalScrollIndicator={false}>
            {loading ? (
              <View style={styles.emptyState}>
                <Text style={styles.loadingText}>Loading…</Text>
              </View>
            ) : addresses.length === 0 ? (
              <View style={styles.emptyState}>
                <Ionicons name="location-outline" size={52} color={colors.textMuted} />
                <Text style={styles.emptyTitle}>No saved addresses</Text>
                <Text style={styles.emptySub}>Save your home, work or favourite locations</Text>
                <Pressable style={styles.addBtn} onPress={() => setView('add')}>
                  <Text style={styles.addBtnText}>Add Address</Text>
                </Pressable>
              </View>
            ) : (
              addresses.map(addr => (
                <AddressTile
                  key={addr.id}
                  addr={addr}
                  onDelete={() => handleDelete(addr.id)}
                  onSetDefault={() => handleSetDefault(addr.id)}
                  onSelect={onSelect ? () => { onSelect(addr.address); onClose(); } : undefined}
                />
              ))
            )}
          </ScrollView>
        ) : (
          <ScrollView style={styles.scroll} contentContainerStyle={styles.formContent} keyboardShouldPersistTaps="handled">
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
            <Pressable
              style={[styles.saveBtn, saving && { opacity: 0.6 }]}
              onPress={handleAdd}
              disabled={saving}
            >
              <Ionicons name="location" size={16} color="#fff" />
              <Text style={styles.saveBtnText}>{saving ? 'Saving…' : 'Save Address'}</Text>
            </Pressable>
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
    <Pressable
      style={[styles.tile, addr.isDefault && styles.tileDefault]}
      onPress={onSelect}
    >
      <View style={styles.tileIcon}>
        <Ionicons name="location-outline" size={20} color={addr.isDefault ? colors.primary : colors.textSub} />
      </View>
      <View style={styles.tileBody}>
        <View style={styles.tileTop}>
          <Text style={styles.tileLabel}>{addr.label}</Text>
          {addr.isDefault && (
            <View style={styles.defaultBadge}>
              <Text style={styles.defaultBadgeText}>Default</Text>
            </View>
          )}
        </View>
        <Text style={styles.tileAddress} numberOfLines={2}>{addr.address}</Text>
      </View>
      <View style={styles.tileActions}>
        {!addr.isDefault && (
          <Pressable onPress={onSetDefault} hitSlop={8} style={styles.tileBtn}>
            <Ionicons name="star-outline" size={18} color={colors.primary} />
          </Pressable>
        )}
        <Pressable onPress={onDelete} hitSlop={8} style={styles.tileBtn}>
          <Ionicons name="trash-outline" size={18} color={colors.error} />
        </Pressable>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: spacing.lg, paddingTop: spacing.xl, paddingBottom: spacing.md,
    borderBottomWidth: 1, borderBottomColor: colors.border,
  },
  headerTitle: { fontSize: 17, fontWeight: '800', color: colors.text },
  scroll: { flex: 1 },
  listContent: { padding: spacing.lg, gap: spacing.sm, paddingBottom: spacing.xxxl },
  formContent: { padding: spacing.lg, gap: spacing.lg, paddingBottom: spacing.xxxl },

  emptyState: { alignItems: 'center', paddingTop: spacing.xxxl * 2, gap: spacing.md },
  loadingText: { color: colors.textSub, fontSize: 15 },
  emptyTitle: { fontSize: 18, fontWeight: '800', color: colors.text },
  emptySub: { ...typography.sm, color: colors.textSub, textAlign: 'center' },
  addBtn: { marginTop: spacing.sm, backgroundColor: colors.primary, borderRadius: radius.md, paddingVertical: spacing.md, paddingHorizontal: spacing.xxl },
  addBtnText: { color: '#fff', fontWeight: '700', fontSize: 15 },

  tile: {
    backgroundColor: colors.card, borderRadius: radius.lg,
    borderWidth: 1, borderColor: colors.border,
    flexDirection: 'row', alignItems: 'flex-start', padding: spacing.md, gap: spacing.sm,
  },
  tileDefault: { borderColor: colors.primary },
  tileIcon: {
    width: 36, height: 36, borderRadius: 18,
    backgroundColor: colors.primaryFaded,
    alignItems: 'center', justifyContent: 'center',
    marginTop: 2,
  },
  tileBody: { flex: 1, gap: 3 },
  tileTop: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  tileLabel: { fontSize: 14, fontWeight: '700', color: colors.text },
  defaultBadge: { backgroundColor: colors.primaryFaded, borderRadius: radius.sm, paddingHorizontal: spacing.sm, paddingVertical: 2 },
  defaultBadgeText: { fontSize: 11, fontWeight: '700', color: colors.primary },
  tileAddress: { ...typography.sm, color: colors.textSub, lineHeight: 18 },
  tileActions: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, paddingTop: 4 },
  tileBtn: { padding: spacing.xs },

  fieldGroup: { gap: spacing.xs },
  fieldLabel: { fontSize: 13, fontWeight: '700', color: colors.textSub },
  fieldInput: {
    backgroundColor: colors.surface, borderRadius: radius.sm,
    borderWidth: 1, borderColor: colors.border,
    paddingHorizontal: spacing.md, paddingVertical: spacing.md,
    color: colors.text, fontSize: 15,
  },
  saveBtn: {
    backgroundColor: colors.primary, borderRadius: radius.md, paddingVertical: spacing.lg,
    alignItems: 'center', flexDirection: 'row', justifyContent: 'center', gap: spacing.sm,
  },
  saveBtnText: { color: '#fff', fontWeight: '800', fontSize: 15 },
});
