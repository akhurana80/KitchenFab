import React, { useCallback, useEffect, useState } from "react";
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { api } from "../../api";
import { useAuth } from "../../context/AuthContext";
import { formatCurrency, TEAL, useOperation } from "../../utils";
import { MenuItemSkeleton } from "../../components/Skeleton";

type Restaurant = { id: string; name: string; approval_status: string; onboarding_status: string };
type MenuItem = { menu_item_id: string; menu_item_name: string; price_paise: number; is_veg: boolean | null; cuisine_type: string | null; description: string | null };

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

  const [itemName, setItemName] = useState("");
  const [priceRupees, setPriceRupees] = useState("");
  const [description, setDescription] = useState("");
  const [isVeg, setIsVeg] = useState<boolean | null>(null);
  const [cuisineType, setCuisineType] = useState("");

  const load = useCallback(async () => {
    const restaurants = await run("Loading restaurant", () => api.myRestaurants(token));
    if (!restaurants || restaurants.length === 0) return;
    const r = restaurants[0];
    setRestaurant(r);
    const results = await run("Loading menu", () =>
      api.searchRestaurants(token, { q: "" })
    );
    if (results) {
      const filtered = results.filter(i => i.restaurant_id === r.id);
      setMenuItems(filtered as unknown as MenuItem[]);
    }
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

  async function handleImport() {
    if (!restaurant) return;
    await run("Importing items", async () => {
      await api.importMenuItems(token, restaurant.id, SAMPLE_ITEMS);
      await load();
    });
  }

  function renderMenuItem(item: MenuItem, index: number) {
    return (
      <View key={item.menu_item_id ?? index} style={styles.menuCard}>
        <View style={styles.menuRow}>
          <View style={[styles.vegDot, { backgroundColor: item.is_veg ? "#22c55e" : "#ef4444" }]} />
          <Text style={styles.menuName} numberOfLines={1}>{item.menu_item_name}</Text>
          <Text style={styles.menuPrice}>{formatCurrency(item.price_paise)}</Text>
        </View>
        {(item.cuisine_type || item.description) && (
          <Text style={styles.menuMeta} numberOfLines={1}>
            {[item.cuisine_type, item.description].filter(Boolean).join(" · ")}
          </Text>
        )}
      </View>
    );
  }

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#E23744" />}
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

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#0f0f0f" },
  content: { padding: 16, paddingBottom: 40 },
  heading: { color: "#fff", fontSize: 20, fontWeight: "800", marginBottom: 16 },
  toggleBtn: {
    backgroundColor: "#1a1a1a",
    borderRadius: 8,
    paddingVertical: 12,
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#2a2a2a",
    marginBottom: 12,
  },
  toggleBtnText: { color: TEAL, fontWeight: "700", fontSize: 14 },
  formCard: {
    backgroundColor: "#1a1a1a",
    borderRadius: 12,
    padding: 16,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: "#2a2a2a",
  },
  label: { color: "#aaa", fontSize: 13, marginBottom: 6 },
  input: {
    backgroundColor: "#111",
    color: "#fff",
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    borderWidth: 1,
    borderColor: "#2a2a2a",
    marginBottom: 12,
  },
  chipRow: { flexDirection: "row", gap: 8, marginBottom: 14 },
  chip: { borderRadius: 20, paddingHorizontal: 14, paddingVertical: 7, borderWidth: 1, borderColor: "#444" },
  chipActive: { backgroundColor: TEAL, borderColor: TEAL },
  chipText: { color: "#aaa", fontSize: 13 },
  chipTextActive: { color: "#fff", fontWeight: "600" },
  submitBtn: { backgroundColor: "#E23744", borderRadius: 8, paddingVertical: 12, alignItems: "center" },
  submitBtnText: { color: "#fff", fontWeight: "700", fontSize: 14 },
  sectionRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 10 },
  sectionLabel: { color: "#888", fontSize: 12, fontWeight: "600", textTransform: "uppercase", letterSpacing: 1 },
  importBtn: { color: TEAL, fontSize: 13, fontWeight: "600" },
  menuCard: {
    backgroundColor: "#1a1a1a",
    borderRadius: 10,
    padding: 12,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: "#2a2a2a",
  },
  menuRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  vegDot: { width: 10, height: 10, borderRadius: 5 },
  menuName: { flex: 1, color: "#fff", fontSize: 14, fontWeight: "600" },
  menuPrice: { color: "#E23744", fontSize: 14, fontWeight: "700" },
  menuMeta: { color: "#666", fontSize: 12, marginTop: 3, marginLeft: 18 },
  empty: { color: "#555", fontSize: 14, textAlign: "center", marginVertical: 24 },
});
