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
import type { DuePayout, PayoutCycleDetail, PayoutRow, PayoutStatus } from "../../types";

// Admin Payouts (under Financials). Paid PER RESTAURANT with a manual review:
// pick a restaurant's due cycle → see every completed order + verified total →
// "Pay this restaurant" (OG bank → restaurant bank). Sandbox resolves each
// processing payout to paid/failed. History carries each payout's UTR.

const rupees = (paise: number) =>
  `₹${(paise / 100).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const fmtDateTime = (iso: string) =>
  new Date(iso).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });

const STATUS_COLOR: Record<PayoutStatus, string> = {
  pending: colors.sub, processing: "#D97706", paid: "#059669", failed: "#DC2626",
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

  const [review, setReview] = useState<PayoutCycleDetail | null>(null);
  const [reviewLoading, setReviewLoading] = useState(false);
  const [paying, setPaying] = useState(false);
  const [ordersOpen, setOrdersOpen] = useState(false);   // order list collapsed by default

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

  const openReview = async (d: DuePayout) => {
    if (!token) return;
    setReviewLoading(true);
    setReview(null);
    setOrdersOpen(false);
    try {
      setReview(await api.payoutCycleDetail(token, d.restaurantId, d.cycle.cycleStart));
    } catch (err) {
      Alert.alert("Payouts", err instanceof Error ? err.message : "Failed to load cycle");
    } finally {
      setReviewLoading(false);
    }
  };

  const payReviewed = () => {
    if (!token || !review) return;
    Alert.alert(
      "Pay restaurant",
      `Pay ${review.restaurantName} ${rupees(review.cycle.netPayoutPaise)} for ${review.orders.length} order${review.orders.length === 1 ? "" : "s"}?`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Pay",
          onPress: async () => {
            setPaying(true);
            try {
              const r = await api.runPayouts(token, [{ restaurantId: review.restaurantId, cycleStart: review.cycle.cycleStart }]);
              Alert.alert("Payouts", r.failed ? `Payout failed for ${review.restaurantName}` : `Payout ${r.paid ? "sent" : "processing"} for ${review.restaurantName}`);
              setReview(null);
              await load();
              setTab("history");
            } catch (err) {
              Alert.alert("Payouts", err instanceof Error ? err.message : "Payout failed");
            } finally {
              setPaying(false);
            }
          },
        },
      ]
    );
  };

  const simulate = async (id: string, outcome: "success" | "failure") => {
    if (!token) return;
    try { await api.simulatePayout(token, id, outcome); await load(); }
    catch (err) { Alert.alert("Payouts", err instanceof Error ? err.message : "Simulation failed"); }
  };
  const retry = async (id: string) => {
    if (!token) return;
    try { await api.retryPayout(token, id); await load(); }
    catch (err) { Alert.alert("Payouts", err instanceof Error ? err.message : "Retry failed"); }
  };

  if (loading) {
    return <View style={styles.center}><ActivityIndicator color={colors.purple} /></View>;
  }

  // ── Review view (per restaurant) ──
  if (review || reviewLoading) {
    return (
      <View style={[styles.root, { paddingTop: embedded ? 4 : insets.top + 8 }]}>
        <ScrollView contentContainerStyle={styles.content}>
          <Pressable onPress={() => setReview(null)} style={styles.backBtn}>
            <Text style={styles.backText}>‹ Back to due list</Text>
          </Pressable>
          {reviewLoading || !review ? (
            <ActivityIndicator color={colors.purple} style={{ marginTop: 24 }} />
          ) : (
            <>
              <View style={styles.reviewHead}>
                <Text style={styles.reviewName}>{review.restaurantName}</Text>
                <Text style={styles.reviewSub}>Cycle {review.cycle.label} · {review.orders.length} order{review.orders.length === 1 ? "" : "s"}</Text>
                <Text style={styles.reviewBank}>To {review.bankName ?? "bank"} {review.accountLast4 ? `••••${review.accountLast4}` : ""} · {review.ifscCode ?? "—"}</Text>
                <Text style={styles.reviewNet}>{rupees(review.cycle.netPayoutPaise)}</Text>
                <Text style={styles.reviewNetLabel}>Net payout</Text>
              </View>

              {/* Collapsible — can be many orders */}
              <Pressable onPress={() => setOrdersOpen(o => !o)} style={styles.collapseHead}>
                <Text style={styles.collapseTitle}>Completed orders ({review.orders.length})</Text>
                <View style={styles.collapseRight}>
                  <Text style={styles.collapseTotal}>{rupees(review.ordersGrossPaise)}</Text>
                  <Text style={styles.chevron}>{ordersOpen ? "▲" : "▼"}</Text>
                </View>
              </Pressable>
              {ordersOpen && (
                <>
                  {review.orders.map(o => (
                    <View key={o.id} style={styles.orderRow}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.orderId}>{o.id.slice(0, 8).toUpperCase()} · {o.orderType.replace(/_/g, " ")}</Text>
                        <Text style={styles.orderWhen}>{fmtDateTime(o.createdAt)}</Text>
                      </View>
                      <Text style={styles.orderAmt}>{rupees(o.grossPaise)}</Text>
                    </View>
                  ))}
                  <View style={[styles.orderRow, styles.totalRow]}>
                    <Text style={styles.totalLabel}>Total gross ({review.orders.length})</Text>
                    <Text style={styles.totalAmt}>{rupees(review.ordersGrossPaise)}</Text>
                  </View>
                </>
              )}

              <View style={styles.deductions}>
                <Row label="Gross" value={rupees(review.cycle.grossPaise)} />
                <Row label="Commission" value={`− ${rupees(review.cycle.commissionPaise)}`} red />
                <Row label="Convenience fee" value={`− ${rupees(review.cycle.convenienceFeePaise)}`} red />
                <Row label="GST on charges (18%)" value={`− ${rupees(review.cycle.gstOnChargesPaise)}`} red />
                <View style={styles.netDivider} />
                <Row label="Net payout" value={rupees(review.cycle.netPayoutPaise)} bold />
              </View>

              {review.existingStatus && review.existingStatus !== "failed" ? (
                <Text style={styles.note}>Already {review.existingStatus} — see History.</Text>
              ) : !review.hasBankDetails ? (
                <Text style={[styles.note, { color: "#D97706" }]}>No bank details on file — add them before paying.</Text>
              ) : (
                <Button title={paying ? "Paying…" : `Pay ${rupees(review.cycle.netPayoutPaise)}`} onPress={payReviewed} disabled={paying} style={{ marginTop: 8 }} />
              )}
            </>
          )}
        </ScrollView>
      </View>
    );
  }

  // ── Main (due list + history) ──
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
            <Text style={styles.hint}>Review each restaurant's orders, then pay it individually from OG's bank account.</Text>
            {runnable.length === 0 && blocked.length === 0 ? (
              <EmptyState title="No payouts due" subtitle="All settled cycles have been paid." />
            ) : (
              <>
                {runnable.map(d => (
                  <Pressable key={`${d.restaurantId}|${d.cycle.cycleStart}`} style={styles.row} onPress={() => openReview(d)}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.rowName}>
                        {d.restaurantName}
                        {d.existingStatus === "failed" ? <Text style={styles.retryTag}>  · retry</Text> : null}
                      </Text>
                      <Text style={styles.rowSub}>{d.cycle.label} · {d.cycle.orders} order{d.cycle.orders === 1 ? "" : "s"} · {d.accountLast4 ? `••••${d.accountLast4}` : "no acct"}</Text>
                    </View>
                    <View style={{ alignItems: "flex-end" }}>
                      <Text style={styles.rowAmount}>{rupees(d.cycle.netPayoutPaise)}</Text>
                      <Text style={styles.reviewCta}>Review &amp; pay ›</Text>
                    </View>
                  </Pressable>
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
            <EmptyState title="No payouts yet" subtitle="Pay a restaurant from the Due tab." />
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

function Row({ label, value, red, bold }: { label: string; value: string; red?: boolean; bold?: boolean }) {
  return (
    <View style={styles.dedRow}>
      <Text style={[styles.dedLabel, bold && styles.dedBold]}>{label}</Text>
      <Text style={[styles.dedValue, red && { color: "#DC2626" }, bold && styles.dedBold]}>{value}</Text>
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
  hint: { color: colors.sub, fontSize: 12, marginBottom: 2 },
  row: {
    flexDirection: "row", alignItems: "center", backgroundColor: colors.card,
    borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, padding: 14,
  },
  rowName: { color: colors.text, fontSize: 14, fontWeight: "700" },
  rowSub: { color: colors.sub, fontSize: 12, marginTop: 2 },
  rowAmount: { color: colors.text, fontSize: 15, fontWeight: "800" },
  reviewCta: { color: colors.purple, fontSize: 11, fontWeight: "700", marginTop: 2 },
  retryTag: { color: "#DC2626", fontSize: 12, fontWeight: "700" },
  // Review
  backBtn: { paddingVertical: 4 },
  backText: { color: colors.sub, fontSize: 14, fontWeight: "600" },
  reviewHead: { backgroundColor: colors.card, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, padding: 16 },
  reviewName: { color: colors.text, fontSize: 18, fontWeight: "800" },
  reviewSub: { color: colors.sub, fontSize: 13, marginTop: 2 },
  reviewBank: { color: colors.sub, fontSize: 11, marginTop: 4 },
  reviewNet: { color: colors.text, fontSize: 26, fontWeight: "900", marginTop: 10 },
  reviewNetLabel: { color: colors.sub, fontSize: 11, textTransform: "uppercase", letterSpacing: 0.5 },
  collapseHead: {
    flexDirection: "row", alignItems: "center", justifyContent: "space-between",
    backgroundColor: colors.card, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border,
    paddingHorizontal: 14, paddingVertical: 13, marginTop: 4,
  },
  collapseTitle: { color: colors.text, fontSize: 14, fontWeight: "700" },
  collapseRight: { flexDirection: "row", alignItems: "center", gap: 10 },
  collapseTotal: { color: colors.text, fontSize: 14, fontWeight: "800" },
  chevron: { color: colors.sub, fontSize: 11 },
  orderRow: {
    flexDirection: "row", alignItems: "center", backgroundColor: colors.card,
    borderRadius: radius.sm, borderWidth: 1, borderColor: colors.border, padding: 12,
  },
  orderId: { color: colors.text, fontSize: 13, fontWeight: "600", textTransform: "capitalize" },
  orderWhen: { color: colors.sub, fontSize: 11, marginTop: 2 },
  orderAmt: { color: colors.text, fontSize: 14, fontWeight: "700" },
  totalRow: { backgroundColor: alpha(colors.purple, "0D") },
  totalLabel: { color: colors.text, fontSize: 13, fontWeight: "800", flex: 1 },
  totalAmt: { color: colors.text, fontSize: 15, fontWeight: "800" },
  deductions: { backgroundColor: colors.card, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, padding: 14, gap: 6, marginTop: 4 },
  dedRow: { flexDirection: "row", justifyContent: "space-between" },
  dedLabel: { color: colors.sub, fontSize: 13 },
  dedValue: { color: colors.text, fontSize: 13 },
  dedBold: { fontWeight: "800", color: colors.text },
  netDivider: { height: 1, backgroundColor: colors.border, marginVertical: 2 },
  note: { color: colors.sub, fontSize: 13, marginTop: 4 },
  // History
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
