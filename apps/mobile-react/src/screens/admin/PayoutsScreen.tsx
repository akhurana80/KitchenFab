import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator, Alert, Pressable, RefreshControl, ScrollView,
  StyleSheet, Text, View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { api } from "../../api";
import { useAuth } from "../../context/AuthContext";
import { colors, radius, alpha } from "../../theme";
import { Button, EmptyState } from "../../components/ui";
import type { DuePayout, PayoutRow, PayoutStatus } from "../../types";

// Admin Payouts (under Financials). "Due" lists the weekly cycles OG owes each
// restaurant; running the batch pays OG bank → restaurant bank. In sandbox each
// processing payout is resolved to paid/failed here, mirroring the order-payment
// simulator. History carries each payout's UTR.

const rupees = (paise: number) =>
  `₹${(paise / 100).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const STATUS_COLOR: Record<PayoutStatus, string> = {
  pending: colors.sub,
  processing: "#D97706",
  paid: "#059669",
  failed: "#DC2626",
};

function StatusPill({ status }: { status: PayoutStatus }) {
  return (
    <View style={[styles.pill, { backgroundColor: alpha(STATUS_COLOR[status], "1F") }]}>
      <Text style={[styles.pillText, { color: STATUS_COLOR[status] }]}>{status}</Text>
    </View>
  );
}

export function AdminPayoutsScreen({ embedded = false }: { embedded?: boolean }) {
  const insets = useSafeAreaInsets();
  const { token } = useAuth();

  const [tab, setTab] = useState<"due" | "history">("due");
  const [due, setDue] = useState<DuePayout[]>([]);
  const [history, setHistory] = useState<PayoutRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [running, setRunning] = useState(false);

  const load = useCallback(async () => {
    if (!token) return;
    try {
      const [d, h] = await Promise.all([api.duePayouts(token), api.payoutHistory(token)]);
      setDue(d.due);
      setHistory(h.payouts);
    } catch (err) {
      Alert.alert("Payouts", err instanceof Error ? err.message : "Failed to load payouts");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [token]);

  useEffect(() => { void load(); }, [load]);

  const runnable = useMemo(() => due.filter(d => !d.blocked), [due]);
  const blocked = useMemo(() => due.filter(d => d.blocked), [due]);
  const dueTotal = useMemo(() => runnable.reduce((s, d) => s + d.cycle.netPayoutPaise, 0), [runnable]);

  const runBatch = () => {
    if (!token || runnable.length === 0) return;
    Alert.alert(
      "Run payouts",
      `Pay ${runnable.length} restaurant${runnable.length === 1 ? "" : "s"} · ${rupees(dueTotal)}?`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Run",
          style: "default",
          onPress: async () => {
            setRunning(true);
            try {
              const cycles = runnable.map(d => ({ restaurantId: d.restaurantId, cycleStart: d.cycle.cycleStart }));
              const r = await api.runPayouts(token, cycles);
              Alert.alert("Payouts", `Ran ${r.ran} · ${r.paid} paid · ${r.processing} processing · ${r.failed} failed`);
              await load();
              setTab("history");
            } catch (err) {
              Alert.alert("Payouts", err instanceof Error ? err.message : "Payout run failed");
            } finally {
              setRunning(false);
            }
          },
        },
      ]
    );
  };

  const simulate = async (id: string, outcome: "success" | "failure") => {
    if (!token) return;
    try {
      await api.simulatePayout(token, id, outcome);
      await load();
    } catch (err) {
      Alert.alert("Payouts", err instanceof Error ? err.message : "Simulation failed");
    }
  };

  const retry = async (id: string) => {
    if (!token) return;
    try {
      await api.retryPayout(token, id);
      await load();
    } catch (err) {
      Alert.alert("Payouts", err instanceof Error ? err.message : "Retry failed");
    }
  };

  if (loading) {
    return <View style={styles.center}><ActivityIndicator color={colors.purple} /></View>;
  }

  return (
    <View style={[styles.root, { paddingTop: embedded ? 4 : insets.top + 8 }]}>
      <View style={styles.segment}>
        {(["due", "history"] as const).map(t => {
          const isActive = t === tab;
          return (
            <Pressable key={t} onPress={() => setTab(t)} style={[styles.segBtn, isActive && styles.segBtnActive]}>
              <Text style={[styles.segText, isActive && styles.segTextActive]}>
                {t === "due" ? `Due${runnable.length ? ` (${runnable.length})` : ""}` : "History"}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); void load(); }} tintColor={colors.purple} />}
      >
        {tab === "due" ? (
          <>
            <View style={styles.runCard}>
              <Text style={styles.runTitle}>{runnable.length} due · {rupees(dueTotal)}</Text>
              <Text style={styles.runSub}>Paid from OG's bank account to each restaurant's account.</Text>
              <Button title={running ? "Running…" : "Run payouts"} onPress={runBatch} disabled={running || runnable.length === 0} style={{ marginTop: 12 }} />
            </View>

            {runnable.length === 0 && blocked.length === 0 ? (
              <EmptyState title="No payouts due" subtitle="All settled cycles have been paid." />
            ) : (
              <>
                {runnable.map(d => (
                  <View key={`${d.restaurantId}|${d.cycle.cycleStart}`} style={styles.row}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.rowName}>
                        {d.restaurantName}
                        {d.existingStatus === "failed" ? <Text style={styles.retryTag}>  · retry</Text> : null}
                      </Text>
                      <Text style={styles.rowSub}>{d.cycle.label} · {d.accountLast4 ? `••••${d.accountLast4}` : "no acct"}</Text>
                    </View>
                    <Text style={styles.rowAmount}>{rupees(d.cycle.netPayoutPaise)}</Text>
                  </View>
                ))}
                {blocked.map(d => (
                  <View key={`${d.restaurantId}|${d.cycle.cycleStart}`} style={[styles.row, { opacity: 0.6 }]}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.rowName}>{d.restaurantName}</Text>
                      <Text style={[styles.rowSub, { color: "#D97706" }]}>No bank details — add to pay</Text>
                    </View>
                    <Text style={styles.rowAmount}>{rupees(d.cycle.netPayoutPaise)}</Text>
                  </View>
                ))}
              </>
            )}
          </>
        ) : (
          history.length === 0 ? (
            <EmptyState title="No payouts yet" subtitle="Run a batch from the Due tab." />
          ) : (
            history.map(p => (
              <View key={p.id} style={styles.histRow}>
                <View style={styles.histTop}>
                  <Text style={styles.rowName}>{p.restaurantName}</Text>
                  <Text style={styles.rowAmount}>{rupees(p.netPaise)}</Text>
                </View>
                <View style={styles.histMeta}>
                  <Text style={styles.rowSub}>{p.cycleStart} → {p.cycleEnd}</Text>
                  <StatusPill status={p.status} />
                </View>
                {p.providerRef ? <Text style={styles.utr}>UTR {p.providerRef}</Text> : null}
                {p.status === "failed" && p.failureReason ? <Text style={styles.failReason}>{p.failureReason}</Text> : null}
                <View style={styles.actions}>
                  {p.provider === "sandbox" && p.status === "processing" && (
                    <>
                      <Pressable onPress={() => simulate(p.id, "success")} style={[styles.actBtn, { backgroundColor: alpha("#059669", "1F") }]}>
                        <Text style={[styles.actText, { color: "#059669" }]}>Mark paid</Text>
                      </Pressable>
                      <Pressable onPress={() => simulate(p.id, "failure")} style={[styles.actBtn, { backgroundColor: alpha("#DC2626", "1F") }]}>
                        <Text style={[styles.actText, { color: "#DC2626" }]}>Fail</Text>
                      </Pressable>
                    </>
                  )}
                  {p.status === "failed" && (
                    <Pressable onPress={() => retry(p.id)} style={[styles.actBtn, { backgroundColor: alpha(colors.purple, "1F") }]}>
                      <Text style={[styles.actText, { color: colors.purple }]}>Retry</Text>
                    </Pressable>
                  )}
                </View>
              </View>
            ))
          )
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  center: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: colors.bg },
  content: { padding: 16, paddingBottom: 40, gap: 10 },
  segment: {
    flexDirection: "row", alignSelf: "flex-start", marginHorizontal: 16, marginBottom: 4,
    padding: 3, gap: 3, backgroundColor: colors.card, borderRadius: radius.md,
    borderWidth: 1, borderColor: colors.border,
  },
  segBtn: { paddingHorizontal: 16, paddingVertical: 7, borderRadius: radius.sm },
  segBtnActive: { backgroundColor: colors.purple },
  segText: { color: colors.sub, fontSize: 13, fontWeight: "700" },
  segTextActive: { color: "#FFFFFF" },
  runCard: { backgroundColor: colors.card, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, padding: 16 },
  runTitle: { color: colors.text, fontSize: 16, fontWeight: "800" },
  runSub: { color: colors.sub, fontSize: 12, marginTop: 2 },
  row: {
    flexDirection: "row", alignItems: "center", backgroundColor: colors.card,
    borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, padding: 14,
  },
  rowName: { color: colors.text, fontSize: 14, fontWeight: "700" },
  rowSub: { color: colors.sub, fontSize: 12, marginTop: 2 },
  rowAmount: { color: colors.text, fontSize: 15, fontWeight: "800" },
  retryTag: { color: "#DC2626", fontSize: 12, fontWeight: "700" },
  histRow: { backgroundColor: colors.card, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, padding: 14, gap: 6 },
  histTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  histMeta: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  utr: { color: colors.sub, fontSize: 11, fontFamily: "monospace" },
  failReason: { color: "#DC2626", fontSize: 12 },
  pill: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999 },
  pillText: { fontSize: 11, fontWeight: "700", textTransform: "capitalize" },
  actions: { flexDirection: "row", gap: 8, marginTop: 2 },
  actBtn: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: radius.sm },
  actText: { fontSize: 12, fontWeight: "700" },
});
