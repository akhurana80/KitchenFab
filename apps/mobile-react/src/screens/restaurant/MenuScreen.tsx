import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from "react-native";
import { api } from "../../api";
import { useAuth } from "../../context/AuthContext";
import { formatCurrency, TEAL, useOperation } from "../../utils";
import { MenuItemSkeleton } from "../../components/Skeleton";

const BG     = "#0A0A0A";
const CARD   = "#161616";
const BORDER = "#2C2C2C";
const TEXT   = "#ffffff";
const TEXT2  = "#A0A0A0";
const TEXT3  = "#666666";
const RED    = "#E23744";
const GREEN  = "#22c55e";
const AMBER  = "#F59E0B";

type Restaurant = { id: string; name: string; approval_status: string; onboarding_status: string };
type MenuItem = { id: string; name: string; description: string | null; price_paise: number; is_veg: boolean | null; is_available: boolean; cuisine_type?: string | null };

const SAMPLE_ITEMS = [
  { name: "Paneer Butter Masala", pricePaise: 28000, isVeg: true, cuisineType: "North Indian", description: "Creamy tomato-based paneer curry" },
  { name: "Chicken Biryani", pricePaise: 35000, isVeg: false, cuisineType: "Mughlai", description: "Aromatic basmati rice with spiced chicken" },
  { name: "Masala Dosa", pricePaise: 18000, isVeg: true, cuisineType: "South Indian", description: "Crispy crepe with spiced potato filling" },
];

export function RestaurantMenuScreen() {
  const { token } = useAuth();
  const { loading, run } = useOperation();

  const [restaurant, setRestaurant] = useState<Restaurant | null>(null);
  const [menuItems, setMenuItems] = useState<MenuItem[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [editItem, setEditItem] = useState<MenuItem | null>(null);

  // Add form state
  const [itemName, setItemName] = useState("");
  const [priceRupees, setPriceRupees] = useState("");
  const [description, setDescription] = useState("");
  const [isVeg, setIsVeg] = useState<boolean | null>(null);
  const [cuisineType, setCuisineType] = useState("");

  // Edit form state
  const [editName, setEditName] = useState("");
  const [editPrice, setEditPrice] = useState("");
  const [editDesc, setEditDesc] = useState("");
  const [editIsVeg, setEditIsVeg] = useState<boolean | null>(null);
  const [editCuisine, setEditCuisine] = useState("");
  const [editAvailable, setEditAvailable] = useState(true);
  const [editSaving, setEditSaving] = useState(false);

  const load = useCallback(async () => {
    const restaurants = await run("Loading restaurant", () => api.myRestaurants(token));
    if (!restaurants || restaurants.length === 0) return;
    const r = restaurants[0];
    setRestaurant(r);
    const items = await run("Loading menu", () => api.getRestaurantMenu(token, r.id));
    if (items) setMenuItems(items as MenuItem[]);
  }, [token, run]);

  useEffect(() => { void load(); }, [load]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }, [load]);

  function resetForm() {
    setItemName(""); setPriceRupees(""); setDescription(""); setIsVeg(null); setCuisineType("");
  }

  function openEdit(item: MenuItem) {
    setEditItem(item);
    setEditName(item.name);
    setEditPrice(String(item.price_paise / 100));
    setEditDesc(item.description ?? "");
    setEditIsVeg(item.is_veg);
    setEditCuisine(item.cuisine_type ?? "");
    setEditAvailable(item.is_available);
  }

  async function handleAddItem() {
    if (!restaurant) return;
    if (!itemName.trim()) { Alert.alert("Required", "Item name is required."); return; }
    if (itemName.trim().length < 2) { Alert.alert("Invalid", "Item name must be at least 2 characters."); return; }
    const price = parseFloat(priceRupees);
    if (!priceRupees.trim() || isNaN(price)) { Alert.alert("Invalid price", "Enter a valid price."); return; }
    if (price < 1) { Alert.alert("Invalid price", "Price must be at least ₹1."); return; }
    if (price > 99999) { Alert.alert("Invalid price", "Price cannot exceed ₹99,999."); return; }
    const pricePaise = Math.round(price * 100);
    await run("Adding item", async () => {
      await api.createMenuItem(token, restaurant.id, {
        name: itemName.trim(),
        pricePaise,
        description: description.trim() || undefined,
        isVeg: isVeg ?? undefined,
        cuisineType: cuisineType.trim() || undefined,
      });
      resetForm();
      setFormOpen(false);
      await load();
    });
  }

  async function handleSaveEdit() {
    if (!editItem) return;
    const price = parseFloat(editPrice);
    if (!editName.trim()) { Alert.alert("Required", "Item name is required."); return; }
    if (!editPrice.trim() || isNaN(price) || price < 1) { Alert.alert("Invalid price", "Enter a valid price."); return; }
    setEditSaving(true);
    try {
      await api.updateMenuItem(token, editItem.id, {
        name: editName.trim(),
        pricePaise: Math.round(price * 100),
        description: editDesc.trim() || undefined,
        isVeg: editIsVeg ?? undefined,
        cuisineType: editCuisine.trim() || undefined,
        isAvailable: editAvailable,
      });
      setEditItem(null);
      await load();
    } catch (e) {
      Alert.alert("Error", e instanceof Error ? e.message : "Could not save changes.");
    } finally {
      setEditSaving(false);
    }
  }

  async function handleDeleteItem() {
    if (!editItem) return;
    Alert.alert("Delete Item", `Remove "${editItem.name}" from menu?`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: async () => {
          setEditSaving(true);
          try {
            await api.deleteMenuItem(token, editItem.id);
            setEditItem(null);
            await load();
          } catch (e) {
            Alert.alert("Error", e instanceof Error ? e.message : "Could not delete item.");
          } finally {
            setEditSaving(false);
          }
        },
      },
    ]);
  }

  async function handleImport() {
    if (!restaurant) return;
    await run("Importing items", async () => {
      await api.importMenuItems(token, restaurant.id, SAMPLE_ITEMS);
      await load();
    });
  }

  async function handleToggleAvailable(item: MenuItem) {
    try {
      await api.updateMenuItem(token, item.id, { isAvailable: !item.is_available });
      setMenuItems(prev => prev.map(i => i.id === item.id ? { ...i, is_available: !i.is_available } : i));
    } catch {
      Alert.alert("Error", "Could not update availability.");
    }
  }

  function renderMenuItem(item: MenuItem, index: number) {
    const unavailable = !item.is_available;
    const vegColor = item.is_veg === false ? "#ef4444" : item.is_veg ? GREEN : "#555";
    return (
      <Pressable
        key={item.id ?? index}
        style={({ pressed }) => [
          styles.menuCard,
          unavailable && styles.menuCardUnavailable,
          pressed && { opacity: 0.82 },
        ]}
        onPress={() => openEdit(item)}
      >
        {/* Top row: veg dot · name · price · chevron */}
        <View style={styles.menuRow}>
          <View style={[styles.vegDot, { backgroundColor: vegColor, borderColor: vegColor + "60" }]} />
          <Text
            style={[styles.menuName, unavailable && styles.menuNameUnavailable]}
            numberOfLines={1}
          >
            {item.name}
          </Text>
          <Text style={[styles.menuPrice, unavailable && { color: TEXT3 }]}>
            {formatCurrency(item.price_paise)}
          </Text>
          <Text style={styles.menuChevron}>›</Text>
        </View>

        {/* Description */}
        {(item.cuisine_type || item.description) && (
          <Text style={styles.menuMetaText} numberOfLines={1}>
            {[item.cuisine_type, item.description].filter(Boolean).join("  ·  ")}
          </Text>
        )}

        {/* Availability toggle */}
        <View style={styles.menuBottom}>
          <Pressable
            onPress={() => handleToggleAvailable(item)}
            hitSlop={10}
            style={[
              styles.availBadge,
              item.is_available
                ? { backgroundColor: GREEN + "18", borderColor: GREEN + "50" }
                : { backgroundColor: "#2a2a2a", borderColor: "#3a3a3a" },
            ]}
          >
            <View style={[styles.availDot, { backgroundColor: item.is_available ? GREEN : TEXT3 }]} />
            <Text style={[styles.availText, { color: item.is_available ? GREEN : TEXT2 }]}>
              {item.is_available ? "Available" : "Unavailable"}
            </Text>
          </Pressable>
        </View>
      </Pressable>
    );
  }

  return (
    <>
      {/* Edit item modal */}
      <Modal visible={!!editItem} transparent animationType="slide" onRequestClose={() => setEditItem(null)}>
        <Pressable style={styles.backdrop} onPress={() => setEditItem(null)}>
          <Pressable style={styles.editSheet} onPress={() => {}}>
            <View style={styles.sheetHandle} />
            <View style={styles.sheetHeader}>
              <Text style={styles.sheetTitle}>Edit Item</Text>
              <Pressable onPress={() => setEditItem(null)} hitSlop={16}>
                <Text style={styles.sheetClose}>✕</Text>
              </Pressable>
            </View>

            <ScrollView style={styles.editScroll} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
              <Text style={styles.label}>Item Name</Text>
              <TextInput
                style={styles.input}
                value={editName}
                onChangeText={setEditName}
                placeholderTextColor={TEXT3}
                placeholder="Item name"
                autoCorrect={false}
                maxLength={80}
              />

              <Text style={styles.label}>Price (₹)</Text>
              <TextInput
                style={styles.input}
                value={editPrice}
                onChangeText={setEditPrice}
                placeholderTextColor={TEXT3}
                placeholder="e.g. 250"
                keyboardType="decimal-pad"
                maxLength={7}
              />

              <Text style={styles.label}>Description</Text>
              <TextInput
                style={[styles.input, { height: 72 }]}
                value={editDesc}
                onChangeText={setEditDesc}
                placeholderTextColor={TEXT3}
                placeholder="Short description (optional)"
                multiline
                maxLength={200}
              />

              <Text style={styles.label}>Cuisine Type</Text>
              <TextInput
                style={styles.input}
                value={editCuisine}
                onChangeText={setEditCuisine}
                placeholderTextColor={TEXT3}
                placeholder="e.g. North Indian"
              />

              <Text style={styles.label}>Veg / Non-Veg</Text>
              <View style={styles.chipRow}>
                {([null, true, false] as (boolean | null)[]).map(v => (
                  <Pressable
                    key={String(v)}
                    style={[styles.chip, editIsVeg === v && styles.chipActive]}
                    onPress={() => setEditIsVeg(v)}
                  >
                    <Text style={[styles.chipText, editIsVeg === v && styles.chipTextActive]}>
                      {v === null ? "Unset" : v ? "Veg" : "Non-Veg"}
                    </Text>
                  </Pressable>
                ))}
              </View>

              <View style={styles.availRow}>
                <Text style={styles.label}>Available on menu</Text>
                <Switch
                  value={editAvailable}
                  onValueChange={setEditAvailable}
                  trackColor={{ false: BORDER, true: TEAL }}
                  thumbColor="#fff"
                />
              </View>

              <Pressable
                style={[styles.saveBtn, editSaving && { opacity: 0.6 }]}
                onPress={handleSaveEdit}
                disabled={editSaving}
              >
                {editSaving
                  ? <ActivityIndicator color="#fff" size="small" />
                  : <Text style={styles.saveBtnText}>Save Changes</Text>
                }
              </Pressable>

              <Pressable
                style={styles.deleteBtn}
                onPress={handleDeleteItem}
                disabled={editSaving}
              >
                <Text style={styles.deleteBtnText}>Delete Item</Text>
              </Pressable>

              <View style={{ height: 32 }} />
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>

      <ScrollView
        style={styles.container}
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={RED} />}
      >
        {loading && !refreshing && menuItems.length === 0 && (
          <View>{Array.from({ length: 4 }).map((_, i) => <MenuItemSkeleton key={i} />)}</View>
        )}

        {restaurant && <Text style={styles.heading}>{restaurant.name}</Text>}

        <Pressable style={styles.toggleBtn} onPress={() => setFormOpen(v => !v)}>
          <Text style={styles.toggleBtnText}>{formOpen ? "− Hide Form" : "+ Add Menu Item"}</Text>
        </Pressable>

        {formOpen && (
          <View style={styles.formCard}>
            <Field label="Item Name *" value={itemName} onChangeText={setItemName} placeholder="e.g. Paneer Tikka" maxLength={80} autoCorrect={false} />
            <Field label="Price (₹) *" value={priceRupees} onChangeText={setPriceRupees} placeholder="e.g. 250" keyboardType="decimal-pad" maxLength={7} />
            <Field label="Description" value={description} onChangeText={setDescription} placeholder="Short description" />
            <Field label="Cuisine Type" value={cuisineType} onChangeText={setCuisineType} placeholder="e.g. North Indian" />

            <Text style={styles.label}>Veg / Non-Veg</Text>
            <View style={styles.chipRow}>
              {([null, true, false] as (boolean | null)[]).map(v => (
                <Pressable
                  key={String(v)}
                  style={[styles.chip, isVeg === v && styles.chipActive]}
                  onPress={() => setIsVeg(v)}
                >
                  <Text style={[styles.chipText, isVeg === v && styles.chipTextActive]}>
                    {v === null ? "Unset" : v ? "Veg" : "Non-Veg"}
                  </Text>
                </Pressable>
              ))}
            </View>

            <Pressable style={styles.submitBtn} onPress={handleAddItem}>
              <Text style={styles.submitBtnText}>Add Item</Text>
            </Pressable>
          </View>
        )}

        <View style={styles.sectionRow}>
          <Text style={styles.sectionLabel}>Menu ({menuItems.length})</Text>
          <Pressable onPress={handleImport}>
            <Text style={styles.importBtn}>Import Samples</Text>
          </Pressable>
        </View>

        {menuItems.length === 0 && !loading && (
          <Text style={styles.empty}>No menu items yet.</Text>
        )}

        {menuItems.map((item, i) => renderMenuItem(item, i))}
      </ScrollView>
    </>
  );
}

function Field({ label, ...props }: { label: string } & React.ComponentProps<typeof TextInput>) {
  return (
    <>
      <Text style={styles.label}>{label}</Text>
      <TextInput style={styles.input} placeholderTextColor={TEXT3} {...props} />
    </>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: BG },
  content: { padding: 16, paddingBottom: 40 },
  heading: { color: TEXT, fontSize: 20, fontWeight: "800", marginBottom: 16 },
  toggleBtn: {
    backgroundColor: CARD,
    borderRadius: 8,
    paddingVertical: 12,
    alignItems: "center",
    borderWidth: 1,
    borderColor: BORDER,
    marginBottom: 12,
  },
  toggleBtnText: { color: TEAL, fontWeight: "700", fontSize: 14 },
  formCard: {
    backgroundColor: CARD,
    borderRadius: 12,
    padding: 16,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: BORDER,
  },
  label: { color: TEXT2, fontSize: 13, marginBottom: 6 },
  input: {
    backgroundColor: "#111",
    color: TEXT,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    borderWidth: 1,
    borderColor: BORDER,
    marginBottom: 12,
  },
  chipRow: { flexDirection: "row", gap: 8, marginBottom: 14 },
  chip: { borderRadius: 20, paddingHorizontal: 14, paddingVertical: 7, borderWidth: 1, borderColor: "#444" },
  chipActive: { backgroundColor: TEAL, borderColor: TEAL },
  chipText: { color: TEXT2, fontSize: 13 },
  chipTextActive: { color: TEXT, fontWeight: "600" },
  submitBtn: { backgroundColor: RED, borderRadius: 8, paddingVertical: 12, alignItems: "center" },
  submitBtnText: { color: TEXT, fontWeight: "700", fontSize: 14 },
  sectionRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 12 },
  sectionLabel: { color: TEXT, fontSize: 13, fontWeight: "700", textTransform: "uppercase", letterSpacing: 1.2 },
  importBtn: { color: TEAL, fontSize: 13, fontWeight: "600" },

  menuCard: {
    backgroundColor: CARD,
    borderRadius: 12,
    padding: 14,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: BORDER,
  },
  menuCardUnavailable: { opacity: 0.45, borderStyle: "dashed" },
  menuRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  vegDot: { width: 11, height: 11, borderRadius: 6, borderWidth: 1.5 },
  menuName: { flex: 1, color: TEXT, fontSize: 15, fontWeight: "700", letterSpacing: -0.2 },
  menuNameUnavailable: { textDecorationLine: "line-through", color: TEXT2 },
  menuPrice: { color: AMBER, fontSize: 15, fontWeight: "800" },
  menuChevron: { color: TEXT2, fontSize: 20, marginLeft: 2 },
  menuMetaText: { color: TEXT2, fontSize: 12, marginTop: 5, marginLeft: 21, marginBottom: 8 },
  menuBottom: { marginLeft: 21 },
  availBadge: {
    flexDirection: "row", alignItems: "center", gap: 5,
    borderRadius: 7, paddingHorizontal: 9, paddingVertical: 4,
    borderWidth: 1, alignSelf: "flex-start",
  },
  availDot: { width: 6, height: 6, borderRadius: 3 },
  availText: { fontSize: 11, fontWeight: "700" },

  empty: { color: TEXT3, fontSize: 14, textAlign: "center", marginVertical: 24 },

  // Edit modal
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.7)", justifyContent: "flex-end" },
  editSheet: {
    backgroundColor: CARD,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingTop: 12,
    maxHeight: "90%",
  },
  sheetHandle: { width: 40, height: 4, borderRadius: 2, backgroundColor: "#333", alignSelf: "center", marginBottom: 16 },
  sheetHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 20,
    marginBottom: 16,
  },
  sheetTitle: { color: TEXT, fontSize: 18, fontWeight: "700" },
  sheetClose: { color: TEXT2, fontSize: 16 },
  editScroll: { paddingHorizontal: 20 },
  availRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 16 },
  saveBtn: {
    backgroundColor: TEAL,
    borderRadius: 10,
    paddingVertical: 14,
    alignItems: "center",
    marginBottom: 10,
  },
  saveBtnText: { color: TEXT, fontWeight: "700", fontSize: 15 },
  deleteBtn: {
    borderRadius: 10,
    paddingVertical: 13,
    alignItems: "center",
    borderWidth: 1,
    borderColor: RED + "60",
    backgroundColor: RED + "10",
  },
  deleteBtnText: { color: RED, fontWeight: "700", fontSize: 15 },
});
