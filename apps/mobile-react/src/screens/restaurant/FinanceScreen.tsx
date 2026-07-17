import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Linking,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { api } from "../../api";
import { config } from "../../config";
import { useAuth } from "../../context/AuthContext";
import { formatCurrency } from "../../utils";
import { colors, radius, alpha } from "../../theme";
import { Badge, Button, Card, EmptyState, FadeSlideIn, SectionLabel } from "../../components/ui";
import type { PayoutCycle, RestaurantInvoice } from "../../types";

type TabKey = "payouts" | "invoices";

function fmtDate(iso: string) {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-IN", {
    day: "2-digit", month: "short", year: "2-digit", timeZone: "UTC",
  });
}

function monthLabel(period: string) {
  const [y, m] = period.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString("en-IN", {
    month: "long", year: "numeric", timeZone: "UTC",
  });
}

/** Exact rupees-and-paise for invoice amounts (formatCurrency rounds to whole ₹). */
function fmtPaise(paise: number) {
  return `₹${(paise / 100).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function BreakdownRow({ label, value, negative, bold }: { label: string; value: number; negative?: boolean; bold?: boolean }) {
  return (
    <View style={styles.breakRow}>
      <Text style={[styles.breakLabel, bold && styles.breakBold]}>{label}</Text>
      <Text style={[styles.breakValue, negative && { color: colors.error }, bold && styles.breakBold]}>
        {negative ? `− ${fmtPaise(value)}` : fmtPaise(value)}
      </Text>
    </View>
  );
}

function CycleBreakdown({ cycle }: { cycle: PayoutCycle }) {
  return (
    <View style={styles.breakdown}>
      <BreakdownRow label={`Item sales (${cycle.orders} orders)`} value={cycle.itemsPaise} />
      {cycle.packagingPaise > 0 && <BreakdownRow label="Packaging charges" value={cycle.packagingPaise} />}
      <BreakdownRow label="Commission" value={cycle.commissionPaise} negative />
      <BreakdownRow label="Convenience fee" value={cycle.convenienceFeePaise} negative />
      <BreakdownRow label="GST on charges (18%)" value={cycle.gstOnChargesPaise} negative />
      <View style={styles.breakDivider} />
      <BreakdownRow label="Net payout" value={cycle.netPayoutPaise} bold />
    </View>
  );
}

export function RestaurantFinanceScreen() {
  const insets = useSafeAreaInsets();
  const { token } = useAuth();

  const [tab, setTab] = useState<TabKey>("payouts");
  const [restaurantId, setRestaurantId] = useState<string | null>(null);
  const [restaurantName, setRestaurantName] = useState("");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [currentCycle, setCurrentCycle] = useState<PayoutCycle | null>(null);
  const [pastCycles, setPastCycles] = useState<PayoutCycle[]>([]);
  const [selectedPast, setSelectedPast] = useState<PayoutCycle | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);

  const [invoices, setInvoices] = useState<RestaurantInvoice[]>([]);

  const load = useCallback(async () => {
    setError(null);
    try {
      const restaurants = await api.myRestaurants(token);
      const r = restaurants?.[0];
      if (!r) { setError("No restaurant found for this account"); return; }
      setRestaurantId(r.id);
      setRestaurantName(r.name);
      const [payouts, inv] = await Promise.all([
        api.restaurantFinancePayouts(token, r.id),
        api.restaurantFinanceInvoices(token, r.id),
      ]);
      setCurrentCycle(payouts.currentCycle);
      setPastCycles(payouts.pastCycles);
      setSelectedPast(prev => payouts.pastCycles.find(c => c.cycleStart === prev?.cycleStart) ?? payouts.pastCycles[0] ?? null);
      setInvoices(inv.invoices);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load finance data");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [token]);

  useEffect(() => { void load(); }, [load]);

  function openReport(cycle: PayoutCycle) {
    if (!restaurantId) return;
    const url = `${config.apiBaseUrl}/api/v1/restaurants/${restaurantId}/finance/payouts/report?start=${cycle.cycleStart}&token=${encodeURIComponent(token)}`;
    void Linking.openURL(url);
  }

  function openInvoice(inv: RestaurantInvoice) {
    if (!restaurantId) return;
    const url = `${config.apiBaseUrl}/api/v1/restaurants/${restaurantId}/finance/invoices/${inv.period}/download?token=${encodeURIComponent(token)}`;
    void Linking.openURL(url);
  }

  const payoutStatusColor = (s: PayoutCycle["status"]) =>
    s === "paid" ? colors.success : s === "processing" ? colors.warning : colors.info;

  return (
    <View style={[styles.root, { paddingTop: insets.top + 8 }]}>
      <Text style={styles.title}>{restaurantName || "Finance"}</Text>

      {/* Pill tabs: Payouts | Invoices & Taxes */}
      <View style={styles.tabRow}>
        {([["payouts", "Payouts"], ["invoices", "Invoices & Taxes"]] as [TabKey, string][]).map(([key, label]) => {
          const active = tab === key;
          return (
            <Pressable key={key} onPress={() => setTab(key)} style={[styles.tabPill, active && styles.tabPillActive]}>
              <Text style={[styles.tabPillText, active && styles.tabPillTextActive]}>{label}</Text>
            </Pressable>
          );
        })}
      </View>

      {loading ? (
        <View style={styles.center}><ActivityIndicator color={colors.warning} /></View>
      ) : error ? (
        <EmptyState emoji="⚠️" title="Couldn't load finance" subtitle={error} ctaLabel="Retry" onCtaPress={() => { setLoading(true); void load(); }} />
      ) : (
        <ScrollView
          contentContainerStyle={{ paddingBottom: insets.bottom + 32, paddingHorizontal: 16 }}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); void load(); }} tintColor={colors.warning} />}
        >
          {tab === "payouts" ? (
            <>
              {/* ── Current cycle ── */}
              <SectionLabel line>Current cycle</SectionLabel>
              {currentCycle && (
                <FadeSlideIn index={0}>
                  <Card style={styles.cardGap}>
                    <Text style={styles.estLabel}>Est. payout ({fmtDate(currentCycle.cycleStart).slice(0, 6)} - {fmtDate(currentCycle.cycleEnd)})</Text>
                    <Text style={styles.bigAmount}>{fmtPaise(currentCycle.netPayoutPaise)}</Text>
                    <Text style={styles.ordersSub}>{currentCycle.orders} order{currentCycle.orders === 1 ? "" : "s"}</Text>
                    <View style={styles.dashedDivider} />
                    <View style={styles.twoCol}>
                      <View style={styles.col}>
                        <Text style={styles.colLabel}>Payout for</Text>
                        <Text style={styles.colValue}>{currentCycle.label}</Text>
                      </View>
                      <View style={styles.col}>
                        <Text style={styles.colLabel}>Payout date</Text>
                        <Text style={styles.colValue}>{fmtDate(currentCycle.payoutDate)}, by 9PM</Text>
                      </View>
                    </View>
                    <Pressable onPress={() => setDetailsOpen(v => !v)} style={styles.viewDetails}>
                      <Text style={styles.viewDetailsText}>{detailsOpen ? "Hide details" : "View details →"}</Text>
                    </Pressable>
                    {detailsOpen && <CycleBreakdown cycle={currentCycle} />}
                  </Card>
                </FadeSlideIn>
              )}

              {/* ── Past cycles ── */}
              <View style={styles.pastHeader}>
                <SectionLabel line>Past cycles</SectionLabel>
              </View>
              {pastCycles.length === 0 ? (
                <EmptyState emoji="🗓️" title="No past cycles yet" subtitle="Completed weekly cycles will appear here" />
              ) : (
                <>
                  <View style={styles.pickerRow}>
                    <Pressable style={styles.pickerBtn} onPress={() => setPickerOpen(true)}>
                      <Text style={styles.pickerBtnText}>🗓  {selectedPast?.label ?? "Select cycle"}  ▾</Text>
                    </Pressable>
                    {selectedPast && (
                      <Button title="⬇ Get report" size="sm" variant="secondary" onPress={() => openReport(selectedPast)} />
                    )}
                  </View>

                  {selectedPast && (
                    <FadeSlideIn index={1}>
                      <Card style={styles.cardGap}>
                        <View style={styles.twoCol}>
                          <View style={styles.col}>
                            <Text style={styles.colLabel}>Net payout</Text>
                            <Text style={styles.bigAmountSm}>{fmtPaise(selectedPast.netPayoutPaise)}</Text>
                            <Text style={styles.ordersSub}>{selectedPast.orders} order{selectedPast.orders === 1 ? "" : "s"}</Text>
                          </View>
                          <View style={styles.col}>
                            <Text style={styles.colLabel}>Status</Text>
                            <Badge
                              label={selectedPast.status.toUpperCase()}
                              color={payoutStatusColor(selectedPast.status)}
                              size="md"
                              style={{ alignSelf: "flex-start", marginTop: 4 }}
                            />
                          </View>
                        </View>
                        <View style={[styles.twoCol, { marginTop: 14 }]}>
                          <View style={styles.col}>
                            <Text style={styles.colLabel}>Payout for</Text>
                            <Text style={styles.colValue}>{selectedPast.label}</Text>
                          </View>
                          <View style={styles.col}>
                            <Text style={styles.colLabel}>Payout date</Text>
                            <Text style={styles.colValue}>{fmtDate(selectedPast.payoutDate)}</Text>
                          </View>
                        </View>
                        {selectedPast.payoutStatus === "paid" && selectedPast.payoutRef ? (
                          <View style={{ marginTop: 14 }}>
                            <Text style={styles.colLabel}>UTR / Reference</Text>
                            <Text style={[styles.colValue, { fontFamily: "monospace" }]}>{selectedPast.payoutRef}</Text>
                          </View>
                        ) : null}
                        <CycleBreakdown cycle={selectedPast} />
                      </Card>
                    </FadeSlideIn>
                  )}
                </>
              )}
            </>
          ) : (
            <>
              <SectionLabel line>Monthly tax invoices</SectionLabel>
              {invoices.length === 0 ? (
                <EmptyState emoji="🧾" title="No invoices yet" subtitle="Invoices are issued after each completed month" />
              ) : (
                invoices.map((inv, i) => (
                  <FadeSlideIn key={inv.invoiceNo} index={i}>
                    <Card style={styles.cardGap}>
                      <View style={styles.invHeader}>
                        <View>
                          <Text style={styles.invMonth}>{monthLabel(inv.period)}</Text>
                          <Text style={styles.invNo}>{inv.invoiceNo} · {inv.orders} orders</Text>
                        </View>
                        <Text style={styles.invTotal}>{fmtPaise(inv.totalPaise)}</Text>
                      </View>
                      <View style={styles.breakdown}>
                        <BreakdownRow label="Commission" value={inv.commissionPaise} />
                        <BreakdownRow label="Convenience fee" value={inv.convenienceFeePaise} />
                        <BreakdownRow label="SGST @ 9%" value={inv.sgstPaise} />
                        <BreakdownRow label="CGST @ 9%" value={inv.cgstPaise} />
                        <View style={styles.breakDivider} />
                        <BreakdownRow label="Total (deducted from payouts)" value={inv.totalPaise} bold />
                      </View>
                      <Button title="⬇ Download invoice" size="sm" variant="secondary" onPress={() => openInvoice(inv)} />
                    </Card>
                  </FadeSlideIn>
                ))
              )}
            </>
          )}
        </ScrollView>
      )}

      {/* Past-cycle picker */}
      <Modal visible={pickerOpen} transparent animationType="fade" onRequestClose={() => setPickerOpen(false)}>
        <Pressable style={styles.modalBackdrop} onPress={() => setPickerOpen(false)}>
          <View style={styles.modalSheet}>
            <Text style={styles.modalTitle}>Select payout cycle</Text>
            <ScrollView style={{ maxHeight: 380 }}>
              {pastCycles.map(c => {
                const active = c.cycleStart === selectedPast?.cycleStart;
                return (
                  <Pressable
                    key={c.cycleStart}
                    style={[styles.modalRow, active && styles.modalRowActive]}
                    onPress={() => { setSelectedPast(c); setPickerOpen(false); }}
                  >
                    <Text style={[styles.modalRowText, active && { color: colors.warning }]}>{c.label}</Text>
                    <Text style={styles.modalRowSub}>{fmtPaise(c.netPayoutPaise)} · {c.orders} orders</Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  title: { color: colors.text, fontSize: 22, fontWeight: "800", paddingHorizontal: 16, marginBottom: 12 },

  tabRow: { flexDirection: "row", gap: 10, paddingHorizontal: 16, marginBottom: 16 },
  tabPill: {
    paddingHorizontal: 18, paddingVertical: 9, borderRadius: 999,
    backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border,
  },
  tabPillActive: { backgroundColor: colors.text, borderColor: colors.text },
  tabPillText: { color: colors.text, fontSize: 14, fontWeight: "600" },
  tabPillTextActive: { color: colors.bg },

  cardGap: { marginBottom: 14 },

  estLabel: { color: colors.sub, fontSize: 13.5, fontWeight: "600" },
  bigAmount: { color: colors.text, fontSize: 32, fontWeight: "800", marginTop: 4 },
  bigAmountSm: { color: colors.text, fontSize: 24, fontWeight: "800", marginTop: 2 },
  ordersSub: { color: colors.sub, fontSize: 13, marginTop: 2 },
  dashedDivider: { borderBottomWidth: 1, borderStyle: "dashed", borderColor: colors.borderLight, marginVertical: 14 },

  twoCol: { flexDirection: "row" },
  col: { flex: 1 },
  colLabel: { color: colors.sub, fontSize: 12.5 },
  colValue: { color: colors.text, fontSize: 14.5, fontWeight: "700", marginTop: 3 },

  viewDetails: { marginTop: 14 },
  viewDetailsText: { color: colors.info, fontSize: 14.5, fontWeight: "700", textAlign: "center" },

  pastHeader: { marginTop: 10 },
  pickerRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 12, gap: 10 },
  pickerBtn: {
    flex: 1, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.borderLight,
    borderRadius: radius.md, paddingHorizontal: 14, paddingVertical: 10,
  },
  pickerBtnText: { color: colors.text, fontSize: 13.5, fontWeight: "600" },

  breakdown: { marginTop: 12, backgroundColor: colors.inset, borderRadius: radius.md, padding: 12 },
  breakRow: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 4 },
  breakLabel: { color: colors.sub, fontSize: 13 },
  breakValue: { color: colors.text, fontSize: 13, fontWeight: "600" },
  breakBold: { fontWeight: "800", fontSize: 14, color: colors.text },
  breakDivider: { borderBottomWidth: 1, borderColor: colors.borderLight, marginVertical: 6 },

  invHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 4 },
  invMonth: { color: colors.text, fontSize: 16, fontWeight: "800" },
  invNo: { color: colors.sub, fontSize: 12, marginTop: 2 },
  invTotal: { color: colors.text, fontSize: 18, fontWeight: "800" },

  modalBackdrop: { flex: 1, backgroundColor: alpha("#000000", "AA"), justifyContent: "center", padding: 24 },
  modalSheet: { backgroundColor: colors.card, borderRadius: radius.lg, padding: 18, borderWidth: 1, borderColor: colors.borderLight },
  modalTitle: { color: colors.text, fontSize: 16, fontWeight: "800", marginBottom: 12 },
  modalRow: { paddingVertical: 12, borderBottomWidth: 1, borderColor: colors.border },
  modalRowActive: {},
  modalRowText: { color: colors.text, fontSize: 14.5, fontWeight: "700" },
  modalRowSub: { color: colors.sub, fontSize: 12.5, marginTop: 2 },
});
