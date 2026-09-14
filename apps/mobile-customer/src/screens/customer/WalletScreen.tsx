import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator, Alert, Modal, Pressable, RefreshControl, ScrollView,
  StyleSheet, Text, TextInput, TouchableOpacity, View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { api, WalletSummary, WalletTransaction } from '../../api';
import { useAuth } from '../../context/AuthContext';
import { colors, fontWeights, letterSpacing, radius, shadows, spacing, typography } from '../../theme';
import { Card, EmptyState, FadeSlideIn } from '../../components/ui';
import { lightImpact, successFeedback } from '../../utils/haptics';

const QUICK_AMOUNTS = [100, 200, 500, 1000]; // rupees
const MAX_TOPUP_RUPEES = 10000; // ₹1–₹10,000 per top-up (matches backend guard)

// OG Money is the customer's REAL-money wallet: refunds land here, and money
// the customer tops up (card / UPI / bank) will too. It's spent automatically
// at checkout. Promotional credit (coupons/points) is a separate thing — it
// lives on the Rewards tab, not here.
function formatCurrency(paise: number) {
  return `₹${Math.round(Math.abs(paise) / 100)}`;
}

function formatDate(iso: string) {
  try {
    return new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
  } catch { return ''; }
}

function txLabel(tx: WalletTransaction): string {
  const ref = tx.reference_type ?? tx.type;
  if (tx.note) return tx.note;
  if (ref === 'refund' || ref === 'order_wallet_refund') return 'Order refund';
  if (ref === 'topup' || ref === 'wallet_topup') return 'Money added';
  if (ref === 'order_wallet_spend') return 'Paid for order';
  if (ref === 'payout') return 'Withdrawal';
  if (ref === 'order') return 'Paid for order';
  return 'Adjustment';
}

export default function WalletScreen() {
  const { token } = useAuth();
  const [summary, setSummary] = useState<WalletSummary | null>(null);
  const [transactions, setTransactions] = useState<WalletTransaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Add Money
  const [addOpen, setAddOpen] = useState(false);
  const [amount, setAmount] = useState('');
  const [adding, setAdding] = useState(false);

  const load = useCallback(async () => {
    if (!token) return;
    const [sRes, tRes] = await Promise.allSettled([
      api.getWalletSummary(),
      api.getWalletTransactions(),
    ]);
    if (sRes.status === 'fulfilled') setSummary(sRes.value);
    if (tRes.status === 'fulfilled') setTransactions(tRes.value.slice(0, 25));
  }, [token]);

  useEffect(() => {
    setLoading(true);
    load().finally(() => setLoading(false));
  }, [load]);

  const onRefresh = useCallback(() => {
    lightImpact();
    setRefreshing(true);
    load().finally(() => setRefreshing(false));
  }, [load]);

  const balancePaise = summary?.wallet?.balance_paise ?? 0;

  const rupees = parseInt(amount || '0', 10);
  const amountValid = rupees >= 1 && rupees <= MAX_TOPUP_RUPEES;

  const openAdd = useCallback(() => {
    lightImpact();
    setAmount('');
    setAddOpen(true);
  }, []);

  const handleAddMoney = useCallback(async () => {
    if (!amountValid || adding) return;
    setAdding(true);
    try {
      // 1) Start the top-up payment. 2) In sandbox (no live gateway creds) the
      //    payment is `simulated` — resolve it as a success, exactly the path a
      //    real gateway webhook will hit later. The wallet is credited server-
      //    side only on success. 3) Refresh to show the new balance.
      const start = await api.walletTopup(rupees * 100);
      if (start.simulated && start.transactionId) {
        await api.simulatePayment(start.transactionId, 'success');
      } else if (start.transactionId) {
        // Live gateway: a redirect/checkout flow would go here. For now, tell
        // the user it's pending — the webhook will credit on success.
        Alert.alert('Payment started', 'Complete the payment to add money to your wallet.');
      }
      successFeedback();
      setAddOpen(false);
      await load();
      Alert.alert('Money added', `₹${rupees} has been added to your OG Money.`);
    } catch (e: any) {
      Alert.alert('Could not add money', e?.message ?? 'Please try again.');
    } finally {
      setAdding(false);
    }
  }, [amountValid, adding, rupees, load]);

  return (
    <SafeAreaView style={s.root} edges={[]}>
      <ScrollView
        contentContainerStyle={s.content}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />}
      >
        {/* Balance card */}
        <FadeSlideIn>
          <Card elevation="lg" glow noPadding style={s.balanceCard}>
            <View style={s.balanceCardInner}>
              <View style={s.balanceIconWrap}>
                <Ionicons name="wallet" size={28} color={colors.primary} />
              </View>
              <View style={s.balanceInfo}>
                <Text style={s.balanceLabel}>OG Money</Text>
                <Text style={s.balanceAmount}>{loading ? '—' : formatCurrency(balancePaise)}</Text>
                <Text style={s.balanceSub}>Real money — spent automatically at checkout</Text>
              </View>
            </View>

            <View style={s.balanceDivider} />

            <View style={s.balanceStats}>
              <View style={s.balanceStat}>
                <Ionicons name="arrow-down-circle-outline" size={16} color={colors.success} />
                <Text style={s.balanceStatLabel}>Credited</Text>
                <Text style={[s.balanceStatValue, { color: colors.success }]}>
                  {loading ? '—' : formatCurrency(summary?.wallet?.total_earnings_paise ?? 0)}
                </Text>
              </View>
              <View style={s.balanceStatDivider} />
              <View style={s.balanceStat}>
                <Ionicons name="arrow-up-circle-outline" size={16} color={colors.textMuted} />
                <Text style={s.balanceStatLabel}>Spent</Text>
                <Text style={s.balanceStatValue}>
                  {loading ? '—' : formatCurrency(summary?.wallet?.total_payouts_paise ?? 0)}
                </Text>
              </View>
            </View>

            <View style={s.balanceDivider} />
            <TouchableOpacity style={s.addBtn} onPress={openAdd} activeOpacity={0.85}>
              <Ionicons name="add-circle" size={20} color={colors.primary} />
              <Text style={s.addBtnText}>Add Money</Text>
            </TouchableOpacity>
          </Card>
        </FadeSlideIn>

        {/* What OG Money is — keeps it distinct from promotional Rewards */}
        <FadeSlideIn delay={40}>
          <View style={s.infoRow}>
            <Ionicons name="information-circle-outline" size={16} color={colors.textMuted} />
            <Text style={s.infoText}>
              Cancelled-order refunds are credited here instantly. Promo credits and points live on the Rewards tab.
            </Text>
          </View>
        </FadeSlideIn>

        {/* Transaction history */}
        <View style={s.section}>
          <Text style={s.sectionTitle}>Transaction History</Text>
          {loading ? (
            <View style={s.emptyBox}>
              <Text style={s.emptyText}>Loading…</Text>
            </View>
          ) : transactions.length === 0 ? (
            <EmptyState
              icon={<Ionicons name="receipt-outline" size={36} color={colors.primary} />}
              title="No transactions yet"
              subtitle="Refunds and money you add will appear here"
            />
          ) : (
            transactions.map((tx, i) => {
              const isCredit = tx.amount_paise > 0;
              return (
                <FadeSlideIn key={tx.id} delay={Math.min(i, 8) * 60}>
                  <Card elevation="sm" noPadding style={s.txRow}>
                    <View style={[s.txIconWrap, { backgroundColor: isCredit ? colors.successFaded : colors.errorFaded }]}>
                      <Ionicons
                        name={isCredit ? 'add-circle-outline' : 'remove-circle-outline'}
                        size={18}
                        color={isCredit ? colors.success : colors.error}
                      />
                    </View>
                    <View style={s.txInfo}>
                      <Text style={s.txLabel}>{txLabel(tx)}</Text>
                      <Text style={s.txDate}>{formatDate(tx.created_at)}</Text>
                    </View>
                    <Text style={[s.txAmount, { color: isCredit ? colors.success : colors.error }]}>
                      {isCredit ? '+' : '−'}{formatCurrency(tx.amount_paise)}
                    </Text>
                  </Card>
                </FadeSlideIn>
              );
            })
          )}
        </View>
      </ScrollView>

      {/* Add Money sheet */}
      <Modal visible={addOpen} transparent animationType="slide" onRequestClose={() => setAddOpen(false)}>
        <Pressable style={s.modalBackdrop} onPress={() => !adding && setAddOpen(false)}>
          <Pressable style={s.sheet} onPress={() => {}}>
            <View style={s.sheetHandle} />
            <Text style={s.sheetTitle}>Add Money</Text>
            <Text style={s.sheetSub}>Add real money to your OG Money wallet. It’s spent automatically at checkout.</Text>

            <View style={s.chipRow}>
              {QUICK_AMOUNTS.map((amt) => {
                const active = rupees === amt;
                return (
                  <TouchableOpacity
                    key={amt}
                    style={[s.chip, active && s.chipActive]}
                    onPress={() => { lightImpact(); setAmount(String(amt)); }}
                    activeOpacity={0.85}
                  >
                    <Text style={[s.chipText, active && s.chipTextActive]}>₹{amt}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <View style={s.amountInputWrap}>
              <Text style={s.rupeePrefix}>₹</Text>
              <TextInput
                style={s.amountInput}
                value={amount}
                onChangeText={(t) => setAmount(t.replace(/[^0-9]/g, ''))}
                keyboardType="number-pad"
                placeholder="Enter amount"
                placeholderTextColor={colors.textMuted}
                maxLength={5}
                editable={!adding}
              />
            </View>
            {rupees > MAX_TOPUP_RUPEES && (
              <Text style={s.errText}>Maximum ₹{MAX_TOPUP_RUPEES.toLocaleString('en-IN')} per top-up.</Text>
            )}

            <TouchableOpacity
              style={[s.payBtn, (!amountValid || adding) && s.payBtnDisabled]}
              onPress={handleAddMoney}
              disabled={!amountValid || adding}
              activeOpacity={0.9}
            >
              {adding
                ? <ActivityIndicator color={colors.onPrimary ?? '#fff'} />
                : <Text style={s.payBtnText}>{amountValid ? `Add ₹${rupees}` : 'Add Money'}</Text>}
            </TouchableOpacity>
            <Text style={s.sheetNote}>Test mode — sandbox payment, no real charge.</Text>
          </Pressable>
        </Pressable>
      </Modal>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  content: { padding: spacing.lg, paddingBottom: 48, gap: spacing.xl },

  // Balance card
  balanceCard: {
    borderRadius: radius.xl,
    borderWidth: 1.5,
    borderColor: colors.primary,
    overflow: 'hidden',
    ...shadows.glow,
  },
  balanceCardInner: {
    flexDirection: 'row', alignItems: 'center', gap: spacing.lg,
    padding: spacing.xl,
  },
  balanceIconWrap: {
    width: 56, height: 56, borderRadius: 28,
    backgroundColor: colors.primaryFaded,
    borderWidth: 1.5, borderColor: colors.primary,
    alignItems: 'center', justifyContent: 'center',
  },
  balanceInfo: { flex: 1, gap: 3 },
  balanceLabel: {
    fontSize: 12, fontWeight: fontWeights.bold, color: colors.textSub,
    textTransform: 'uppercase', letterSpacing: letterSpacing.wider,
  },
  balanceAmount: { fontSize: 36, fontWeight: fontWeights.black, color: colors.primary, letterSpacing: letterSpacing.tighter },
  balanceSub: { ...typography.xs, color: colors.textMuted },

  balanceDivider: { height: 1, backgroundColor: colors.border },

  balanceStats: {
    flexDirection: 'row', padding: spacing.lg,
  },
  balanceStat: { flex: 1, alignItems: 'center', gap: 4 },
  balanceStatDivider: { width: 1, backgroundColor: colors.border },
  balanceStatLabel: {
    fontSize: 11, fontWeight: fontWeights.semibold, color: colors.textMuted,
    textTransform: 'uppercase', letterSpacing: letterSpacing.wide,
  },
  balanceStatValue: { fontSize: 15, fontWeight: fontWeights.heavy, color: colors.text },

  // Sections
  section: { gap: spacing.md },
  sectionTitle: {
    fontSize: 12, fontWeight: fontWeights.heavy, color: colors.textSub,
    textTransform: 'uppercase', letterSpacing: letterSpacing.wider,
  },

  // Info row
  infoRow: {
    flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm,
    paddingHorizontal: spacing.xs,
  },
  infoText: { flex: 1, ...typography.xs, color: colors.textMuted, lineHeight: 16 },

  // Transactions
  txRow: {
    flexDirection: 'row', alignItems: 'center', gap: spacing.md,
    borderRadius: radius.md, padding: spacing.md,
  },
  txIconWrap: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  txInfo: { flex: 1, gap: 2 },
  txLabel: { fontSize: 13, fontWeight: fontWeights.semibold, color: colors.text },
  txDate: { ...typography.xs, color: colors.textMuted },
  txAmount: { fontSize: 14, fontWeight: fontWeights.heavy },

  // Add Money button on balance card
  addBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm,
    paddingVertical: spacing.md,
  },
  addBtnText: {
    fontSize: 14, fontWeight: fontWeights.heavy, color: colors.primary,
    letterSpacing: letterSpacing.wide,
  },

  // Empty / loading
  emptyBox: { alignItems: 'center', paddingVertical: spacing.xxxl, gap: spacing.sm },
  emptyText: { fontSize: 15, fontWeight: fontWeights.bold, color: colors.textSub },

  // Add Money sheet
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: colors.surface ?? colors.bg,
    borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl,
    padding: spacing.xl, paddingBottom: spacing.xxxl, gap: spacing.md,
  },
  sheetHandle: {
    alignSelf: 'center', width: 40, height: 4, borderRadius: 2,
    backgroundColor: colors.border, marginBottom: spacing.sm,
  },
  sheetTitle: { fontSize: 20, fontWeight: fontWeights.black, color: colors.text },
  sheetSub: { ...typography.sm, color: colors.textMuted, lineHeight: 18 },
  chipRow: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.xs },
  chip: {
    flex: 1, alignItems: 'center', paddingVertical: spacing.md,
    borderRadius: radius.md, borderWidth: 1.5, borderColor: colors.border,
    backgroundColor: colors.bg,
  },
  chipActive: { borderColor: colors.primary, backgroundColor: colors.primaryFaded },
  chipText: { fontSize: 15, fontWeight: fontWeights.heavy, color: colors.textSub },
  chipTextActive: { color: colors.primary },
  amountInputWrap: {
    flexDirection: 'row', alignItems: 'center', gap: spacing.sm,
    borderWidth: 1.5, borderColor: colors.border, borderRadius: radius.md,
    paddingHorizontal: spacing.lg, marginTop: spacing.xs,
  },
  rupeePrefix: { fontSize: 22, fontWeight: fontWeights.black, color: colors.textSub },
  amountInput: {
    flex: 1, fontSize: 22, fontWeight: fontWeights.heavy, color: colors.text,
    paddingVertical: spacing.md,
  },
  errText: { ...typography.xs, color: colors.error },
  payBtn: {
    marginTop: spacing.sm, backgroundColor: colors.primary,
    borderRadius: radius.lg, paddingVertical: spacing.lg, alignItems: 'center',
    ...shadows.glow,
  },
  payBtnDisabled: { opacity: 0.45 },
  payBtnText: { fontSize: 16, fontWeight: fontWeights.black, color: colors.onPrimary ?? '#000' },
  sheetNote: { ...typography.xs, color: colors.textMuted, textAlign: 'center' },
});
