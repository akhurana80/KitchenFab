import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { api } from "../../api";
import { useAuth } from "../../context/AuthContext";
import { colors, radius, alpha } from "../../theme";
import { Button, EmptyState, SectionLabel } from "../../components/ui";
import type { AdminChargesResponse, ChargeType } from "../../types";

// ─── Charge-type metadata (mirrors web ChargesScreen) ────────────────────────

const CHARGE_META: Record<ChargeType, { label: string; short: string; unit: "percent" | "paise"; thresholdLabel?: string }> = {
  gst_food:     { label: "GST — Food (items + packaging)", short: "GST Food",     unit: "percent" },
  gst_services: { label: "GST — Platform services",        short: "GST Services", unit: "percent" },
  packaging:    { label: "Packaging charge",               short: "Packaging",    unit: "paise" },
  delivery_fee: { label: "Delivery fee",                   short: "Delivery",     unit: "paise", thresholdLabel: "Free at/above (₹)" },
  platform_fee: { label: "Platform fee",                   short: "Platform",     unit: "paise", thresholdLabel: "Applies at/above (₹)" },
};
const CHARGE_TYPES = Object.keys(CHARGE_META) as ChargeType[];

const todayIST = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
const rupees = (paise: number | null | undefined) =>
  paise == null ? "—" : `₹${(paise / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function fmtValue(type: ChargeType, value: number): string {
  return CHARGE_META[type].unit === "percent" ? `${value}%` : rupees(value);
}

// ─── Screen ──────────────────────────────────────────────────────────────────

// `embedded` skips the safe-area top inset when rendered inside the
// Financials tab, which already pads for the notch.
export function AdminChargesScreen({ embedded = false }: { embedded?: boolean }) {
  const insets = useSafeAreaInsets();
  const { token } = useAuth();

  const [restaurants, setRestaurants] = useState<Array<{ id: string; name: string }>>([]);
  const [restaurantId, setRestaurantId] = useState("");
  const [pickerOpen, setPickerOpen] = useState(false);
  const [data, setData] = useState<AdminChargesResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Add-config form
  const [formOpen, setFormOpen] = useState(false);
  const [chargeType, setChargeType] = useState<ChargeType>("packaging");
  const [valueStr, setValueStr] = useState("");
  const [thresholdStr, setThresholdStr] = useState("");
  const [effectiveFrom, setEffectiveFrom] = useState(todayIST());
  const [effectiveTo, setEffectiveTo] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    api.adminRestaurants(token)
      .then(r => {
        const items = (r.items ?? []).map(x => ({ id: x.id, name: x.name }));
        setRestaurants(items);
        setRestaurantId(prev => prev || items[0]?.id || "");
      })
      .catch(e => setError(e instanceof Error ? e.message : "Failed to load restaurants"));
  }, [token]);

  const load = useCallback(async () => {
    if (!restaurantId) return;
    setError(null);
    try {
      setData(await api.adminCharges(token, restaurantId));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load charges");
      setData(null);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [token, restaurantId]);

  useEffect(() => { if (restaurantId) { setLoading(true); void load(); } }, [load, restaurantId]);

  const meta = CHARGE_META[chargeType];
  const selectedName = restaurants.find(r => r.id === restaurantId)?.name ?? "Select restaurant";

  async function handleAdd() {
    const raw = Number(valueStr);
    if (!Number.isFinite(raw) || raw < 0) { Alert.alert("Invalid value", "Enter a valid amount/rate."); return; }
    if (meta.unit === "percent" && raw > 100) { Alert.alert("Invalid rate", "GST rate must be 0-100%."); return; }
    if (!DATE_RE.test(effectiveFrom)) { Alert.alert("Invalid date", "Effective from must be YYYY-MM-DD."); return; }
    if (effectiveTo && !DATE_RE.test(effectiveTo)) { Alert.alert("Invalid date", "Effective to must be YYYY-MM-DD."); return; }
    if (effectiveTo && effectiveTo < effectiveFrom) { Alert.alert("Invalid range", "Effective-to must be on or after effective-from."); return; }
    const threshold = meta.thresholdLabel && thresholdStr.trim() !== "" ? Math.round(Number(thresholdStr) * 100) : null;
    if (threshold != null && (!Number.isFinite(threshold) || threshold < 0)) { Alert.alert("Invalid threshold", "Enter a valid rupee amount."); return; }

    setSaving(true);
    try {
      await api.adminAddChargeConfig(token, {
        restaurantId,
        chargeType,
        value: meta.unit === "percent" ? raw : Math.round(raw * 100),
        thresholdPaise: threshold,
        effectiveFrom,
        effectiveTo: effectiveTo || null,
      });
      setFormOpen(false);
      setValueStr(""); setThresholdStr(""); setEffectiveTo(""); setEffectiveFrom(todayIST());
      await load();
    } catch (e) {
      Alert.alert("Error", e instanceof Error ? e.message : "Failed to add config");
    } finally {
      setSaving(false);
    }
  }

  function handleDelete(id: string) {
    Alert.alert("Delete config?", "Pricing falls back to the next matching window or platform defaults.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete", style: "destructive", onPress: async () => {
          try { await api.adminDeleteChargeConfig(token, id); await load(); }
          catch (e) { Alert.alert("Error", e instanceof Error ? e.message : "Failed to delete"); }
        },
      },
    ]);
  }

  const effectiveRows = useMemo(() => {
    if (!data) return [];
    const e = data.effective;
    return [
      { label: CHARGE_META.gst_food.label, value: `${e.gstFoodPercent}%` },
      { label: CHARGE_META.gst_services.label, value: `${e.gstServicesPercent}%` },
      { label: CHARGE_META.packaging.label, value: rupees(e.packagingPaise) },
      { label: CHARGE_META.delivery_fee.label, value: `${rupees(e.deliveryFeePaise)}${e.deliveryFreeAbovePaise != null ? ` · free ≥ ${rupees(e.deliveryFreeAbovePaise)}` : ""}` },
      { label: CHARGE_META.platform_fee.label, value: `${rupees(e.platformFeePaise)}${e.platformMinPaise != null ? ` · ≥ ${rupees(e.platformMinPaise)}` : ""}` },
    ];
  }, [data]);

  const today = todayIST();
  const statusOf = (from: string, to: string | null) =>
    from <= today && (to == null || to >= today) ? "ACTIVE" : from > today ? "FUTURE" : "EXPIRED";
  const statusColor = (s: string) => (s === "ACTIVE" ? colors.success : s === "FUTURE" ? colors.info : colors.muted);

  return (
    <View style={[styles.root, { paddingTop: embedded ? 8 : insets.top + 8 }]}>
      <Text style={styles.title}>Charges Maintenance</Text>
      <Text style={styles.subtitle}>Per-restaurant GST, packaging, delivery & platform fees with effective dates.</Text>

      {/* Restaurant picker + add */}
      <View style={styles.controlsRow}>
        <Pressable style={styles.pickerBtn} onPress={() => setPickerOpen(true)}>
          <Text style={styles.pickerBtnText} numberOfLines={1}>🏪  {selectedName}  ▾</Text>
        </Pressable>
        <Button title={formOpen ? "Close" : "+ Add"} size="sm" variant={formOpen ? "secondary" : "primary"} onPress={() => setFormOpen(v => !v)} />
      </View>

      {loading ? (
        <View style={styles.center}><ActivityIndicator color={colors.warning} /></View>
      ) : error ? (
        <EmptyState emoji="⚠️" title="Couldn't load charges" subtitle={error} ctaLabel="Retry" onCtaPress={() => { setLoading(true); void load(); }} />
      ) : (
        <ScrollView
          contentContainerStyle={{ paddingBottom: insets.bottom + 32, paddingHorizontal: 16 }}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); void load(); }} tintColor={colors.warning} />}
          keyboardShouldPersistTaps="handled"
        >
          {/* Add form */}
          {formOpen && (
            <View style={styles.formCard}>
              <Text style={styles.formLabel}>Charge type</Text>
              <View style={styles.chipRow}>
                {CHARGE_TYPES.map(t => {
                  const active = t === chargeType;
                  return (
                    <Pressable key={t} onPress={() => setChargeType(t)} style={[styles.chip, active && styles.chipActive]}>
                      <Text style={[styles.chipText, active && styles.chipTextActive]}>{CHARGE_META[t].short}</Text>
                    </Pressable>
                  );
                })}
              </View>

              <Text style={styles.formLabel}>{meta.unit === "percent" ? "Rate (%)" : "Amount (₹)"}</Text>
              <TextInput style={styles.input} value={valueStr} onChangeText={setValueStr} keyboardType="decimal-pad" placeholder={meta.unit === "percent" ? "e.g. 5" : "e.g. 15"} placeholderTextColor={colors.muted} />

              {meta.thresholdLabel && (
                <>
                  <Text style={styles.formLabel}>{meta.thresholdLabel}</Text>
                  <TextInput style={styles.input} value={thresholdStr} onChangeText={setThresholdStr} keyboardType="number-pad" placeholder="blank = always" placeholderTextColor={colors.muted} />
                </>
              )}

              <View style={styles.dateRow}>
                <View style={styles.dateCol}>
                  <Text style={styles.formLabel}>Effective from</Text>
                  <TextInput style={styles.input} value={effectiveFrom} onChangeText={setEffectiveFrom} placeholder="YYYY-MM-DD" placeholderTextColor={colors.muted} autoCapitalize="none" />
                </View>
                <View style={styles.dateCol}>
                  <Text style={styles.formLabel}>Effective to (optional)</Text>
                  <TextInput style={styles.input} value={effectiveTo} onChangeText={setEffectiveTo} placeholder="YYYY-MM-DD" placeholderTextColor={colors.muted} autoCapitalize="none" />
                </View>
              </View>

              <Button title={saving ? "Saving…" : "Save config"} loading={saving} onPress={handleAdd} style={{ marginTop: 10 }} />
            </View>
          )}

          {/* Effective today */}
          <SectionLabel line>Effective today</SectionLabel>
          <View style={styles.card}>
            {effectiveRows.map((r, i) => (
              <View key={r.label} style={[styles.row, i < effectiveRows.length - 1 && styles.rowBorder]}>
                <Text style={styles.rowLabel}>{r.label}</Text>
                <Text style={styles.rowValue}>{r.value}</Text>
              </View>
            ))}
          </View>

          {/* Config history */}
          <SectionLabel line>Config history</SectionLabel>
          {!data || data.configs.length === 0 ? (
            <EmptyState emoji="⚙️" title="No configs yet" subtitle="Platform defaults apply" />
          ) : (
            data.configs.map(c => {
              const s = statusOf(c.effective_from, c.effective_to);
              return (
                <View key={c.id} style={styles.configCard}>
                  <View style={{ flex: 1 }}>
                    <View style={styles.configTop}>
                      <Text style={styles.configType}>{CHARGE_META[c.charge_type].short}</Text>
                      <View style={[styles.statusChip, { backgroundColor: alpha(statusColor(s), "1A") }]}>
                        <Text style={[styles.statusChipText, { color: statusColor(s) }]}>{s}</Text>
                      </View>
                    </View>
                    <Text style={styles.configValue}>
                      {fmtValue(c.charge_type, Number(c.value_numeric))}
                      {c.threshold_paise != null ? `  · threshold ${rupees(c.threshold_paise)}` : ""}
                    </Text>
                    <Text style={styles.configDates}>{c.effective_from} → {c.effective_to ?? "open"}</Text>
                  </View>
                  <Pressable onPress={() => handleDelete(c.id)} hitSlop={10} accessibilityRole="button" accessibilityLabel="Delete config">
                    <Text style={styles.deleteText}>🗑</Text>
                  </Pressable>
                </View>
              );
            })
          )}
        </ScrollView>
      )}

      {/* Restaurant picker modal */}
      <Modal visible={pickerOpen} transparent animationType="fade" onRequestClose={() => setPickerOpen(false)}>
        <Pressable style={styles.modalBackdrop} onPress={() => setPickerOpen(false)}>
          <View style={styles.modalSheet}>
            <Text style={styles.modalTitle}>Select restaurant</Text>
            <ScrollView style={{ maxHeight: 400 }}>
              {restaurants.map(r => (
                <Pressable key={r.id} style={styles.modalRow} onPress={() => { setRestaurantId(r.id); setPickerOpen(false); }}>
                  <Text style={[styles.modalRowText, r.id === restaurantId && { color: colors.warning }]}>{r.name}</Text>
                </Pressable>
              ))}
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
  title: { color: colors.text, fontSize: 22, fontWeight: "800", paddingHorizontal: 16 },
  subtitle: { color: colors.sub, fontSize: 12.5, paddingHorizontal: 16, marginTop: 2, marginBottom: 12 },

  controlsRow: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, marginBottom: 12 },
  pickerBtn: { flex: 1, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.borderLight, borderRadius: radius.md, paddingHorizontal: 14, paddingVertical: 10 },
  pickerBtnText: { color: colors.text, fontSize: 13.5, fontWeight: "600" },

  formCard: { backgroundColor: colors.card, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.borderLight, padding: 14, marginBottom: 16 },
  formLabel: { color: colors.sub, fontSize: 11.5, fontWeight: "700", textTransform: "uppercase", letterSpacing: 0.5, marginTop: 10, marginBottom: 6 },
  chipRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  chipActive: { backgroundColor: colors.warning, borderColor: colors.warning },
  chipText: { color: colors.sub, fontSize: 12.5, fontWeight: "600" },
  chipTextActive: { color: "#000000" },
  input: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, paddingHorizontal: 12, paddingVertical: 10, color: colors.text, fontSize: 14.5 },
  dateRow: { flexDirection: "row", gap: 10 },
  dateCol: { flex: 1 },

  card: { backgroundColor: colors.card, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 14, marginBottom: 16 },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingVertical: 12, gap: 12 },
  rowBorder: { borderBottomWidth: 1, borderBottomColor: colors.border },
  rowLabel: { color: colors.sub, fontSize: 13, flexShrink: 1 },
  rowValue: { color: colors.text, fontSize: 13.5, fontWeight: "700", textAlign: "right" },

  configCard: {
    backgroundColor: colors.card, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border,
    padding: 12, marginBottom: 8, flexDirection: "row", alignItems: "center", gap: 10,
  },
  configTop: { flexDirection: "row", alignItems: "center", gap: 8 },
  configType: { color: colors.text, fontSize: 14, fontWeight: "800" },
  statusChip: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999 },
  statusChipText: { fontSize: 10, fontWeight: "800", letterSpacing: 0.5 },
  configValue: { color: colors.text, fontSize: 13.5, marginTop: 4 },
  configDates: { color: colors.sub, fontSize: 12, marginTop: 2 },
  deleteText: { fontSize: 18 },

  modalBackdrop: { flex: 1, backgroundColor: alpha("#000000", "AA"), justifyContent: "center", padding: 24 },
  modalSheet: { backgroundColor: colors.card, borderRadius: radius.lg, padding: 18, borderWidth: 1, borderColor: colors.borderLight },
  modalTitle: { color: colors.text, fontSize: 16, fontWeight: "800", marginBottom: 12 },
  modalRow: { paddingVertical: 12, borderBottomWidth: 1, borderColor: colors.border },
  modalRowText: { color: colors.text, fontSize: 14.5, fontWeight: "600" },
});
