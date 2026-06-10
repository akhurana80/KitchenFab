import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from "react-native";
import { api } from "../../api";
import { useAuth } from "../../context/AuthContext";
import { titleCase } from "../../utils";
import { AdminRestaurantMenuScreen } from "./RestaurantMenuScreen";

type Restaurant = {
  id: string;
  name: string;
  address: string;
  approval_status: string;
  is_active: boolean;
  supports_delivery?: boolean;
  supports_pickup?: boolean;
  supports_dine_in?: boolean;
  supports_quick_dine_in?: boolean;
};

type OrderTypeKey = "supports_delivery" | "supports_pickup" | "supports_dine_in" | "supports_quick_dine_in";
const ORDER_TYPE_PARAM: Record<OrderTypeKey, "supportsDelivery" | "supportsPickup" | "supportsDineIn" | "supportsQuickDineIn"> = {
  supports_delivery: "supportsDelivery",
  supports_pickup: "supportsPickup",
  supports_dine_in: "supportsDineIn",
  supports_quick_dine_in: "supportsQuickDineIn",
};

const ORDER_TYPE_ICONS: Record<OrderTypeKey, string> = {
  supports_delivery: "🛵",
  supports_pickup: "🥡",
  supports_dine_in: "🍽️",
  supports_quick_dine_in: "⚡",
};

const ORDER_TYPE_LABELS: Record<OrderTypeKey, string> = {
  supports_delivery: "Delivery",
  supports_pickup: "Pickup",
  supports_dine_in: "Dine-In",
  supports_quick_dine_in: "Instant Table",
};

interface Props {
  restaurantId: string;
  onClose: () => void;
}

export function AdminRestaurantDetailScreen({ restaurantId, onClose }: Props) {
  const { token } = useAuth();
  const [loading, setLoading] = useState(true);
  const [restaurant, setRestaurant] = useState<Restaurant | null>(null);
  const [orderTypes, setOrderTypes] = useState<Record<OrderTypeKey, boolean>>({
    supports_delivery: true,
    supports_pickup: true,
    supports_dine_in: true,
    supports_quick_dine_in: true,
  });
  const [savingOrderType, setSavingOrderType] = useState(false);
  const [showingMenu, setShowingMenu] = useState(false);

  useEffect(() => {
    loadRestaurant();
  }, [restaurantId]);

  async function loadRestaurant() {
    setLoading(true);
    try {
      // Get all restaurants and find the one with matching ID
      const result = await api.adminRestaurants(token, { page: 1, limit: 100 });
      const restaurant = result?.items.find((r: any) => r.id === restaurantId);
      if (restaurant) {
        setRestaurant(restaurant);
        setOrderTypes({
          supports_delivery: restaurant.supports_delivery ?? true,
          supports_pickup: restaurant.supports_pickup ?? true,
          supports_dine_in: restaurant.supports_dine_in ?? true,
          supports_quick_dine_in: restaurant.supports_quick_dine_in ?? true,
        });
      }
    } catch (error) {
      console.error("Error loading restaurant:", error);
    } finally {
      setLoading(false);
    }
  }

  async function handleToggleOrderType(key: OrderTypeKey, value: boolean) {
    const proposed = { ...orderTypes, [key]: value };
    if (!Object.values(proposed).some(Boolean)) {
      Alert.alert("At least one required", "Restaurant must offer at least one order type.");
      return;
    }
    const prev = orderTypes;
    setOrderTypes(proposed);
    setSavingOrderType(true);
    try {
      await api.updateRestaurantOrderTypes(token, { [ORDER_TYPE_PARAM[key]]: value });
      Alert.alert("Success", `${ORDER_TYPE_LABELS[key]} ${value ? "enabled" : "disabled"}`);
    } catch (error) {
      setOrderTypes(prev);
      Alert.alert("Error", "Could not update order types. Please try again.");
    } finally {
      setSavingOrderType(false);
    }
  }

  if (loading) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator color="#FF3B30" size="large" />
      </View>
    );
  }

  if (!restaurant) {
    return (
      <View style={styles.centered}>
        <Text style={styles.errorText}>Restaurant not found</Text>
        <Pressable style={styles.closeBtn} onPress={onClose}>
          <Text style={styles.closeBtnText}>Close</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <View style={styles.header}>
        <Text style={styles.restaurantName}>{restaurant.name}</Text>
        <Pressable style={styles.closeIcon} onPress={onClose}>
          <Text style={styles.closeIconText}>✕</Text>
        </Pressable>
      </View>

      <View style={styles.infoCard}>
        <Text style={styles.label}>Address</Text>
        <Text style={styles.value}>{restaurant.address}</Text>

        <Text style={[styles.label, { marginTop: 12 }]}>Approval Status</Text>
        <View style={[styles.badge, { backgroundColor: restaurant.approval_status === "approved" ? "#34C75925" : "#FF9F0A25" }]}>
          <Text style={[styles.badgeText, { color: restaurant.approval_status === "approved" ? "#34C759" : "#FF9F0A" }]}>
            {titleCase(restaurant.approval_status)}
          </Text>
        </View>

        <Text style={[styles.label, { marginTop: 12 }]}>Active</Text>
        <Text style={{ color: restaurant.is_active ? "#34C759" : "#FF3B30", fontSize: 16, fontWeight: "600" }}>
          {restaurant.is_active ? "🟢 Active" : "🔴 Inactive"}
        </Text>
      </View>

      <Pressable style={styles.menuBtn} onPress={() => setShowingMenu(true)}>
        <Text style={styles.menuBtnText}>📋 Manage Menu Items</Text>
      </Pressable>

      <Text style={styles.sectionLabel}>Order Types</Text>
      <View style={styles.orderTypesCard}>
        <Text style={styles.orderTypesHint}>
          Choose which order types this restaurant offers. Customers only see and can place enabled types.
        </Text>
        {(Object.keys(orderTypes) as OrderTypeKey[]).map((key, index) => (
          <View key={key} style={[styles.orderTypeRow, index < 3 && styles.orderTypeRowBorder]}>
            <Text style={styles.orderTypeIcon}>{ORDER_TYPE_ICONS[key]}</Text>
            <Text style={styles.orderTypeLabel}>{ORDER_TYPE_LABELS[key]}</Text>
            <Switch
              value={orderTypes[key]}
              disabled={savingOrderType}
              onValueChange={v => handleToggleOrderType(key, v)}
              trackColor={{ false: "#3a3a3a", true: "#34C75940" }}
              thumbColor={orderTypes[key] ? "#34C759" : "#8E8E93"}
            />
          </View>
        ))}
      </View>

      <Pressable style={styles.closeBtn} onPress={onClose}>
        <Text style={styles.closeBtnText}>Done</Text>
      </Pressable>

      {/* Menu management modal */}
      <Modal visible={showingMenu} transparent animationType="slide">
        <AdminRestaurantMenuScreen
          restaurantId={restaurantId}
          restaurantName={restaurant.name}
          onClose={() => setShowingMenu(false)}
        />
      </Modal>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#0A0A0A" },
  content: { padding: 16, paddingBottom: 40 },
  centered: { flex: 1, backgroundColor: "#0A0A0A", justifyContent: "center", alignItems: "center" },
  header: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 20 },
  restaurantName: { color: "#fff", fontSize: 20, fontWeight: "800" },
  closeIcon: { padding: 8 },
  closeIconText: { color: "#8E8E93", fontSize: 24, fontWeight: "bold" },
  infoCard: { backgroundColor: "#141414", borderRadius: 12, padding: 16, marginBottom: 24, borderWidth: 1, borderColor: "#2a2a2a" },
  label: { color: "#8E8E93", fontSize: 12, fontWeight: "600", marginBottom: 6, textTransform: "uppercase", letterSpacing: 0.5 },
  value: { color: "#fff", fontSize: 16 },
  badge: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8, alignSelf: "flex-start" },
  badgeText: { fontSize: 14, fontWeight: "600" },
  menuBtn: { backgroundColor: "#0A84FF", borderRadius: 10, paddingVertical: 12, paddingHorizontal: 16, alignItems: "center", marginBottom: 20 },
  menuBtnText: { color: "#fff", fontSize: 16, fontWeight: "600" },
  sectionLabel: { color: "#fff", fontSize: 14, fontWeight: "700", marginBottom: 12, marginTop: 8 },
  orderTypesCard: { backgroundColor: "#141414", borderRadius: 12, padding: 16, marginBottom: 24, borderWidth: 1, borderColor: "#2a2a2a" },
  orderTypesHint: { color: "#8E8E93", fontSize: 13, marginBottom: 16, lineHeight: 18 },
  orderTypeRow: { flexDirection: "row", alignItems: "center", paddingVertical: 12, gap: 12 },
  orderTypeRowBorder: { borderBottomWidth: 1, borderBottomColor: "#2a2a2a" },
  orderTypeIcon: { fontSize: 20, width: 24 },
  orderTypeLabel: { flex: 1, color: "#fff", fontSize: 15, fontWeight: "500" },
  closeBtn: { backgroundColor: "#FF3B30", borderRadius: 10, paddingVertical: 14, paddingHorizontal: 16, alignItems: "center" },
  closeBtnText: { color: "#fff", fontSize: 16, fontWeight: "600" },
  errorText: { color: "#FF3B30", fontSize: 16, marginBottom: 20 },
});
