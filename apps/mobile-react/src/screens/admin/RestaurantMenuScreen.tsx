import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { api } from "../../api";
import { useAuth } from "../../context/AuthContext";
import { colors, radius, alpha, type as ty } from "../../theme";
import { Badge, Button, Card, EmptyState, FadeSlideIn, PressableScale } from "../../components/ui";
import { haptics } from "../../utils/haptics";

type MenuItem = {
  menu_item_id: string;
  menu_item_name: string;
  description?: string;
  price_paise: number;
  is_available?: boolean;
  is_veg?: boolean;
  cuisine_type?: string;
};

interface Props {
  restaurantId: string;
  restaurantName: string;
  onClose: () => void;
}

export function AdminRestaurantMenuScreen({ restaurantId, restaurantName, onClose }: Props) {
  const insets = useSafeAreaInsets();
  const { token } = useAuth();
  const [loading, setLoading] = useState(true);
  const [menuItems, setMenuItems] = useState<MenuItem[]>([]);
  const [editingItem, setEditingItem] = useState<MenuItem | null>(null);
  const [isAddingNew, setIsAddingNew] = useState(false);
  const [formData, setFormData] = useState({ name: "", description: "", price: "", isVeg: false, cuisine: "" });

  useEffect(() => {
    loadMenu();
  }, [restaurantId]);

  async function loadMenu() {
    setLoading(true);
    try {
      const items = await api.getRestaurantMenu(token, restaurantId);
      // The menu endpoint returns id/name; this screen renders menu_item_id/
      // menu_item_name, so map the shape (also fixes previously-blank names).
      setMenuItems((items || []).map(it => ({
        menu_item_id: it.id,
        menu_item_name: it.name,
        description: it.description ?? undefined,
        price_paise: it.price_paise,
        is_available: it.is_available,
        is_veg: it.is_veg ?? undefined,
        cuisine_type: it.cuisine_type ?? undefined,
      })));
    } catch (error) {
      console.error("Error loading menu:", error);
      Alert.alert("Error", "Could not load menu items");
    } finally {
      setLoading(false);
    }
  }

  function handleAddNew() {
    setFormData({ name: "", description: "", price: "", isVeg: false, cuisine: "" });
    setIsAddingNew(true);
    setEditingItem(null);
  }

  function handleEditItem(item: MenuItem) {
    setFormData({
      name: item.menu_item_name,
      description: item.description || "",
      price: (item.price_paise / 100).toString(),
      isVeg: item.is_veg ?? false,
      cuisine: item.cuisine_type || "",
    });
    setEditingItem(item);
    setIsAddingNew(false);
  }

  async function handleSaveItem() {
    if (!formData.name.trim()) {
      haptics.error();
      Alert.alert("Error", "Item name is required");
      return;
    }
    if (!formData.price.trim() || isNaN(Number(formData.price))) {
      haptics.error();
      Alert.alert("Error", "Valid price is required");
      return;
    }

    try {
      const pricePaise = Math.round(Number(formData.price) * 100);

      if (editingItem) {
        // For editing, we'd need an API endpoint - for now just show success
        haptics.success();
        Alert.alert("Success", "Menu item updated (API endpoint needed for persistence)");
      } else {
        // For adding new items, we'd need an API endpoint
        haptics.success();
        Alert.alert("Success", "Menu item added (API endpoint needed for persistence)");
        const newItem: MenuItem = {
          menu_item_id: Date.now().toString(),
          menu_item_name: formData.name,
          description: formData.description,
          price_paise: pricePaise,
          is_veg: formData.isVeg,
          cuisine_type: formData.cuisine,
          is_available: true,
        };
        setMenuItems([...menuItems, newItem]);
      }
      closeForm();
    } catch (error) {
      Alert.alert("Error", "Could not save menu item");
    }
  }

  async function handleDeleteItem(item: MenuItem) {
    Alert.alert("Delete Item?", `Remove "${item.menu_item_name}" from menu?`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: async () => {
          try {
            // For deletion, we'd need an API endpoint
            haptics.success();
            Alert.alert("Success", "Menu item deleted (API endpoint needed for persistence)");
            setMenuItems(menuItems.filter(m => m.menu_item_id !== item.menu_item_id));
          } catch (error) {
            Alert.alert("Error", "Could not delete menu item");
          }
        },
      },
    ]);
  }

  function closeForm() {
    setIsAddingNew(false);
    setEditingItem(null);
    setFormData({ name: "", description: "", price: "", isVeg: false, cuisine: "" });
  }

  if (loading) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator color={colors.danger} size="large" />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <View style={[styles.header, { paddingTop: insets.top + 12 }]}>
        <Text style={styles.title} numberOfLines={1}>Menu — {restaurantName}</Text>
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

      <FlatList
        data={menuItems}
        keyExtractor={item => item.menu_item_id}
        contentContainerStyle={styles.listContent}
        renderItem={({ item, index }) => (
          <FadeSlideIn index={index} stagger={40}>
            <Card style={styles.menuItemCard}>
              <View style={styles.itemHeader}>
                <View style={styles.itemTitleRow}>
                  {/* Diet indicator: green = veg, red = non-veg */}
                  <View style={[styles.dietBox, { borderColor: item.is_veg ? colors.success : colors.danger }]}>
                    <View style={[styles.dietDot, { backgroundColor: item.is_veg ? colors.success : colors.danger }]} />
                  </View>
                  <Text style={styles.itemName} numberOfLines={1}>{item.menu_item_name}</Text>
                </View>
                <Text style={styles.price}>₹{(item.price_paise / 100).toFixed(2)}</Text>
              </View>
              {item.description && <Text style={styles.description}>{item.description}</Text>}
              <View style={styles.metaRow}>
                {item.cuisine_type ? <Badge label={item.cuisine_type} color={colors.sub} /> : null}
                {item.is_available === false && <Badge label="Unavailable" color={colors.warning} />}
              </View>
              <View style={styles.itemActions}>
                <Button
                  title="Edit"
                  variant="ghost"
                  accent={colors.info}
                  size="sm"
                  haptic="light"
                  onPress={() => handleEditItem(item)}
                  containerStyle={{ flex: 1 }}
                  style={{ width: "100%" }}
                />
                <Button
                  title="Delete"
                  variant="danger"
                  size="sm"
                  haptic="warning"
                  onPress={() => handleDeleteItem(item)}
                  containerStyle={{ flex: 1 }}
                  style={{ width: "100%" }}
                />
              </View>
            </Card>
          </FadeSlideIn>
        )}
        ListEmptyComponent={
          <EmptyState
            icon="restaurant-outline"
            title="No menu items yet"
            subtitle="Add the first item to start building this menu."
            tint={colors.danger}
          />
        }
      />

      <Button
        title="+ Add Menu Item"
        variant="primary"
        accent={colors.danger}
        haptic="medium"
        onPress={handleAddNew}
        containerStyle={styles.addBtn}
        style={{ width: "100%" }}
      />

      {/* Add/Edit Modal */}
      <Modal visible={isAddingNew || !!editingItem} transparent animationType="slide" onRequestClose={closeForm}>
        <View style={styles.modalContainer}>
          <View style={styles.modalContent}>
            <View style={styles.grabber} />
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>{editingItem ? "Edit Item" : "Add Menu Item"}</Text>
              <Pressable onPress={() => { haptics.light(); closeForm(); }} hitSlop={8}>
                <Text style={styles.closeText}>✕</Text>
              </Pressable>
            </View>

            <View style={styles.form}>
              <Text style={styles.label}>Item Name *</Text>
              <TextInput
                style={styles.input}
                value={formData.name}
                onChangeText={text => setFormData({ ...formData, name: text })}
                placeholder="e.g. Butter Chicken"
                placeholderTextColor={colors.muted}
              />

              <Text style={styles.label}>Description</Text>
              <TextInput
                style={[styles.input, styles.textArea]}
                value={formData.description}
                onChangeText={text => setFormData({ ...formData, description: text })}
                placeholder="Optional item description"
                placeholderTextColor={colors.muted}
                multiline
                numberOfLines={3}
              />

              <Text style={styles.label}>Price (₹) *</Text>
              <TextInput
                style={styles.input}
                value={formData.price}
                onChangeText={text => setFormData({ ...formData, price: text })}
                placeholder="e.g. 299.99"
                placeholderTextColor={colors.muted}
                keyboardType="decimal-pad"
              />

              <Text style={styles.label}>Cuisine Type</Text>
              <TextInput
                style={styles.input}
                value={formData.cuisine}
                onChangeText={text => setFormData({ ...formData, cuisine: text })}
                placeholder="e.g. North Indian"
                placeholderTextColor={colors.muted}
              />

              <PressableScale
                haptic="selection"
                scaleTo={0.97}
                style={styles.vegCheckbox}
                onPress={() => setFormData({ ...formData, isVeg: !formData.isVeg })}
              >
                <View style={[styles.checkbox, formData.isVeg && styles.checkboxChecked]}>
                  {formData.isVeg && <Text style={styles.checkmark}>✓</Text>}
                </View>
                <Text style={styles.checkboxLabel}>Vegetarian</Text>
                <View style={[styles.dietBox, { borderColor: formData.isVeg ? colors.success : colors.borderStrong }]}>
                  <View style={[styles.dietDot, { backgroundColor: formData.isVeg ? colors.success : colors.borderStrong }]} />
                </View>
              </PressableScale>

              <View style={styles.formActions}>
                <Button
                  title="Cancel"
                  variant="secondary"
                  haptic="light"
                  onPress={closeForm}
                  containerStyle={{ flex: 1 }}
                  style={{ width: "100%" }}
                  textStyle={{ color: colors.sub }}
                />
                <Button
                  title="Save Item"
                  variant="primary"
                  accent={colors.danger}
                  haptic="medium"
                  onPress={handleSaveItem}
                  containerStyle={{ flex: 1 }}
                  style={{ width: "100%" }}
                />
              </View>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  centered: { flex: 1, backgroundColor: colors.bg, justifyContent: "center", alignItems: "center" },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderLight,
  },
  title: { ...ty.heading, fontSize: 18, flex: 1, marginRight: 12 },
  closeIcon: { width: 40, height: 40, alignItems: "center", justifyContent: "center", marginRight: -8 },
  closeIconText: { color: colors.text, fontSize: 26, fontWeight: "bold", lineHeight: 28 },
  listContent: { padding: 16, paddingBottom: 100 },

  menuItemCard: { padding: 14, marginBottom: 12 },
  itemHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 8 },
  itemTitleRow: { flexDirection: "row", alignItems: "center", gap: 8, flex: 1 },
  dietBox: {
    width: 16,
    height: 16,
    borderRadius: 4,
    borderWidth: 1.5,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  dietDot: { width: 7, height: 7, borderRadius: 3.5 },
  itemName: { color: colors.text, fontSize: 16, fontWeight: "600", flex: 1 },
  price: { color: colors.success, fontSize: 16, fontWeight: "700", fontVariant: ["tabular-nums"] },
  description: { ...ty.sub, marginBottom: 8 },
  metaRow: { flexDirection: "row", gap: 6, marginBottom: 10 },
  itemActions: { flexDirection: "row", gap: 8 },

  addBtn: { position: "absolute", bottom: 20, left: 16, right: 16 },

  modalContainer: { flex: 1, backgroundColor: colors.backdropHeavy, justifyContent: "flex-end" },
  modalContent: {
    backgroundColor: colors.bg,
    borderTopLeftRadius: radius.sheet,
    borderTopRightRadius: radius.sheet,
    borderWidth: 1,
    borderColor: colors.borderLight,
    paddingTop: 10,
    paddingBottom: 40,
    maxHeight: "90%",
  },
  grabber: {
    alignSelf: "center",
    width: 38,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.borderStrong,
    marginBottom: 14,
  },
  modalHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingHorizontal: 20, marginBottom: 20 },
  modalTitle: { ...ty.heading, fontSize: 18 },
  closeText: { color: colors.sub, fontSize: 28 },
  form: { paddingHorizontal: 20 },
  label: { ...ty.label, marginBottom: 6 },
  input: {
    backgroundColor: colors.surface,
    color: colors.text,
    borderRadius: radius.sm,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    borderWidth: 1,
    borderColor: colors.borderLight,
    marginBottom: 16,
  },
  textArea: { minHeight: 80, textAlignVertical: "top" },
  vegCheckbox: { flexDirection: "row", alignItems: "center", marginBottom: 20, gap: 10 },
  checkbox: {
    width: 24,
    height: 24,
    borderRadius: radius.xs,
    borderWidth: 2,
    borderColor: colors.success,
    alignItems: "center",
    justifyContent: "center",
  },
  checkboxChecked: { backgroundColor: alpha(colors.success, "25") },
  checkmark: { color: colors.success, fontSize: 14, fontWeight: "bold" },
  checkboxLabel: { color: colors.text, fontSize: 15, fontWeight: "500" },
  formActions: { flexDirection: "row", gap: 12, marginTop: 8 },
});
