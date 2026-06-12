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

const STORE_KEY = 'amber_saved_cards_v1';

type CardBrand = 'visa' | 'mastercard' | 'rupay' | 'amex' | 'unknown';

interface SavedCard {
  id: string;
  brand: CardBrand;
  last4: string;
  expiry: string;
  holderName: string;
  isDefault: boolean;
}

function detectBrand(num: string): CardBrand {
  const n = num.replace(/\s/g, '');
  if (/^4/.test(n)) return 'visa';
  if (/^5[1-5]/.test(n) || /^2[2-7]/.test(n)) return 'mastercard';
  if (/^6(0|5|[0-9]{2})/.test(n)) return 'rupay';
  if (/^3[47]/.test(n)) return 'amex';
  return 'unknown';
}

const BRAND_COLORS: Record<CardBrand, string> = {
  visa: colors.brandVisa,
  mastercard: colors.brandMastercard,
  rupay: colors.brandRupay,
  amex: colors.brandAmex,
  unknown: colors.primary,
};

const BRAND_LABELS: Record<CardBrand, string> = {
  visa: 'VISA',
  mastercard: 'Mastercard',
  rupay: 'RuPay',
  amex: 'Amex',
  unknown: 'Card',
};

function formatCardNumber(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 16);
  return digits.replace(/(.{4})/g, '$1 ').trim();
}

function formatExpiry(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 4);
  if (digits.length <= 2) return digits;
  return `${digits.slice(0, 2)}/${digits.slice(2)}`;
}

async function loadCards(): Promise<SavedCard[]> {
  try {
    const raw = await SecureStore.getItemAsync(STORE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

async function saveCards(cards: SavedCard[]): Promise<void> {
  await SecureStore.setItemAsync(STORE_KEY, JSON.stringify(cards));
}

function genId(): string {
  return Math.random().toString(36).slice(2) + Date.now().toString(36);
}

type ModalView = 'list' | 'add';

interface Props {
  visible: boolean;
  onClose: () => void;
}

export function PaymentMethodsModal({ visible, onClose }: Props) {
  const [view, setView] = useState<ModalView>('list');
  const [cards, setCards] = useState<SavedCard[]>([]);
  const [loading, setLoading] = useState(true);

  // Add-card form state
  const [cardNumber, setCardNumber] = useState('');
  const [expiry, setExpiry] = useState('');
  const [cvv, setCvv] = useState('');
  const [holderName, setHolderName] = useState('');
  const [saving, setSaving] = useState(false);

  const refresh = useCallback(async () => {
    setLoading(true);
    const c = await loadCards();
    setCards(c);
    setLoading(false);
  }, []);

  useEffect(() => {
    if (visible) {
      refresh();
      setView('list');
      resetForm();
    }
  }, [visible, refresh]);

  function resetForm() {
    setCardNumber('');
    setExpiry('');
    setCvv('');
    setHolderName('');
  }

  async function handleAddCard() {
    const digits = cardNumber.replace(/\s/g, '');
    if (digits.length < 13) { Alert.alert('Invalid card', 'Enter a valid card number.'); return; }
    const [mm, yy] = expiry.split('/');
    if (!mm || !yy || Number(mm) < 1 || Number(mm) > 12) { Alert.alert('Invalid expiry', 'Enter MM/YY format.'); return; }
    if (cvv.length < 3) { Alert.alert('Invalid CVV', 'CVV must be 3–4 digits.'); return; }
    if (!holderName.trim()) { Alert.alert('Required', 'Enter the cardholder name.'); return; }

    setSaving(true);
    const brand = detectBrand(digits);
    const newCard: SavedCard = {
      id: genId(),
      brand,
      last4: digits.slice(-4),
      expiry,
      holderName: holderName.trim(),
      isDefault: cards.length === 0,
    };
    const updated = [...cards, newCard];
    await saveCards(updated);
    setCards(updated);
    setSaving(false);
    resetForm();
    setView('list');
  }

  async function handleDelete(id: string) {
    warningFeedback();
    Alert.alert('Remove Card', 'Remove this card from your saved methods?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove', style: 'destructive', onPress: async () => {
          let updated = cards.filter(c => c.id !== id);
          if (updated.length > 0 && !updated.some(c => c.isDefault)) {
            updated = updated.map((c, i) => ({ ...c, isDefault: i === 0 }));
          }
          await saveCards(updated);
          setCards(updated);
        },
      },
    ]);
  }

  async function handleSetDefault(id: string) {
    selectionTap();
    const updated = cards.map(c => ({ ...c, isDefault: c.id === id }));
    await saveCards(updated);
    setCards(updated);
  }

  const brand = detectBrand(cardNumber);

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
            {view === 'list' ? 'Payment Methods' : 'Add New Card'}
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
            ) : cards.length === 0 ? (
              <EmptyState
                icon={<Ionicons name="card-outline" size={36} color={colors.primary} />}
                title="No saved cards"
                subtitle="Add a card to pay faster at checkout"
                cta={{ label: 'Add Card', onPress: () => setView('add') }}
              />
            ) : (
              <>
                {cards.map((card, i) => (
                  <FadeSlideIn key={card.id} delay={Math.min(i, 8) * 60}>
                    <CardTile
                      card={card}
                      onDelete={() => handleDelete(card.id)}
                      onSetDefault={() => handleSetDefault(card.id)}
                    />
                  </FadeSlideIn>
                ))}
                <Text style={styles.secureNote}>
                  <Ionicons name="lock-closed" size={12} color={colors.textMuted} /> Cards are stored securely on this device
                </Text>
              </>
            )}
          </ScrollView>
        ) : (
          <ScrollView style={styles.scroll} contentContainerStyle={styles.formContent} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
            {/* Card preview */}
            <FadeSlideIn>
              <View style={[styles.cardPreview, { backgroundColor: BRAND_COLORS[brand] }]}>
                <View style={styles.cardPreviewTop}>
                  <Text style={styles.cardPreviewBrand}>{BRAND_LABELS[brand]}</Text>
                  <Ionicons name="wifi-outline" size={22} color="rgba(255,255,255,0.7)" style={{ transform: [{ rotate: '90deg' }] }} />
                </View>
                <Text style={styles.cardPreviewNumber}>
                  {cardNumber.length > 0 ? cardNumber.padEnd(19, ' ') : '•••• •••• •••• ••••'}
                </Text>
                <View style={styles.cardPreviewBottom}>
                  <View>
                    <Text style={styles.cardPreviewLabel}>CARD HOLDER</Text>
                    <Text style={styles.cardPreviewValue}>{holderName.toUpperCase() || '—'}</Text>
                  </View>
                  <View style={{ alignItems: 'flex-end' }}>
                    <Text style={styles.cardPreviewLabel}>EXPIRES</Text>
                    <Text style={styles.cardPreviewValue}>{expiry || 'MM/YY'}</Text>
                  </View>
                </View>
              </View>
            </FadeSlideIn>

            {/* Form fields */}
            <FadeSlideIn delay={80} style={styles.formFields}>
              <View style={styles.fieldGroup}>
                <Text style={styles.fieldLabel}>Card Number</Text>
                <TextInput
                  style={styles.fieldInput}
                  value={cardNumber}
                  onChangeText={t => setCardNumber(formatCardNumber(t))}
                  placeholder="1234 5678 9012 3456"
                  placeholderTextColor={colors.textMuted}
                  keyboardType="number-pad"
                  maxLength={19}
                />
              </View>

              <View style={styles.fieldRow}>
                <View style={[styles.fieldGroup, { flex: 1 }]}>
                  <Text style={styles.fieldLabel}>Expiry</Text>
                  <TextInput
                    style={styles.fieldInput}
                    value={expiry}
                    onChangeText={t => setExpiry(formatExpiry(t))}
                    placeholder="MM/YY"
                    placeholderTextColor={colors.textMuted}
                    keyboardType="number-pad"
                    maxLength={5}
                  />
                </View>
                <View style={[styles.fieldGroup, { flex: 1 }]}>
                  <Text style={styles.fieldLabel}>CVV</Text>
                  <TextInput
                    style={styles.fieldInput}
                    value={cvv}
                    onChangeText={t => setCvv(t.replace(/\D/g, '').slice(0, 4))}
                    placeholder="•••"
                    placeholderTextColor={colors.textMuted}
                    keyboardType="number-pad"
                    secureTextEntry
                    maxLength={4}
                  />
                </View>
              </View>

              <View style={styles.fieldGroup}>
                <Text style={styles.fieldLabel}>Cardholder Name</Text>
                <TextInput
                  style={styles.fieldInput}
                  value={holderName}
                  onChangeText={setHolderName}
                  placeholder="Name on card"
                  placeholderTextColor={colors.textMuted}
                  autoCapitalize="characters"
                />
              </View>

              <Button
                label={saving ? 'Saving…' : 'Save Card'}
                size="lg"
                fullWidth
                loading={saving}
                leftIcon={<Ionicons name="lock-closed" size={16} color={colors.onPrimary} />}
                style={styles.saveBtn}
                onPress={handleAddCard}
              />

              <Text style={styles.secureNote}>
                Your card details are encrypted and stored only on this device
              </Text>
            </FadeSlideIn>
          </ScrollView>
        )}
      </KeyboardAvoidingView>
    </Modal>
  );
}

function CardTile({ card, onDelete, onSetDefault }: {
  card: SavedCard;
  onDelete: () => void;
  onSetDefault: () => void;
}) {
  return (
    <View style={[styles.cardTile, card.isDefault && styles.cardTileDefault]}>
      <View style={[styles.cardTileAccent, { backgroundColor: BRAND_COLORS[card.brand] }]} />
      <View style={styles.cardTileBody}>
        <View style={styles.cardTileTop}>
          <Text style={styles.cardTileBrand}>{BRAND_LABELS[card.brand]}</Text>
          {card.isDefault && <Badge label="Default" color={colors.primary} size="sm" />}
        </View>
        <Text style={styles.cardTileNumber}>•••• •••• •••• {card.last4}</Text>
        <View style={styles.cardTileFooter}>
          <Text style={styles.cardTileExpiry}>{card.holderName} · {card.expiry}</Text>
        </View>
      </View>
      <View style={styles.cardTileActions}>
        {!card.isDefault && (
          <PressableScale onPress={onSetDefault} hitSlop={8} scaleTo={0.88} style={styles.tileActionBtn}>
            <Ionicons name="star-outline" size={20} color={colors.primary} />
          </PressableScale>
        )}
        <PressableScale onPress={onDelete} hitSlop={8} scaleTo={0.88} style={styles.tileActionBtn}>
          <Ionicons name="trash-outline" size={20} color={colors.error} />
        </PressableScale>
      </View>
    </View>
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
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  headerTitle: { fontSize: 17, fontWeight: fontWeights.heavy, color: colors.text, letterSpacing: letterSpacing.snug },

  scroll: { flex: 1 },
  listContent: { padding: spacing.lg, gap: spacing.md, paddingBottom: spacing.xxxl },
  formContent: { padding: spacing.lg, gap: spacing.lg, paddingBottom: spacing.xxxl },

  loadingState: { alignItems: 'center', paddingTop: spacing.xxxl * 2, gap: spacing.md },
  loadingText: { color: colors.textSub, fontSize: 15 },

  cardTile: {
    backgroundColor: colors.card,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    flexDirection: 'row',
    alignItems: 'center',
    overflow: 'hidden',
    ...shadows.sm,
  },
  cardTileDefault: {
    borderColor: colors.primary,
    ...shadows.glowSoft,
  },
  cardTileAccent: { width: 6, alignSelf: 'stretch' },
  cardTileBody: { flex: 1, padding: spacing.md, gap: 4 },
  cardTileTop: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  cardTileBrand: {
    fontSize: 13, fontWeight: fontWeights.heavy, color: colors.textSub,
    textTransform: 'uppercase', letterSpacing: letterSpacing.wide,
  },
  cardTileNumber: { fontSize: 16, fontWeight: fontWeights.bold, color: colors.text, letterSpacing: letterSpacing.widest },
  cardTileFooter: { flexDirection: 'row', alignItems: 'center' },
  cardTileExpiry: { ...typography.sm, color: colors.textSub },
  cardTileActions: { flexDirection: 'row', alignItems: 'center', paddingRight: spacing.md, gap: spacing.sm },
  tileActionBtn: { padding: spacing.xs },

  // Card preview
  cardPreview: {
    borderRadius: radius.xl,
    padding: spacing.xl,
    gap: spacing.lg,
    ...shadows.lg,
  },
  cardPreviewTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  cardPreviewBrand: { fontSize: 18, fontWeight: fontWeights.black, color: colors.onDark, letterSpacing: letterSpacing.widest },
  cardPreviewNumber: { fontSize: 20, fontWeight: fontWeights.semibold, color: colors.onDark, letterSpacing: 3, fontVariant: ['tabular-nums'] },
  cardPreviewBottom: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end' },
  cardPreviewLabel: {
    fontSize: 9, fontWeight: fontWeights.semibold, color: 'rgba(255,255,255,0.7)',
    letterSpacing: letterSpacing.widest, textTransform: 'uppercase',
  },
  cardPreviewValue: { fontSize: 14, fontWeight: fontWeights.bold, color: colors.onDark, marginTop: 2, letterSpacing: letterSpacing.wide },

  // Form
  formFields: { gap: spacing.md },
  fieldRow: { flexDirection: 'row', gap: spacing.md },
  fieldGroup: { gap: spacing.xs },
  fieldLabel: {
    fontSize: 11, fontWeight: fontWeights.bold, color: colors.textSub,
    textTransform: 'uppercase', letterSpacing: letterSpacing.wider,
  },
  fieldInput: {
    backgroundColor: colors.surface,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    color: colors.text,
    fontSize: 15,
  },
  saveBtn: { marginTop: spacing.sm },

  secureNote: { ...typography.xs, color: colors.textMuted, textAlign: 'center', marginTop: spacing.sm },
});
