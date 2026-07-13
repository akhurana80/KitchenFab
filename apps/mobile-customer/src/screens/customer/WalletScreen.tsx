import React, { useCallback, useEffect, useState } from 'react';
import {
  RefreshControl, ScrollView, StyleSheet, Text, View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { api, Offer, WalletSummary, WalletTransaction } from '../../api';
import { useAuth } from '../../context/AuthContext';
import { colors, fontWeights, letterSpacing, radius, shadows, spacing, typography } from '../../theme';
import { Badge, Card, EmptyState, FadeSlideIn } from '../../components/ui';
import { EarnAnywhereStrip } from '../../components/EarnAnywhereStrip';
import { lightImpact } from '../../utils/haptics';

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
  if (ref === 'cashback') return 'Cashback earned';
  if (ref === 'refund') return 'Order refund';
  if (ref === 'payout') return 'Withdrawal';
  if (ref === 'order') return 'Order payment';
  if (ref === 'bonus') return 'Bonus credit';
  if (ref === 'referral') return 'Referral reward';
  return 'Credit adjustment';
}

const EARN_WAYS = [
  { icon: 'repeat-outline' as const, label: 'Reorder any past order', reward: '2% cashback' },
  { icon: 'people-outline' as const, label: 'Refer a friend', reward: '₹100 each' },
  { icon: 'restaurant-outline' as const, label: 'Dine-In booking', reward: '5% cashback' },
  { icon: 'star-outline' as const, label: 'Leave a review', reward: '₹10 credit' },
];

export default function WalletScreen() {
  const { token } = useAuth();
  const [summary, setSummary] = useState<WalletSummary | null>(null);
  const [transactions, setTransactions] = useState<WalletTransaction[]>([]);
  const [offers, setOffers] = useState<Offer[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    if (!token) return;
    const [sRes, tRes, oRes] = await Promise.allSettled([
      api.getWalletSummary(),
      api.getWalletTransactions(),
      api.marketplaceOffers(),
    ]);
    if (sRes.status === 'fulfilled') setSummary(sRes.value);
    if (tRes.status === 'fulfilled') setTransactions(tRes.value.slice(0, 15));
    if (oRes.status === 'fulfilled') setOffers(oRes.value);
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
    <SafeAreaView style={s.root} edges={['top']}>
      <View style={s.header}>
        <Text style={s.title}>Wallet & Rewards</Text>
      </View>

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
                <Text style={s.balanceLabel}>Amber Credits</Text>
                <Text style={s.balanceAmount}>{loading ? '—' : formatCurrency(balancePaise)}</Text>
                <Text style={s.balanceSub}>Applied automatically at checkout</Text>
              </View>
            </View>

            <View style={s.balanceDivider} />

            <View style={s.balanceStats}>
              <View style={s.balanceStat}>
                <Ionicons name="arrow-down-circle-outline" size={16} color={colors.success} />
                <Text style={s.balanceStatLabel}>Earned</Text>
                <Text style={[s.balanceStatValue, { color: colors.success }]}>
                  {loading ? '—' : formatCurrency(summary?.wallet?.total_earnings_paise ?? 0)}
                </Text>
              </View>
              <View style={s.balanceStatDivider} />
              <View style={s.balanceStat}>
                <Ionicons name="arrow-up-circle-outline" size={16} color={colors.textMuted} />
                <Text style={s.balanceStatLabel}>Used</Text>
                <Text style={s.balanceStatValue}>
                  {loading ? '—' : formatCurrency(summary?.wallet?.total_payouts_paise ?? 0)}
                </Text>
              </View>
            </View>
          </Card>
        </FadeSlideIn>

        {/* Unified rewards strip */}
        <FadeSlideIn delay={40}>
          <EarnAnywhereStrip />
        </FadeSlideIn>

        {/* How to earn */}
        <View style={s.section}>
          <Text style={s.sectionTitle}>Earn More Credits</Text>
          <View style={s.earnGrid}>
            {EARN_WAYS.map((w, i) => (
              <FadeSlideIn key={i} delay={Math.min(i, 8) * 60} style={s.earnCardWrap}>
                <Card elevation="sm" style={s.earnCard}>
                  <View style={s.earnIconWrap}>
                    <Ionicons name={w.icon} size={20} color={colors.primary} />
                  </View>
                  <Text style={s.earnAction}>{w.label}</Text>
                  <Badge label={w.reward} color={colors.primary} size="sm" uppercase={false} />
                </Card>
              </FadeSlideIn>
            ))}
          </View>
        </View>

        {/* Available offers */}
        {offers.length > 0 && (
          <View style={s.section}>
            <Text style={s.sectionTitle}>Your Coupons</Text>
            {offers.map((o, i) => (
              <FadeSlideIn key={o.id} delay={Math.min(i, 8) * 60}>
                <Card elevation="sm" style={s.couponCard}>
                  <View style={s.couponLeft}>
                    <View style={s.couponTag}>
                      <Ionicons name="pricetag" size={12} color={colors.primary} />
                      <Text style={s.couponCode}>{o.code}</Text>
                    </View>
                    <Text style={s.couponTitle}>{o.title}</Text>
                    {o.min_order_paise > 0 && (
                      <Text style={s.couponMin}>Min. order {formatCurrency(o.min_order_paise)}</Text>
                    )}
                  </View>
                  <View style={s.couponRight}>
                    <Text style={s.couponValue}>
                      {o.discount_type === 'percent'
                        ? `${o.discount_value}% off`
                        : formatCurrency(o.discount_value * 100)}
                    </Text>
                  </View>
                </Card>
              </FadeSlideIn>
            ))}
          </View>
        )}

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
              subtitle="Credits earned on orders will appear here"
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
  header: { paddingHorizontal: spacing.lg, paddingTop: spacing.sm, paddingBottom: spacing.md },
  title: { fontSize: 26, fontWeight: fontWeights.black, color: colors.text, letterSpacing: letterSpacing.tight },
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

  // Earn grid
  earnGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  earnCardWrap: { width: '48%' },
  earnCard: {
    padding: spacing.md, gap: spacing.sm, alignItems: 'flex-start',
  },
  earnIconWrap: {
    width: 36, height: 36, borderRadius: 18,
    backgroundColor: colors.primaryFaded, alignItems: 'center', justifyContent: 'center',
  },
  earnAction: { fontSize: 12, fontWeight: fontWeights.semibold, color: colors.text, lineHeight: 16 },

  // Coupons
  couponCard: {
    flexDirection: 'row', alignItems: 'center',
    borderStyle: 'dashed', padding: spacing.md, gap: spacing.md,
  },
  couponLeft: { flex: 1, gap: 3 },
  couponTag: { flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start' },
  couponCode: { fontSize: 13, fontWeight: fontWeights.black, color: colors.primary, letterSpacing: letterSpacing.wide },
  couponTitle: { fontSize: 13, fontWeight: fontWeights.semibold, color: colors.text },
  couponMin: { ...typography.xs, color: colors.textMuted },
  couponRight: { alignItems: 'flex-end' },
  couponValue: { fontSize: 16, fontWeight: fontWeights.black, color: colors.primary },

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
