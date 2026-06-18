import React, { useEffect, useState } from "react";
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
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { api } from "../../api";
import { useAuth } from "../../context/AuthContext";
import { AdminRestaurantMenuScreen } from "./RestaurantMenuScreen";
import { colors, radius, alpha, type as ty } from "../../theme";
import { Badge, Button, Card, FadeSlideIn, SectionLabel } from "../../components/ui";
import { haptics } from "../../utils/haptics";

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
  const insets = useSafeAreaInsets();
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
      haptics.error();
      Alert.alert("At least one required", "Restaurant must offer at least one order type.");
      return;
    }
    const prev = orderTypes;
    setOrderTypes(proposed);
    setSavingOrderType(true);
    try {
      await api.updateRestaurantOrderTypes(token, { [ORDER_TYPE_PARAM[key]]: value });
      haptics.success();
      Alert.alert("Success", `${ORDER_TYPE_LABELS[key]} ${value ? "enabled" : "disabled"}`);
    } catch (error) {
      setOrderTypes(prev);
      haptics.error();
      Alert.alert("Error", "Could not update order types. Please try again.");
    } finally {
      setSavingOrderType(false);
    }
  }

  if (loading) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator color={colors.danger} size="large" />
      </View>
    );
  }

  if (!restaurant) {
    return (
      <View style={styles.centered}>
        <Text style={styles.errorText}>Restaurant not found</Text>
        <Button title="Close" variant="primary" accent={colors.danger} onPress={onClose} haptic="light" />
      </View>
    );
  }

  return (
    <ScrollView style={styles.container} contentContainerStyle={[styles.content, { paddingTop: insets.top + 12 }]}>
      <View style={styles.header}>
        <Text style={styles.restaurantName}>{restaurant.name}</Text>
        <Pressable
          style={styles.closeIcon}
          onPress={() => { haptics.light(); onClose(); }}
          hitSlop={{ top: 16, bottom: 16, left: 16, right: 16 }}
          accessibilityRole="button"
          accessibilityLabel="Close"
        >
          <Text style={styles.closeIconText}>✕</Text>
        </Pressable>
      </View>

      {/* Details */}
      <FadeSlideIn index={0} stagger={60}>
        <SectionLabel line>Details</SectionLabel>
        <Card style={styles.sectionCard}>
          <Text style={styles.label}>Address</Text>
          <Text style={styles.value}>{restaurant.address}</Text>

          <Text style={[styles.label, { marginTop: 14 }]}>Approval Status</Text>
          <Badge status={restaurant.approval_status} size="md" dot />

          <Text style={[styles.label, { marginTop: 14 }]}>Active</Text>
          <Badge
            label={restaurant.is_active ? "Active" : "Inactive"}
            color={restaurant.is_active ? colors.success : colors.danger}
            size="md"
            dot
          />
        </Card>
      </FadeSlideIn>

      {/* Menu */}
      <FadeSlideIn index={1} stagger={60}>
        <SectionLabel line>Menu</SectionLabel>
        <Button
          title="Manage Menu Items"
          variant="primary"
          accent={colors.info}
          haptic="medium"
          onPress={() => setShowingMenu(true)}
          containerStyle={styles.menuBtn}
          style={{ width: "100%" }}
        />
      </FadeSlideIn>

      {/* Order types */}
      <FadeSlideIn index={2} stagger={60}>
        <SectionLabel line>Order Types</SectionLabel>
        <Card style={styles.sectionCard}>
          <Text style={styles.orderTypesHint}>
            Choose which order types this restaurant offers. Customers only see and can place enabled types.
          </Text>
          {(Object.keys(orderTypes) as OrderTypeKey[]).map((key, index) => (
            <View key={key} style={[styles.orderTypeRow, index < 3 && styles.orderTypeRowBorder]}>
              <View style={[styles.orderTypeIconChip, orderTypes[key] && styles.orderTypeIconChipOn]}>
                <Text style={styles.orderTypeIcon}>{ORDER_TYPE_ICONS[key]}</Text>
              </View>
              <Text style={styles.orderTypeLabel}>{ORDER_TYPE_LABELS[key]}</Text>
              <Switch
                value={orderTypes[key]}
                disabled={savingOrderType}
                onValueChange={v => handleToggleOrderType(key, v)}
                trackColor={{ false: colors.borderStrong, true: alpha(colors.success, "40") }}
                thumbColor={orderTypes[key] ? colors.success : colors.sub}
              />
            </View>
          ))}
        </Card>
      </FadeSlideIn>

      <FadeSlideIn index={3} stagger={60}>
        <Button
          title="Done"
          variant="primary"
          accent={colors.danger}
          haptic="medium"
          onPress={onClose}
          style={{ width: "100%" }}
        />
      </FadeSlideIn>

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
  container: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 16, paddingBottom: 40 },
  centered: { flex: 1, backgroundColor: colors.bg, justifyContent: "center", alignItems: "center", gap: 8 },
  header: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 20 },
  restaurantName: { ...ty.title, flex: 1, marginRight: 12 },
  closeIcon: { width: 40, height: 40, alignItems: "center", justifyContent: "center", marginRight: -8 },
  closeIconText: { color: colors.text, fontSize: 26, fontWeight: "bold", lineHeight: 28 },
  sectionCard: { marginBottom: 24 },
  label: { ...ty.label, marginBottom: 6 },
  value: { color: colors.text, fontSize: 16 },
  menuBtn: { marginBottom: 24 },
  orderTypesHint: { ...ty.sub, marginBottom: 16, lineHeight: 18 },
  orderTypeRow: { flexDirection: "row", alignItems: "center", paddingVertical: 12, gap: 12 },
  orderTypeRowBorder: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.borderLight },
  orderTypeIconChip: {
    width: 36,
    height: 36,
    borderRadius: radius.sm,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.inset,
    borderWidth: 1,
    borderColor: colors.border,
  },
  orderTypeIconChipOn: {
    backgroundColor: alpha(colors.success, "12"),
    borderColor: alpha(colors.success, "35"),
  },
  orderTypeIcon: { fontSize: 18 },
  orderTypeLabel: { flex: 1, color: colors.text, fontSize: 15, fontWeight: "500" },
  errorText: { color: colors.danger, fontSize: 16, marginBottom: 20 },
});
