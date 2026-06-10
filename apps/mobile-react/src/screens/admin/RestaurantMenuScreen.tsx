import React, { useCallback, useEffect, useState } from "react";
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
import { api } from "../../api";
import { useAuth } from "../../context/AuthContext";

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
      setMenuItems(items || []);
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
      Alert.alert("Error", "Item name is required");
      return;
    }
    if (!formData.price.trim() || isNaN(Number(formData.price))) {
      Alert.alert("Error", "Valid price is required");
      return;
    }

    try {
      const pricePaise = Math.round(Number(formData.price) * 100);

      if (editingItem) {
        // For editing, we'd need an API endpoint - for now just show success
        Alert.alert("Success", "Menu item updated (API endpoint needed for persistence)");
      } else {
        // For adding new items, we'd need an API endpoint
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
        <ActivityIndicator color="#FF3B30" size="large" />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.title}>Menu — {restaurantName}</Text>
        <Pressable style={styles.closeIcon} onPress={onClose}>
          <Text style={styles.closeIconText}>✕</Text>
        </Pressable>
      </View>

      <FlatList
        data={menuItems}
        keyExtractor={item => item.menu_item_id}
        contentContainerStyle={styles.listContent}
        renderItem={({ item }) => (
          <View style={styles.menuItemCard}>
            <View style={styles.itemHeader}>
              <View style={styles.itemTitleRow}>
                {item.is_veg && <Text style={styles.vegBadge}>🟢</Text>}
                <Text style={styles.itemName} numberOfLines={1}>{item.menu_item_name}</Text>
              </View>
              <Text style={styles.price}>₹{(item.price_paise / 100).toFixed(2)}</Text>
            </View>
            {item.description && <Text style={styles.description}>{item.description}</Text>}
            {item.cuisine_type && <Text style={styles.cuisine}>{item.cuisine_type}</Text>}
            <View style={styles.itemActions}>
              <Pressable style={[styles.actionBtn, styles.editBtn]} onPress={() => handleEditItem(item)}>
                <Text style={styles.actionBtnText}>✏️ Edit</Text>
              </Pressable>
              <Pressable style={[styles.actionBtn, styles.deleteBtn]} onPress={() => handleDeleteItem(item)}>
                <Text style={styles.actionBtnText}>🗑️ Delete</Text>
              </Pressable>
            </View>
          </View>
        )}
        ListEmptyComponent={
          <View style={styles.empty}>
            <Text style={styles.emptyText}>No menu items yet</Text>
          </View>
        }
      />

      <Pressable style={styles.addBtn} onPress={handleAddNew}>
        <Text style={styles.addBtnText}>+ Add Menu Item</Text>
      </Pressable>

      {/* Add/Edit Modal */}
      <Modal visible={isAddingNew || !!editingItem} transparent animationType="slide" onRequestClose={closeForm}>
        <View style={styles.modalContainer}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>{editingItem ? "Edit Item" : "Add Menu Item"}</Text>
              <Pressable onPress={closeForm}>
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
                placeholderTextColor="#555"
              />

              <Text style={styles.label}>Description</Text>
              <TextInput
                style={[styles.input, styles.textArea]}
                value={formData.description}
                onChangeText={text => setFormData({ ...formData, description: text })}
                placeholder="Optional item description"
                placeholderTextColor="#555"
                multiline
                numberOfLines={3}
              />

              <Text style={styles.label}>Price (₹) *</Text>
              <TextInput
                style={styles.input}
                value={formData.price}
                onChangeText={text => setFormData({ ...formData, price: text })}
                placeholder="e.g. 299.99"
                placeholderTextColor="#555"
                keyboardType="decimal-pad"
              />

              <Text style={styles.label}>Cuisine Type</Text>
              <TextInput
                style={styles.input}
                value={formData.cuisine}
                onChangeText={text => setFormData({ ...formData, cuisine: text })}
                placeholder="e.g. North Indian"
                placeholderTextColor="#555"
              />

              <View style={styles.vegCheckbox}>
                <Pressable
                  style={[styles.checkbox, formData.isVeg && styles.checkboxChecked]}
                  onPress={() => setFormData({ ...formData, isVeg: !formData.isVeg })}
                >
                  {formData.isVeg && <Text style={styles.checkmark}>✓</Text>}
                </Pressable>
                <Text style={styles.checkboxLabel}>Vegetarian 🟢</Text>
              </View>

              <View style={styles.formActions}>
                <Pressable style={styles.cancelBtn} onPress={closeForm}>
                  <Text style={styles.cancelBtnText}>Cancel</Text>
                </Pressable>
                <Pressable style={styles.saveBtn} onPress={handleSaveItem}>
                  <Text style={styles.saveBtnText}>Save Item</Text>
                </Pressable>
              </View>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#0A0A0A" },
  centered: { flex: 1, backgroundColor: "#0A0A0A", justifyContent: "center", alignItems: "center" },
  header: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: "#2a2a2a" },
  title: { color: "#fff", fontSize: 18, fontWeight: "700" },
  closeIcon: { padding: 8 },
  closeIconText: { color: "#8E8E93", fontSize: 24, fontWeight: "bold" },
  listContent: { padding: 16, paddingBottom: 100 },
  menuItemCard: { backgroundColor: "#141414", borderRadius: 12, padding: 14, marginBottom: 12, borderWidth: 1, borderColor: "#2a2a2a" },
  itemHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 8 },
  itemTitleRow: { flexDirection: "row", alignItems: "center", gap: 8, flex: 1 },
  vegBadge: { fontSize: 14 },
  itemName: { color: "#fff", fontSize: 16, fontWeight: "600", flex: 1 },
  price: { color: "#34C759", fontSize: 16, fontWeight: "700" },
  description: { color: "#8E8E93", fontSize: 13, marginBottom: 6 },
  cuisine: { color: "#666", fontSize: 12, marginBottom: 10 },
  itemActions: { flexDirection: "row", gap: 8 },
  actionBtn: { flex: 1, paddingVertical: 8, borderRadius: 8, alignItems: "center" },
  editBtn: { backgroundColor: "#0A84FF25", borderWidth: 1, borderColor: "#0A84FF" },
  deleteBtn: { backgroundColor: "#FF3B3025", borderWidth: 1, borderColor: "#FF3B30" },
  actionBtnText: { color: "#fff", fontSize: 13, fontWeight: "600" },
  addBtn: { position: "absolute", bottom: 20, left: 16, right: 16, backgroundColor: "#FF3B30", borderRadius: 10, paddingVertical: 14, alignItems: "center" },
  addBtnText: { color: "#fff", fontSize: 16, fontWeight: "600" },
  empty: { justifyContent: "center", alignItems: "center", paddingVertical: 60 },
  emptyText: { color: "#8E8E93", fontSize: 16 },
  modalContainer: { flex: 1, backgroundColor: "rgba(0,0,0,0.9)", justifyContent: "flex-end" },
  modalContent: { backgroundColor: "#0A0A0A", borderTopLeftRadius: 20, borderTopRightRadius: 20, paddingTop: 20, paddingBottom: 40, maxHeight: "90%" },
  modalHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingHorizontal: 20, marginBottom: 20 },
  modalTitle: { color: "#fff", fontSize: 18, fontWeight: "700" },
  closeText: { color: "#8E8E93", fontSize: 28 },
  form: { paddingHorizontal: 20 },
  label: { color: "#8E8E93", fontSize: 12, fontWeight: "600", marginBottom: 6, textTransform: "uppercase", letterSpacing: 0.5 },
  input: { backgroundColor: "#141414", color: "#fff", borderRadius: 10, paddingHorizontal: 14, paddingVertical: 12, fontSize: 15, borderWidth: 1, borderColor: "#2a2a2a", marginBottom: 16 },
  textArea: { minHeight: 80, textAlignVertical: "top" },
  vegCheckbox: { flexDirection: "row", alignItems: "center", marginBottom: 20, gap: 10 },
  checkbox: { width: 24, height: 24, borderRadius: 6, borderWidth: 2, borderColor: "#34C759", alignItems: "center", justifyContent: "center" },
  checkboxChecked: { backgroundColor: "#34C75925" },
  checkmark: { color: "#34C759", fontSize: 14, fontWeight: "bold" },
  checkboxLabel: { color: "#fff", fontSize: 15, fontWeight: "500" },
  formActions: { flexDirection: "row", gap: 12, marginTop: 8 },
  cancelBtn: { flex: 1, paddingVertical: 12, borderRadius: 10, borderWidth: 1, borderColor: "#2a2a2a", alignItems: "center" },
  cancelBtnText: { color: "#fff", fontSize: 15, fontWeight: "600" },
  saveBtn: { flex: 1, paddingVertical: 12, borderRadius: 10, backgroundColor: "#FF3B30", alignItems: "center" },
  saveBtnText: { color: "#fff", fontSize: 15, fontWeight: "600" },
});
