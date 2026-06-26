import React, { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, FlatList, RefreshControl, StyleSheet, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { api } from "../../api";
import { useAuth } from "../../context/AuthContext";
import { Toast } from "../../components/Toast";
import { colors, radius } from "../../theme";
import { Badge, Button, Card, EmptyState, SectionLabel } from "../../components/ui";

type Driver = { id: string; name: string | null; phone: string | null; kyc_status: string; owner_approved: boolean; active: boolean };

const notify = (text1: string, type: "success" | "error" | "info") => Toast.show({ text1, type });

function kycMeta(status: string): { label: string; color: string } {
  switch (status) {
    case "approved": return { label: "KYC verified", color: colors.success };
    case "pending": return { label: "KYC pending", color: colors.warning };
    case "rejected": return { label: "KYC rejected", color: colors.danger };
    default: return { label: "KYC not started", color: colors.muted };
  }
}

export function RestaurantDriversScreen() {
  const insets = useSafeAreaInsets();
  const { token } = useAuth();
  const [drivers, setDrivers] = useState<Driver[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [phone, setPhone] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);

  const load = useCallback(async () => {
    if (!token) return;
    try {
      setDrivers((await api.myDrivers(token)) ?? []);
    } catch (e) {
      notify(e instanceof Error ? e.message : "Failed to load drivers", "error");
    }
  }, [token]);

  useEffect(() => { load().finally(() => setLoading(false)); }, [load]);
  const onRefresh = useCallback(() => { setRefreshing(true); load().finally(() => setRefreshing(false)); }, [load]);

  async function add() {
    if (phone.trim().length < 8 || !name.trim()) { notify("Enter a name and valid phone", "error"); return; }
    setAdding(true);
    try {
      const r = await api.addDriver(token!, phone.trim(), name.trim());
      notify(r.alreadyAdded ? "Driver already in your fleet" : "Driver added — they can now complete KYC", "success");
      setPhone(""); setName("");
      await load();
    } catch (e) {
      notify(e instanceof Error ? e.message : "Could not add driver", "error");
    } finally { setAdding(false); }
  }

  async function vouch(d: Driver, approved: boolean) {
    setBusy(d.id);
    try {
      await api.approveDriver(token!, d.id, approved);
      notify(approved ? "Driver vouched" : "Vouch revoked", "success");
      await load();
    } catch (e) {
      notify(e instanceof Error ? e.message : "Action failed", "error");
    } finally { setBusy(null); }
  }

  async function remove(d: Driver) {
    setBusy(d.id);
    try {
      await api.removeDriver(token!, d.id);
      notify("Driver removed from fleet", "success");
      await load();
    } catch (e) {
      notify(e instanceof Error ? e.message : "Could not remove", "error");
    } finally { setBusy(null); }
  }

  if (loading) {
    return <View style={[s.center, { paddingTop: insets.top }]}><ActivityIndicator color={colors.danger} /></View>;
  }

  return (
    <View style={[s.root, { paddingTop: insets.top + 8 }]}>
      <Text style={s.title}>My Drivers</Text>
      <Text style={s.subtitle}>{drivers.filter(d => d.active).length} active · {drivers.length} total</Text>

      <FlatList
        data={drivers}
        keyExtractor={d => d.id}
        contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 24 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.danger} />}
        ListHeaderComponent={
          <Card style={s.addCard}>
            <SectionLabel>Add a driver</SectionLabel>
            <TextInput style={s.input} value={name} onChangeText={setName} placeholder="Driver name" placeholderTextColor={colors.muted} />
            <TextInput style={s.input} value={phone} onChangeText={setPhone} placeholder="Phone (10-digit)" placeholderTextColor={colors.muted} keyboardType="phone-pad" />
            <Button title="Add driver" size="sm" loading={adding} onPress={add} />
            <Text style={s.hint}>They log into the driver app with this number, complete Aadhaar KYC, then need your vouch + platform approval to go live.</Text>
          </Card>
        }
        ListEmptyComponent={<EmptyState emoji="🛵" title="No drivers yet" subtitle="Add your first rider above." />}
        renderItem={({ item }) => {
          const k = kycMeta(item.kyc_status);
          return (
            <Card style={s.card}>
              <View style={s.rowBetween}>
                <Text style={s.name}>{item.name ?? "Driver"}</Text>
                {item.active
                  ? <Badge label="Active" color={colors.success} size="sm" />
                  : <Badge label="Not live" color={colors.muted} size="sm" />}
              </View>
              <Text style={s.phone}>{item.phone ?? "—"}</Text>
              <View style={s.badges}>
                <Badge label={k.label} color={k.color} size="sm" />
                <Badge label={item.owner_approved ? "You vouched ✓" : "Awaiting your vouch"} color={item.owner_approved ? colors.success : colors.warning} size="sm" />
              </View>
              <View style={s.actions}>
                <Button title={item.owner_approved ? "Revoke vouch" : "Vouch driver"} size="sm"
                  variant={item.owner_approved ? "ghost" : "primary"} loading={busy === item.id}
                  onPress={() => vouch(item, !item.owner_approved)} containerStyle={s.flex1} />
                <Button title="Remove" size="sm" variant="ghost" loading={busy === item.id}
                  onPress={() => remove(item)} containerStyle={s.flex1} />
              </View>
            </Card>
          );
        }}
      />
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  center: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: colors.bg },
  title: { fontSize: 26, fontWeight: "800", color: colors.text, paddingHorizontal: 16 },
  subtitle: { fontSize: 13, color: colors.sub, paddingHorizontal: 16, marginTop: 2, marginBottom: 4 },
  addCard: { gap: 8, marginBottom: 12 },
  input: { backgroundColor: colors.bg, borderWidth: 1, borderColor: colors.borderLight, borderRadius: radius.md, paddingHorizontal: 12, paddingVertical: 10, color: colors.text, fontSize: 14 },
  hint: { fontSize: 11.5, color: colors.muted, lineHeight: 16 },
  card: { marginTop: 10, gap: 6 },
  rowBetween: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  name: { flex: 1, fontSize: 15, fontWeight: "700", color: colors.text },
  phone: { fontSize: 13, color: colors.sub },
  badges: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 2 },
  actions: { flexDirection: "row", gap: 8, marginTop: 6 },
  flex1: { flex: 1 },
});
