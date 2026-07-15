import React, { useCallback, useEffect, useState } from 'react';
import {
  RefreshControl, ScrollView, StyleSheet, Text, View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { api, WalletSummary, WalletTransaction } from '../../api';
import { useAuth } from '../../context/AuthContext';
import { colors, fontWeights, letterSpacing, radius, shadows, spacing, typography } from '../../theme';
import { Card, EmptyState, FadeSlideIn } from '../../components/ui';
import { lightImpact } from '../../utils/haptics';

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
  if (ref === 'topup') return 'Money added';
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

  // Empty / loading
  emptyBox: { alignItems: 'center', paddingVertical: spacing.xxxl, gap: spacing.sm },
  emptyText: { fontSize: 15, fontWeight: fontWeights.bold, color: colors.textSub },
});
