import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { api } from "../../api";
import { useAuth } from "../../context/AuthContext";
import { colors, radius } from "../../theme";
import { Button, EmptyState, SectionLabel } from "../../components/ui";

// ─── Report metadata (mirrors web-krew AdminReportsScreen) ───────────────────

type Col = { key: string; label: string; money?: boolean; num?: boolean; w?: number };
type ReportDef = {
  id: string;
  label: string;
  endpoint: string;
  period: "range" | "month";
  cols: Col[];
  note?: string;
};

const M = (label: string, key: string, w = 110): Col => ({ key, label, money: true, num: true, w });

const REPORTS: ReportDef[] = [
  {
    id: "gst-output", label: "GST Output", endpoint: "gst-output", period: "range",
    note: "Monthly output GST for GSTR-1 / 3B — 5% on food (remitted u/s 9(5)) + 18% on platform services.",
    cols: [
      { key: "month", label: "Month", w: 84 }, { key: "orders", label: "Orders", num: true, w: 64 },
      M("Taxable food+pkg", "taxableFoodPaise", 130), M("GST 5% (9(5))", "foodGstPaise"),
      M("Taxable services", "taxableServicesPaise", 130), M("GST 18%", "servicesGstPaise", 90),
      M("CGST", "cgstPaise", 90), M("SGST", "sgstPaise", 90), M("Total GST", "totalGstPaise"),
    ],
  },
  {
    id: "restaurant-invoices", label: "Invoices", endpoint: "restaurant-invoices", period: "month",
    note: "Platform tax invoices raised to each restaurant (commission + convenience + GST), for the month.",
    cols: [
      { key: "invoiceNo", label: "Invoice No", w: 150 }, { key: "restaurantName", label: "Restaurant", w: 150 },
      { key: "gstin", label: "GSTIN", w: 140 }, { key: "orders", label: "Orders", num: true, w: 64 },
      M("Commission", "commissionPaise"), M("Convenience", "convenienceFeePaise"),
      M("Taxable", "taxablePaise"), M("SGST 9%", "sgstPaise", 90), M("CGST 9%", "cgstPaise", 90),
      M("Round off", "roundOffPaise", 90), M("Total", "totalPaise"),
    ],
  },
  {
    id: "order-statement", label: "Orders", endpoint: "order-statement", period: "range",
    note: "Every realized order with its full tax bifurcation. The audit trail behind the summaries.",
    cols: [
      { key: "created_at", label: "Date", w: 130 }, { key: "restaurant", label: "Restaurant", w: 150 },
      { key: "order_type", label: "Type", w: 84 }, { key: "method", label: "Pay", w: 70 },
      M("Items", "subtotal_paise"), M("Pkg", "packaging_paise", 80), M("GST 5%", "gst_food_paise", 90),
      M("Delivery", "delivery_fee_paise", 90), M("Platform", "platform_fee_paise", 90),
      M("GST 18%", "gst_services_paise", 90), M("Discount", "discount_paise", 90), M("Total", "total_paise"),
    ],
  },
  {
    id: "nine-five-register", label: "9(5) Register", endpoint: "nine-five-register", period: "range",
    note: "The 5% restaurant-service GST the platform collects and deposits on behalf of restaurants.",
    cols: [
      { key: "month", label: "Month", w: 84 }, { key: "restaurantName", label: "Restaurant", w: 150 },
      { key: "gstin", label: "GSTIN", w: 140 }, { key: "orders", label: "Orders", num: true, w: 64 },
      M("Taxable supply", "supplyPaise", 120), M("GST 5% remitted", "foodGstPaise", 130),
    ],
  },
  {
    id: "tds", label: "TDS 194-O", endpoint: "tds", period: "range",
    note: "Income-tax TDS (0.1%) on restaurant gross sales through the platform.",
    cols: [
      { key: "month", label: "Month", w: 84 }, { key: "restaurantName", label: "Restaurant", w: 150 },
      { key: "gstin", label: "GSTIN", w: 140 }, { key: "orders", label: "Orders", num: true, w: 64 },
      M("Gross sales", "grossPaise", 120), M("TDS 0.1%", "tdsPaise"),
    ],
  },
  {
    id: "financial-summary", label: "Summary", endpoint: "financial-summary", period: "range",
    note: "Financial snapshot for the period: GMV, fee lines, GST split, cash vs online and refunds.",
    cols: [
      { key: "metric", label: "Metric", w: 200 },
      { key: "value", label: "Value", num: true, w: 140 },
    ],
  },
  {
    id: "settlements", label: "Settlements", endpoint: "settlements", period: "range",
    note: "Weekly payout per restaurant: gross minus commission, convenience and 18% GST on charges.",
    cols: [
      { key: "cycleStart", label: "Cycle", w: 100 }, { key: "restaurantName", label: "Restaurant", w: 150 },
      { key: "orders", label: "Orders", num: true, w: 64 }, M("Gross", "grossPaise"),
      M("Commission", "commissionPaise"), M("Convenience", "convenienceFeePaise"),
      M("GST on charges", "gstOnChargesPaise", 125), M("Net payout", "netPayoutPaise"),
    ],
  },
  {
    id: "refund-statement", label: "Refunds", endpoint: "refund-statement", period: "range",
    note: "Every refund with its order context. Refunds credit the customer's OG wallet instantly; \"Original pay\" is the gateway the order was paid through.",
    cols: [
      { key: "created_at", label: "Date", w: 130 }, { key: "customer", label: "Customer", w: 140 },
      { key: "restaurant", label: "Restaurant", w: 150 }, { key: "order_type", label: "Type", w: 84 },
      { key: "provider", label: "Original pay", w: 100 }, { key: "credited_to", label: "Credited to", w: 100 },
      M("Order total", "order_total_paise"), M("Refund", "amount_paise"),
      { key: "status", label: "Status", w: 90 }, { key: "reason", label: "Reason", w: 180 },
    ],
  },
  {
    id: "cash-reconciliation", label: "Cash Recon", endpoint: "cash-reconciliation", period: "range",
    note: "Cash collected by each driver on COD orders vs cash deposited. Variance = cash still with the driver.",
    cols: [
      { key: "driverName", label: "Driver", w: 140 }, { key: "phone", label: "Phone", w: 120 },
      { key: "cashOrders", label: "Orders", num: true, w: 64 }, M("Collected", "cashCollectedPaise"),
      M("Deposited", "depositedPaise"), M("Variance", "variancePaise"),
    ],
  },
];

// ─── Helpers ─────────────────────────────────────────────────────────────────

function todayIST() {
  return new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
}

function monthLabel(month: string) {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString("en-IN", { month: "long", year: "numeric", timeZone: "UTC" });
}

function shiftMonth(month: string, delta: number) {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return d.toISOString().slice(0, 7);
}

function monthEnd(month: string) {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
}

const rupees = (paise: unknown) =>
  `₹${(Number(paise ?? 0) / 100).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

function fmtCell(row: Record<string, unknown>, c: Col): string {
  const v = row[c.key];
  if (v == null || v === "") return c.money ? rupees(0) : "—";
  if (c.money) return rupees(v);
  if (c.key === "created_at") {
    return new Date(String(v)).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "short", timeStyle: "short" });
  }
  return String(v);
}

/** financial-summary returns one object — flatten it into metric/value rows. */
function summaryToRows(obj: Record<string, unknown>): Record<string, unknown>[] {
  return Object.entries(obj)
    .filter(([k]) => k !== "from" && k !== "to")
    .map(([metric, value]) => ({
      metric: metric.replace(/_/g, " ").replace(/Paise$/, " (₹)"),
      value: /Paise$/.test(metric) ? rupees(value) : String(value),
    }));
}

// ─── Screen ──────────────────────────────────────────────────────────────────

// `embedded` skips the safe-area top inset when rendered inside the
// Financials tab, which already pads for the notch.
export function AdminReportsScreen({ embedded = false }: { embedded?: boolean }) {
  const insets = useSafeAreaInsets();
  const { token } = useAuth();

  const [activeId, setActiveId] = useState(REPORTS[0].id);
  const [month, setMonth] = useState(todayIST().slice(0, 7));
  const [rows, setRows] = useState<Record<string, unknown>[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

  const def = useMemo(() => REPORTS.find(r => r.id === activeId)!, [activeId]);
  const currentMonth = todayIST().slice(0, 7);

  // All reports drive off a month stepper: month reports pass month=YYYY-MM,
  // range reports pass that month's first day → min(month end, today).
  const params = useMemo(() => {
    if (def.period === "month") return { month };
    const from = `${month}-01`;
    const today = todayIST();
    const to = month === currentMonth ? today : monthEnd(month);
    return { from, to };
  }, [def.period, month, currentMonth]);

  const load = useCallback(async () => {
    setError(null);
    try {
      if (def.id === "financial-summary") {
        const summary = await api.adminReport<Record<string, unknown>>(token, def.endpoint, params);
        setRows(summaryToRows(summary));
      } else {
        const res = await api.adminReport<{ rows: Record<string, unknown>[] }>(token, def.endpoint, params);
        setRows(res.rows ?? []);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load report");
      setRows([]);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [token, def, params]);

  useEffect(() => { setLoading(true); void load(); }, [load]);

  async function exportCsv() {
    setExporting(true);
    try {
      const csv = await api.adminReportCsv(token, def.endpoint, params);
      await Share.share({
        title: `${def.id}-${def.period === "month" ? month : `${params.from}_${params.to}`}.csv`,
        message: csv,
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : "CSV export failed");
    } finally {
      setExporting(false);
    }
  }

  // Column totals for money columns.
  const totals = useMemo(() => {
    const t: Record<string, number> = {};
    for (const c of def.cols) if (c.money) t[c.key] = rows.reduce((s, r) => s + Number(r[c.key] ?? 0), 0);
    return t;
  }, [def.cols, rows]);
  const hasMoneyTotals = def.cols.some(c => c.money);
  const tableWidth = def.cols.reduce((s, c) => s + (c.w ?? 110), 0);

  return (
    <View style={[styles.root, { paddingTop: embedded ? 8 : insets.top + 8 }]}>
      <Text style={styles.title}>GST & Finance Reports</Text>
      <Text style={styles.subtitle}>Filing-ready registers. Figures are planning aids — confirm with your CA.</Text>

      {/* Report picker */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.pickerRow} style={styles.pickerScroll}>
        {REPORTS.map(r => {
          const active = r.id === activeId;
          return (
            <Pressable key={r.id} onPress={() => setActiveId(r.id)} style={[styles.pill, active && styles.pillActive]}>
              <Text style={[styles.pillText, active && styles.pillTextActive]}>{r.label}</Text>
            </Pressable>
          );
        })}
      </ScrollView>

      {/* Month stepper + CSV export */}
      <View style={styles.controlsRow}>
        <View style={styles.stepper}>
          <Pressable onPress={() => setMonth(m => shiftMonth(m, -1))} style={styles.stepBtn} hitSlop={8}>
            <Text style={styles.stepBtnText}>‹</Text>
          </Pressable>
          <Text style={styles.stepLabel}>{monthLabel(month)}</Text>
          <Pressable
            onPress={() => setMonth(m => shiftMonth(m, 1))}
            style={[styles.stepBtn, month >= currentMonth && { opacity: 0.3 }]}
            disabled={month >= currentMonth}
            hitSlop={8}
          >
            <Text style={styles.stepBtnText}>›</Text>
          </Pressable>
        </View>
        <Button
          title={exporting ? "Preparing…" : "⬇ CSV"}
          size="sm"
          variant="secondary"
          disabled={exporting || rows.length === 0}
          onPress={exportCsv}
        />
      </View>

      {def.note ? <Text style={styles.note}>{def.note}</Text> : null}

      {loading ? (
        <View style={styles.center}><ActivityIndicator color={colors.warning} /></View>
      ) : error ? (
        <EmptyState emoji="⚠️" title="Couldn't load report" subtitle={error} ctaLabel="Retry" onCtaPress={() => { setLoading(true); void load(); }} />
      ) : rows.length === 0 ? (
        <EmptyState emoji="📊" title="No data for this period" subtitle="Try another month" />
      ) : (
        <ScrollView
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); void load(); }} tintColor={colors.warning} />}
          contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}
        >
          <ScrollView horizontal showsHorizontalScrollIndicator contentContainerStyle={{ paddingHorizontal: 16 }}>
            <View style={[styles.table, { width: tableWidth }]}>
              {/* Header */}
              <View style={[styles.tr, styles.thead]}>
                {def.cols.map(c => (
                  <Text key={c.key} style={[styles.th, { width: c.w ?? 110 }, (c.money || c.num) && styles.right]} numberOfLines={2}>
                    {c.label}
                  </Text>
                ))}
              </View>
              {/* Rows */}
              {rows.map((r, i) => (
                <View key={i} style={[styles.tr, i % 2 === 1 && styles.trAlt]}>
                  {def.cols.map(c => (
                    <Text
                      key={c.key}
                      style={[
                        styles.td, { width: c.w ?? 110 }, (c.money || c.num) && styles.right,
                        c.key === "variancePaise" && Number(r[c.key]) < 0 && { color: colors.error, fontWeight: "700" },
                      ]}
                      numberOfLines={1}
                    >
                      {fmtCell(r, c)}
                    </Text>
                  ))}
                </View>
              ))}
              {/* Totals */}
              {hasMoneyTotals && (
                <View style={[styles.tr, styles.totalsRow]}>
                  {def.cols.map((c, idx) => (
                    <Text key={c.key} style={[styles.td, styles.totalsText, { width: c.w ?? 110 }, (c.money || c.num) && styles.right]} numberOfLines={1}>
                      {idx === 0 ? `Total · ${rows.length}` : c.money ? rupees(totals[c.key]) : ""}
                    </Text>
                  ))}
                </View>
              )}
            </View>
          </ScrollView>
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  title: { color: colors.text, fontSize: 22, fontWeight: "800", paddingHorizontal: 16 },
  subtitle: { color: colors.sub, fontSize: 12.5, paddingHorizontal: 16, marginTop: 2, marginBottom: 12 },

  pickerScroll: { flexGrow: 0 },
  pickerRow: { paddingHorizontal: 16, gap: 8, paddingBottom: 12 },
  pill: {
    paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999,
    backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border,
  },
  pillActive: { backgroundColor: colors.error, borderColor: colors.error },
  pillText: { color: colors.sub, fontSize: 13, fontWeight: "600" },
  pillTextActive: { color: "#FFFFFF" },

  controlsRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 16, marginBottom: 8 },
  stepper: { flexDirection: "row", alignItems: "center", gap: 4, backgroundColor: colors.card, borderRadius: radius.md, borderWidth: 1, borderColor: colors.borderLight },
  stepBtn: { paddingHorizontal: 14, paddingVertical: 8 },
  stepBtnText: { color: colors.text, fontSize: 18, fontWeight: "700" },
  stepLabel: { color: colors.text, fontSize: 14, fontWeight: "700", minWidth: 120, textAlign: "center" },

  note: { color: colors.muted, fontSize: 11.5, paddingHorizontal: 16, marginBottom: 10, lineHeight: 16 },

  table: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, overflow: "hidden" },
  tr: { flexDirection: "row", borderBottomWidth: 1, borderBottomColor: colors.border },
  trAlt: { backgroundColor: colors.cardAlt },
  thead: { backgroundColor: colors.surface },
  th: { color: colors.sub, fontSize: 11.5, fontWeight: "800", paddingHorizontal: 8, paddingVertical: 8 },
  td: { color: colors.text, fontSize: 12.5, paddingHorizontal: 8, paddingVertical: 8 },
  right: { textAlign: "right" },
  totalsRow: { backgroundColor: colors.surface, borderTopWidth: 2, borderTopColor: colors.borderLight, borderBottomWidth: 0 },
  totalsText: { fontWeight: "800" },
});
