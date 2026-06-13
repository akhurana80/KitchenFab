import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Alert,
  Animated,
  FlatList,
  Modal,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useNavigation } from "@react-navigation/native";
import { api } from "../../api";
import { useAuth } from "../../context/AuthContext";
import { WalletSummary } from "../../types";
import { fmtTs, formatCurrency, titleCase, useOperation } from "../../utils";
import { WalletCardSkeleton, TransactionSkeleton } from "../../components/Skeleton";
import { colors, radius, alpha, type as t } from "../../theme";
import { Badge, Button, Card, Celebration, EmptyState, FadeSlideIn, PressableScale, SectionLabel } from "../../components/ui";
import { haptics } from "../../utils/haptics";

const GREEN = colors.success;
const RED = colors.danger;
const TEXT2 = colors.sub;

type Transaction = { id: string; type: string; amount_paise: number; status: string; created_at: string };

/** Backdrop fade + slide-up entrance for the payout sheet. */
function SheetContainer({ onClose, children }: { onClose: () => void; children: React.ReactNode }) {
  const progress = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(progress, { toValue: 1, duration: 260, useNativeDriver: true }).start();
  }, [progress]);
  const translateY = progress.interpolate({ inputRange: [0, 1], outputRange: [360, 0] });
  return (
    <Animated.View style={[styles.backdrop, { opacity: progress }]}>
      <Pressable style={{ flex: 1 }} onPress={onClose} />
      <Animated.View style={[styles.sheet, { transform: [{ translateY }] }]}>
        {children}
      </Animated.View>
    </Animated.View>
  );
}

export function DriverEarningsScreen() {
  const { token } = useAuth();
  const { loading, run } = useOperation();
  const navigation = useNavigation<any>();

  const [wallet, setWallet] = useState<WalletSummary | null>(null);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [txLimit, setTxLimit] = useState(10);
  const [upiId, setUpiId] = useState<string | null>(null);
  const [bankLast4, setBankLast4] = useState<string | null>(null);
  const [payoutOpen, setPayoutOpen] = useState(false);
  const [celebrate, setCelebrate] = useState(false);

  const load = useCallback(async () => {
    const [walletResult, txResult, appResult] = await Promise.allSettled([
      api.walletSummary(token),
      api.walletTransactions(token),
      api.myDriverOnboarding(token),
    ]);
    if (walletResult.status === "fulfilled" && walletResult.value) {
      setWallet(walletResult.value);
    }
    if (txResult.status === "fulfilled" && txResult.value) {
      setTransactions(txResult.value);
    }
    if (appResult.status === "fulfilled" && appResult.value) {
      setUpiId(appResult.value.upi_id ?? null);
      setBankLast4(appResult.value.bank_account_last4 ?? null);
    }
  }, [token]);

  useEffect(() => { void load(); }, [load]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }, [load]);

  function handleRequestPayout() {
    if (!wallet) return;
    const balance = wallet.wallet.balance_paise;
    if (balance < 10000) {
      Alert.alert("Minimum payout", "You need at least ₹100 to request a payout.");
      return;
    }
    setPayoutOpen(true);
  }

  async function doPayout(method: "upi" | "bank") {
    if (!wallet) return;
    const balance = wallet.wallet.balance_paise;
    setPayoutOpen(false);
    await run("Requesting payout", async () => {
      await api.requestPayout(token, balance, method);
      haptics.success();
      setCelebrate(true);
      await load();
    });
  }

  function renderTransaction({ item, index }: { item: Transaction; index: number }) {
    const isCredit = item.type === "credit" || item.amount_paise > 0;
    const tint = isCredit ? GREEN : RED;
    return (
      <FadeSlideIn index={index}>
        <Card unpadded style={styles.txRow}>
          <View style={[styles.txIcon, { backgroundColor: alpha(tint, "16"), borderColor: alpha(tint, "33") }]}>
            <Ionicons name={isCredit ? "arrow-down-outline" : "arrow-up-outline"} size={14} color={tint} />
          </View>
          <View style={styles.txLeft}>
            <Text style={styles.txType}>{titleCase(item.type)}</Text>
            <Text style={styles.txDate}>{fmtTs(item.created_at)}</Text>
          </View>
          <View style={styles.txRight}>
            <View style={[styles.txAmountChip, { backgroundColor: alpha(tint, "14"), borderColor: alpha(tint, "40") }]}>
              <Text style={[styles.txAmount, { color: tint }]}>
                {isCredit ? "+" : "−"}{formatCurrency(Math.abs(item.amount_paise))}
              </Text>
            </View>
            <Text style={styles.txStatus}>{titleCase(item.status)}</Text>
          </View>
        </Card>
      </FadeSlideIn>
    );
  }

  return (
    <>
    {/* Payout method sheet */}
    <Modal visible={payoutOpen} transparent animationType="none" onRequestClose={() => setPayoutOpen(false)}>
      <SheetContainer onClose={() => setPayoutOpen(false)}>
        <View style={styles.sheetHandle} />
        <Text style={styles.sheetTitle}>Request Payout</Text>
        <Text style={styles.sheetSub}>
          {wallet ? `Payout ${formatCurrency(wallet.wallet.balance_paise)} — choose a method` : ""}
        </Text>

        {upiId && (
          <PressableScale haptic="light" scaleTo={0.98} style={styles.methodRow} onPress={() => doPayout("upi")}>
            <View style={[styles.methodIcon, { backgroundColor: alpha(colors.info, "16"), borderColor: alpha(colors.info, "33") }]}>
              <Ionicons name="flash-outline" size={18} color={colors.info} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.methodTitle}>UPI</Text>
              <Text style={styles.methodSub}>{upiId}</Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={colors.muted} />
          </PressableScale>
        )}
        {bankLast4 && (
          <PressableScale haptic="light" scaleTo={0.98} style={styles.methodRow} onPress={() => doPayout("bank")}>
            <View style={[styles.methodIcon, { backgroundColor: alpha(colors.purple, "16"), borderColor: alpha(colors.purple, "33") }]}>
              <Ionicons name="business-outline" size={18} color={colors.purple} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.methodTitle}>Bank Account</Text>
              <Text style={styles.methodSub}>•••• {bankLast4}</Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={colors.muted} />
          </PressableScale>
        )}
        {!upiId && !bankLast4 && (
          <PressableScale haptic="light" scaleTo={0.98} style={styles.methodRow} onPress={() => doPayout("upi")}>
            <View style={[styles.methodIcon, { backgroundColor: alpha(GREEN, "16"), borderColor: alpha(GREEN, "33") }]}>
              <Ionicons name="cash-outline" size={18} color={GREEN} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.methodTitle}>Request Payout</Text>
              <Text style={styles.methodSub}>Default method</Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={colors.muted} />
          </PressableScale>
        )}

        <Button title="Cancel" variant="secondary" haptic="light" onPress={() => setPayoutOpen(false)} style={{ marginTop: 6 }} />
        <View style={{ height: 18 }} />
      </SheetContainer>
    </Modal>

    <FlatList
      style={styles.container}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.brand} />}
      ListHeaderComponent={
        <>
          {loading && !refreshing && !wallet && <WalletCardSkeleton />}
          {wallet && (
            <FadeSlideIn index={0}>
              <Card glow={GREEN} style={styles.walletCard}>
                <Text style={styles.walletLabel}>AVAILABLE BALANCE</Text>
                <Text style={styles.walletBalance}>{formatCurrency(wallet.wallet.balance_paise)}</Text>
                <View style={styles.statsRow}>
                  <View style={styles.stat}>
                    <Text style={styles.statValue}>{formatCurrency(wallet.wallet.total_earnings_paise)}</Text>
                    <Text style={styles.statLabel}>Total Earned</Text>
                  </View>
                  <View style={styles.statDivider} />
                  <View style={styles.stat}>
                    <Text style={styles.statValue}>{wallet.earnings.deliveries}</Text>
                    <Text style={styles.statLabel}>Deliveries</Text>
                  </View>
                  <View style={styles.statDivider} />
                  <View style={styles.stat}>
                    <Text style={styles.statValue}>{formatCurrency(Number(wallet.pendingPayouts.requested_paise) || 0)}</Text>
                    <Text style={styles.statLabel}>Pending</Text>
                  </View>
                </View>
                <Button
                  title="Request Payout"
                  variant="success"
                  haptic="medium"
                  onPress={handleRequestPayout}
                  containerStyle={{ width: "100%" }}
                />
                <Button
                  title="Update Payment Method"
                  variant="secondary"
                  size="sm"
                  haptic="light"
                  onPress={() => navigation.navigate("DriverOnboarding")}
                  containerStyle={{ width: "100%", marginTop: 10 }}
                />
              </Card>
            </FadeSlideIn>
          )}
          <SectionLabel line>Transactions</SectionLabel>
          {loading && !refreshing && transactions.length === 0 && (
            <View>{Array.from({ length: 4 }).map((_, i) => <TransactionSkeleton key={i} />)}</View>
          )}
          {transactions.length === 0 && !loading && (
            <EmptyState
              icon="wallet-outline"
              tint={GREEN}
              title="No transactions yet"
              subtitle="Your delivery earnings and payouts will appear here."
            />
          )}
        </>
      }
      data={transactions.slice(0, txLimit)}
      keyExtractor={item => item.id}
      renderItem={renderTransaction}
      ListFooterComponent={
        transactions.length > txLimit ? (
          <PressableScale haptic="light" style={styles.moreBtn} onPress={() => setTxLimit(l => l + 10)}>
            <Text style={styles.moreBtnText}>Load more</Text>
          </PressableScale>
        ) : null
      }
    />
    <Celebration visible={celebrate} onDone={() => setCelebrate(false)} message="Payout requested" accent={GREEN} />
    </>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 16, paddingBottom: 40 },
  walletCard: {
    padding: 20,
    marginBottom: 20,
    alignItems: "center",
  },
  walletLabel: { ...t.label, marginBottom: 6 },
  walletBalance: { ...t.stat, fontSize: 40, color: GREEN, marginBottom: 16 },
  statsRow: { flexDirection: "row", width: "100%", marginBottom: 16 },
  stat: { flex: 1, alignItems: "center" },
  statValue: { color: colors.text, fontSize: 15, fontWeight: "700", letterSpacing: -0.3, fontVariant: ["tabular-nums"] },
  statLabel: { color: TEXT2, fontSize: 11, marginTop: 2 },
  statDivider: { width: StyleSheet.hairlineWidth, backgroundColor: colors.borderLight },

  txRow: {
    padding: 14,
    marginBottom: 8,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  txIcon: {
    width: 28,
    height: 28,
    borderRadius: 9,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  txLeft: { flex: 1 },
  txRight: { alignItems: "flex-end", gap: 3 },
  txType: { color: colors.text, fontSize: 14, fontWeight: "600" },
  txDate: { color: colors.muted, fontSize: 11, marginTop: 2 },
  txAmountChip: {
    borderRadius: radius.sm,
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  txAmount: { fontSize: 14, fontWeight: "800", letterSpacing: -0.2, fontVariant: ["tabular-nums"] },
  txStatus: { color: colors.muted, fontSize: 11 },

  moreBtn: { alignItems: "center", paddingVertical: 12 },
  moreBtnText: { color: colors.brand, fontSize: 14, fontWeight: "600" },

  // Payout sheet
  backdrop: { flex: 1, backgroundColor: colors.backdrop, justifyContent: "flex-end" },
  sheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: radius.sheet,
    borderTopRightRadius: radius.sheet,
    borderWidth: 1,
    borderColor: colors.border,
    paddingTop: 12,
    paddingHorizontal: 20,
    paddingBottom: 16,
  },
  sheetHandle: { width: 40, height: 4, borderRadius: 2, backgroundColor: colors.borderStrong, alignSelf: "center", marginBottom: 16 },
  sheetTitle: { ...t.heading, fontSize: 18, marginBottom: 4 },
  sheetSub: { color: TEXT2, fontSize: 13, marginBottom: 16 },
  methodRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.borderLight,
    borderRadius: radius.lg,
    padding: 14,
    marginBottom: 10,
  },
  methodIcon: {
    width: 36,
    height: 36,
    borderRadius: 11,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  methodTitle: { color: colors.text, fontSize: 15, fontWeight: "700" },
  methodSub: { color: TEXT2, fontSize: 12, marginTop: 1 },
});
