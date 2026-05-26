import React, { useCallback, useEffect, useState } from "react";
import {
  Alert,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useNavigation } from "@react-navigation/native";
import { api } from "../../api";
import { useAuth } from "../../context/AuthContext";
import { WalletSummary } from "../../types";
import { fmtTs, formatCurrency, titleCase, useOperation } from "../../utils";
import { WalletCardSkeleton, TransactionSkeleton } from "../../components/Skeleton";

type Transaction = { id: string; type: string; amount_paise: number; status: string; created_at: string };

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

  async function handleRequestPayout() {
    if (!wallet) return;
    const balance = wallet.wallet.balance_paise;
    if (balance < 10000) {
      Alert.alert("Minimum payout", "You need at least ₹100 to request a payout.");
      return;
    }

    const doPayout = async (method: "upi" | "bank") => {
      await run("Requesting payout", async () => {
        await api.requestPayout(token, balance, method);
        await load();
      });
    };

    const buttons: { text: string; onPress?: () => void; style?: "cancel" | "destructive" }[] = [
      { text: "Cancel", style: "cancel" },
    ];
    if (upiId) buttons.push({ text: `Via UPI (${upiId})`, onPress: () => doPayout("upi") });
    if (bankLast4) buttons.push({ text: `Via Bank (••••${bankLast4})`, onPress: () => doPayout("bank") });
    if (!upiId && !bankLast4) buttons.push({ text: "Request", onPress: () => doPayout("upi") });

    Alert.alert(
      "Request Payout",
      `Payout ${formatCurrency(balance)} — choose method:`,
      buttons
    );
  }

  function renderTransaction({ item }: { item: Transaction }) {
    const isCredit = item.type === "credit" || item.amount_paise > 0;
    return (
      <View style={styles.txRow}>
        <View style={styles.txLeft}>
          <Text style={styles.txType}>{titleCase(item.type)}</Text>
          <Text style={styles.txDate}>{fmtTs(item.created_at)}</Text>
        </View>
        <View style={styles.txRight}>
          <Text style={[styles.txAmount, isCredit ? styles.credit : styles.debit]}>
            {isCredit ? "+" : "−"}{formatCurrency(Math.abs(item.amount_paise))}
          </Text>
          <Text style={styles.txStatus}>{titleCase(item.status)}</Text>
        </View>
      </View>
    );
  }

  return (
    <FlatList
      style={styles.container}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#E23744" />}
      ListHeaderComponent={
        <>
          {loading && !refreshing && !wallet && <WalletCardSkeleton />}
          {wallet && (
            <View style={styles.walletCard}>
              <Text style={styles.walletLabel}>Available Balance</Text>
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
              <Pressable style={styles.payoutBtn} onPress={handleRequestPayout}>
                <Text style={styles.payoutBtnText}>Request Payout</Text>
              </Pressable>
              <Pressable style={styles.updatePaymentBtn} onPress={() => navigation.navigate("DriverOnboarding")}>
                <Text style={styles.updatePaymentBtnText}>Update Payment Method</Text>
              </Pressable>
            </View>
          )}
          <Text style={styles.sectionLabel}>Transactions</Text>
          {loading && !refreshing && transactions.length === 0 && (
            <View>{Array.from({ length: 4 }).map((_, i) => <TransactionSkeleton key={i} />)}</View>
          )}
          {transactions.length === 0 && !loading && (
            <Text style={styles.empty}>No transactions yet.</Text>
          )}
        </>
      }
      data={transactions.slice(0, txLimit)}
      keyExtractor={item => item.id}
      renderItem={renderTransaction}
      ListFooterComponent={
        transactions.length > txLimit ? (
          <Pressable style={styles.moreBtn} onPress={() => setTxLimit(l => l + 10)}>
            <Text style={styles.moreBtnText}>Load more</Text>
          </Pressable>
        ) : null
      }
    />
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#0f0f0f" },
  content: { padding: 16, paddingBottom: 40 },
  walletCard: {
    backgroundColor: "#1a1a1a",
    borderRadius: 12,
    padding: 20,
    marginBottom: 20,
    borderWidth: 1,
    borderColor: "#2a2a2a",
    alignItems: "center",
  },
  walletLabel: { color: "#888", fontSize: 13, marginBottom: 4 },
  walletBalance: { color: "#fff", fontSize: 36, fontWeight: "800", marginBottom: 16 },
  statsRow: { flexDirection: "row", width: "100%", marginBottom: 16 },
  stat: { flex: 1, alignItems: "center" },
  statValue: { color: "#fff", fontSize: 15, fontWeight: "700" },
  statLabel: { color: "#888", fontSize: 11, marginTop: 2 },
  statDivider: { width: 1, backgroundColor: "#2a2a2a" },
  payoutBtn: {
    backgroundColor: "#E23744",
    borderRadius: 8,
    paddingVertical: 12,
    paddingHorizontal: 32,
    width: "100%",
    alignItems: "center",
  },
  payoutBtnText: { color: "#fff", fontWeight: "700", fontSize: 15 },
  updatePaymentBtn: {
    borderRadius: 8,
    paddingVertical: 10,
    paddingHorizontal: 32,
    width: "100%",
    alignItems: "center",
    marginTop: 10,
    borderWidth: 1,
    borderColor: "#333",
  },
  updatePaymentBtnText: { color: "#888", fontWeight: "600", fontSize: 14 },
  sectionLabel: { color: "#888", fontSize: 12, fontWeight: "600", textTransform: "uppercase", letterSpacing: 1, marginBottom: 10 },
  empty: { color: "#555", fontSize: 14, textAlign: "center", marginVertical: 16 },
  txRow: {
    backgroundColor: "#1a1a1a",
    borderRadius: 10,
    padding: 14,
    marginBottom: 8,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#2a2a2a",
  },
  txLeft: { flex: 1 },
  txRight: { alignItems: "flex-end" },
  txType: { color: "#fff", fontSize: 14, fontWeight: "600" },
  txDate: { color: "#666", fontSize: 11, marginTop: 2 },
  txAmount: { fontSize: 15, fontWeight: "700" },
  txStatus: { color: "#666", fontSize: 11, marginTop: 2 },
  credit: { color: "#22c55e" },
  debit: { color: "#ef4444" },
  moreBtn: { alignItems: "center", paddingVertical: 12 },
  moreBtnText: { color: "#E23744", fontSize: 14 },
});
