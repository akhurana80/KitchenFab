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
const CARD   = "#1E1E1E";
const BORDER = "#3A3A3A";
const TEXT   = "#F5F5F5";
const TEXT2  = "#BBBBBB";
const TEXT3  = "#888888";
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
  const [vegFilter, setVegFilter] = useState<"all" | "veg" | "nonveg">("all");
  const [availFilter, setAvailFilter] = useState<"all" | "available" | "unavailable">("all");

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

  const filteredItems = menuItems.filter(item => {
    if (vegFilter === "veg" && item.is_veg !== true) return false;
    if (vegFilter === "nonveg" && item.is_veg !== false) return false;
    if (availFilter === "available" && !item.is_available) return false;
    if (availFilter === "unavailable" && item.is_available) return false;
    return true;
  });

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
    const vegColor = item.is_veg === false ? "#FF6B6B" : item.is_veg ? GREEN : "#666";
    return (
      <Pressable
        key={item.id ?? index}
        style={({ pressed }) => [styles.menuCard, pressed && { opacity: 0.85 }]}
        onPress={() => openEdit(item)}
      >
        {/* Left veg accent strip */}
        <View style={[styles.vegStrip, { backgroundColor: vegColor }]} />

        <View style={styles.menuCardInner}>
          {/* Name + price row */}
          <View style={styles.menuRow}>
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
            <Text style={styles.menuMetaText} numberOfLines={2}>
              {[item.cuisine_type, item.description].filter(Boolean).join("  ·  ")}
            </Text>
          )}

          {/* Availability toggle */}
          <Pressable
            onPress={() => handleToggleAvailable(item)}
            hitSlop={10}
            style={[
              styles.availBadge,
              item.is_available
                ? { backgroundColor: GREEN + "20", borderColor: GREEN + "60" }
                : { backgroundColor: RED + "15", borderColor: RED + "50" },
            ]}
          >
            <View style={[styles.availDot, { backgroundColor: item.is_available ? GREEN : RED }]} />
            <Text style={[styles.availText, { color: item.is_available ? GREEN : RED }]}>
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

        {/* Veg filter */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.filterStrip} contentContainerStyle={{ paddingRight: 8 }}>
          {(["all", "veg", "nonveg"] as const).map(f => {
            const active = vegFilter === f;
            const color = f === "veg" ? GREEN : f === "nonveg" ? "#FF6B6B" : TEAL;
            const label = f === "all" ? "All Types" : f === "veg" ? "🟢 Veg" : "🔴 Non-Veg";
            return (
              <Pressable
                key={f}
                style={[styles.filterChip, active && { backgroundColor: color + "20", borderColor: color }]}
                onPress={() => setVegFilter(f)}
              >
                <Text style={[styles.filterChipText, active && { color }]}>{label}</Text>
              </Pressable>
            );
          })}
          <View style={{ width: 12 }} />
          {(["all", "available", "unavailable"] as const).map(f => {
            const active = availFilter === f;
            const color = f === "available" ? GREEN : f === "unavailable" ? RED : "#8E8E93";
            const label = f === "all" ? "All Status" : f === "available" ? "Available" : "Unavailable";
            return (
              <Pressable
                key={f}
                style={[styles.filterChip, active && { backgroundColor: color + "20", borderColor: color }]}
                onPress={() => setAvailFilter(f)}
              >
                <Text style={[styles.filterChipText, active && { color }]}>{label}</Text>
              </Pressable>
            );
          })}
        </ScrollView>

        {menuItems.length === 0 && !loading && (
          <Text style={styles.empty}>No menu items yet.</Text>
        )}
        {filteredItems.length === 0 && menuItems.length > 0 && (
          <Text style={styles.empty}>No items match the filter.</Text>
        )}

        {filteredItems.map((item, i) => renderMenuItem(item, i))}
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
    marginBottom: 8,
    borderWidth: 1,
    borderColor: BORDER,
    flexDirection: "row",
    overflow: "hidden",
  },
  vegStrip: { width: 4, borderRadius: 0 },
  menuCardInner: { flex: 1, padding: 14 },
  menuCardUnavailable: {},
  menuRow: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 5 },
  vegDot: { width: 0 },
  menuName: { flex: 1, color: TEXT, fontSize: 16, fontWeight: "700", letterSpacing: -0.3 },
  menuNameUnavailable: { textDecorationLine: "line-through", color: TEXT3 },
  menuPrice: { color: AMBER, fontSize: 16, fontWeight: "800" },
  menuChevron: { color: TEXT3, fontSize: 20 },
  menuMetaText: { color: TEXT2, fontSize: 13, lineHeight: 18, marginBottom: 10 },
  menuBottom: {},
  availBadge: {
    flexDirection: "row", alignItems: "center", gap: 6,
    borderRadius: 8, paddingHorizontal: 10, paddingVertical: 5,
    borderWidth: 1, alignSelf: "flex-start",
  },
  availDot: { width: 7, height: 7, borderRadius: 4 },
  availText: { fontSize: 12, fontWeight: "700" },

  empty: { color: TEXT3, fontSize: 14, textAlign: "center", marginVertical: 24 },

  filterStrip: { marginBottom: 12 },
  filterChip: {
    borderRadius: 20,
    paddingHorizontal: 12,
    paddingVertical: 6,
    marginRight: 8,
    borderWidth: 1,
    borderColor: "#3A3A3A",
    backgroundColor: "#1E1E1E",
  },
  filterChipText: { color: "#888888", fontSize: 12, fontWeight: "600" },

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
