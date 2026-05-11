import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { api } from "../../api";
import { useAuth } from "../../context/AuthContext";
import { formatCurrency, TEAL, titleCase, useOperation } from "../../utils";

type Restaurant = { id: string; name: string; approval_status: string; onboarding_status: string };
type Earnings = { orders: string; gross_paise: string; estimated_payout_paise: string };

export function RestaurantProfileScreen() {
  const { token, logout } = useAuth();
  const { loading, run } = useOperation();

  const [restaurant, setRestaurant] = useState<Restaurant | null | undefined>(undefined);
  const [earnings, setEarnings] = useState<Earnings | null>(null);

  const [restaurantName, setRestaurantName] = useState("");
  const [restaurantAddress, setRestaurantAddress] = useState("");
  const [contactPhone, setContactPhone] = useState("");
  const [cuisineType, setCuisineType] = useState("");
  const [fssaiLicense, setFssaiLicense] = useState("");
  const [gstNumber, setGstNumber] = useState("");
  const [bankAccountLast4, setBankAccountLast4] = useState("");

  const load = useCallback(async () => {
    const restaurants = await run("Loading restaurant", () => api.myRestaurants(token));
    if (!restaurants || restaurants.length === 0) {
      setRestaurant(null);
      return;
    }
    const r = restaurants[0];
    setRestaurant(r);
    const earningsResult = await run("Loading earnings", () => api.restaurantEarnings(token, r.id));
    if (earningsResult) setEarnings(earningsResult);
  }, [token, run]);

  useEffect(() => { void load(); }, [load]);

  async function handleOnboard() {
    if (!restaurantName.trim()) { Alert.alert("Required", "Restaurant name is required."); return; }
    if (!restaurantAddress.trim()) { Alert.alert("Required", "Address is required."); return; }
    const digits = contactPhone.replace(/\D/g, "");
    if (digits.length < 10) { Alert.alert("Invalid phone", "Enter a valid 10-digit phone number."); return; }

    await run("Submitting onboarding", async () => {
      await api.onboardRestaurant(token, {
        name: restaurantName.trim(),
        address: restaurantAddress.trim(),
        contactName: restaurantName.trim(),
        contactPhone: contactPhone.trim(),
        cuisineType: cuisineType.trim() || "Multi-cuisine",
        fssaiLicense: fssaiLicense.trim() || undefined,
        gstNumber: gstNumber.trim() || undefined,
        bankAccountLast4: bankAccountLast4.trim() || undefined,
      });
      await load();
    });
  }

  const approvalColor = (s: string) =>
    s === "approved" ? "#22c55e" : s === "rejected" ? "#ef4444" : "#f59e0b";

  if (restaurant === undefined || loading) {
    return <View style={styles.centered}><ActivityIndicator color="#E23744" size="large" /></View>;
  }

  if (restaurant === null) {
    return (
      <ScrollView style={styles.container} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Text style={styles.heading}>Register Restaurant</Text>

        <Field label="Restaurant Name *" value={restaurantName} onChangeText={setRestaurantName} placeholder="e.g. Spice Garden" />
        <Field label="Address *" value={restaurantAddress} onChangeText={setRestaurantAddress} placeholder="Full street address" />
        <Field label="Contact Phone *" value={contactPhone} onChangeText={setContactPhone} placeholder="+91 XXXXXXXXXX" keyboardType="phone-pad" />
        <Field label="Cuisine Type" value={cuisineType} onChangeText={setCuisineType} placeholder="e.g. North Indian" />
        <Field label="FSSAI License (optional)" value={fssaiLicense} onChangeText={setFssaiLicense} placeholder="License number" />
        <Field label="GST Number (optional)" value={gstNumber} onChangeText={setGstNumber} placeholder="GST number" />
        <Field label="Bank Account Last 4 (optional)" value={bankAccountLast4} onChangeText={setBankAccountLast4} placeholder="XXXX" keyboardType="number-pad" maxLength={4} />

        <Pressable style={styles.submitBtn} onPress={handleOnboard}>
          <Text style={styles.submitBtnText}>Submit for Approval</Text>
        </Pressable>

        <Pressable style={styles.logoutBtn} onPress={logout}>
          <Text style={styles.logoutBtnText}>Log Out</Text>
        </Pressable>
      </ScrollView>
    );
  }

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <View style={styles.profileCard}>
        <Text style={styles.restaurantName}>{restaurant.name}</Text>
        <View style={styles.badgeRow}>
          <View style={[styles.badge, { backgroundColor: approvalColor(restaurant.approval_status) }]}>
            <Text style={styles.badgeText}>{titleCase(restaurant.approval_status)}</Text>
          </View>
          <View style={[styles.badge, { backgroundColor: "#334155" }]}>
            <Text style={styles.badgeText}>{titleCase(restaurant.onboarding_status)}</Text>
          </View>
        </View>
      </View>

      {earnings && (
        <>
          <Text style={styles.sectionLabel}>Earnings</Text>
          <View style={styles.earningsCard}>
            <EarningsRow label="Total Orders" value={earnings.orders} />
            <EarningsRow label="Gross Revenue" value={formatCurrency(Number(earnings.gross_paise))} />
            <EarningsRow label="Estimated Payout" value={formatCurrency(Number(earnings.estimated_payout_paise))} highlight />
          </View>
        </>
      )}

      <Pressable style={styles.logoutBtn} onPress={logout}>
        <Text style={styles.logoutBtnText}>Log Out</Text>
      </Pressable>
    </ScrollView>
  );
}

function Field({ label, ...props }: { label: string } & React.ComponentProps<typeof TextInput>) {
  return (
    <>
      <Text style={styles.label}>{label}</Text>
      <TextInput style={styles.input} placeholderTextColor="#555" {...props} />
    </>
  );
}

function EarningsRow({ label, value, highlight }: { label: string; value: string; highlight?: boolean }) {
  return (
    <View style={styles.earningsRow}>
      <Text style={styles.earningsLabel}>{label}</Text>
      <Text style={[styles.earningsValue, highlight && { color: "#22c55e" }]}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#0f0f0f" },
  content: { padding: 16, paddingBottom: 40 },
  centered: { flex: 1, backgroundColor: "#0f0f0f", justifyContent: "center", alignItems: "center" },
  heading: { color: "#fff", fontSize: 22, fontWeight: "800", marginBottom: 20 },
  label: { color: "#aaa", fontSize: 13, marginBottom: 6 },
  input: {
    backgroundColor: "#1a1a1a",
    color: "#fff",
    borderRadius: 8,
    paddingHorizontal: 14,
    paddingVertical: 11,
    fontSize: 15,
    borderWidth: 1,
    borderColor: "#2a2a2a",
    marginBottom: 14,
  },
  submitBtn: { backgroundColor: "#E23744", borderRadius: 8, paddingVertical: 14, alignItems: "center", marginTop: 4, marginBottom: 12 },
  submitBtnText: { color: "#fff", fontWeight: "700", fontSize: 15 },
  profileCard: {
    backgroundColor: "#1a1a1a",
    borderRadius: 12,
    padding: 20,
    marginBottom: 20,
    borderWidth: 1,
    borderColor: "#2a2a2a",
  },
  restaurantName: { color: "#fff", fontSize: 22, fontWeight: "800", marginBottom: 12 },
  badgeRow: { flexDirection: "row", gap: 8 },
  badge: { borderRadius: 6, paddingHorizontal: 8, paddingVertical: 3 },
  badgeText: { color: "#fff", fontSize: 11, fontWeight: "600" },
  sectionLabel: { color: "#888", fontSize: 12, fontWeight: "600", textTransform: "uppercase", letterSpacing: 1, marginBottom: 8 },
  earningsCard: {
    backgroundColor: "#1a1a1a",
    borderRadius: 12,
    padding: 4,
    marginBottom: 20,
    borderWidth: 1,
    borderColor: "#2a2a2a",
  },
  earningsRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingVertical: 13,
    borderBottomWidth: 1,
    borderBottomColor: "#2a2a2a",
  },
  earningsLabel: { color: "#ccc", fontSize: 14 },
  earningsValue: { color: "#fff", fontSize: 14, fontWeight: "700" },
  logoutBtn: {
    backgroundColor: "#1a1a1a",
    borderRadius: 8,
    paddingVertical: 14,
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#E23744",
  },
  logoutBtnText: { color: "#E23744", fontWeight: "700", fontSize: 15 },
});
