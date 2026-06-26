import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Alert,
  Animated,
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
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { api } from "../../api";
import { useAuth } from "../../context/AuthContext";
import { formatCurrency, useOperation } from "../../utils";
import { MenuItemSkeleton } from "../../components/Skeleton";
import { colors, radius, alpha, type as t } from "../../theme";
import { Button, Card, EmptyState, FadeSlideIn, FoodImage, PressableScale, SectionLabel } from "../../components/ui";
import { haptics } from "../../utils/haptics";

const BG     = colors.bg;
const BORDER = colors.borderLight;
const TEXT   = colors.text;
const TEXT2  = colors.sub;
const TEXT3  = colors.muted;
const RED    = colors.brand;
const GREEN  = colors.success;
const AMBER  = colors.warning;
const TEAL   = colors.teal;
const NONVEG = colors.danger;

type Restaurant = { id: string; name: string; approval_status: string; onboarding_status: string };
type MenuItem = { id: string; name: string; description: string | null; price_paise: number; is_veg: boolean | null; is_available: boolean; cuisine_type?: string | null; photo_url?: string | null };

const SAMPLE_ITEMS = [
  { name: "Paneer Butter Masala", pricePaise: 28000, isVeg: true, cuisineType: "North Indian", description: "Creamy tomato-based paneer curry" },
  { name: "Chicken Biryani", pricePaise: 35000, isVeg: false, cuisineType: "Mughlai", description: "Aromatic basmati rice with spiced chicken" },
  { name: "Masala Dosa", pricePaise: 18000, isVeg: true, cuisineType: "South Indian", description: "Crispy crepe with spiced potato filling" },
];

/** Pill toggle with a spring-sliding knob — the premium availability switch. */
function AvailabilityToggle({ on, onToggle }: { on: boolean; onToggle: () => void }) {
  const anim = useRef(new Animated.Value(on ? 1 : 0)).current;
  useEffect(() => {
    Animated.spring(anim, { toValue: on ? 1 : 0, useNativeDriver: true, speed: 18, bounciness: 5 }).start();
  }, [on, anim]);
  const translateX = anim.interpolate({ inputRange: [0, 1], outputRange: [2, 18] });
  const color = on ? GREEN : NONVEG;
  return (
    <PressableScale haptic="selection" scaleTo={0.94} onPress={onToggle} style={styles.availToggle} hitSlop={8}>
      <View style={[styles.toggleTrack, { backgroundColor: alpha(color, on ? "33" : "1E"), borderColor: alpha(color, "55") }]}>
        <Animated.View style={[styles.toggleKnob, { backgroundColor: color, transform: [{ translateX }] }]} />
      </View>
      <Text style={[styles.availText, { color }]}>{on ? "Available" : "Unavailable"}</Text>
    </PressableScale>
  );
}

/** Backdrop fade + sheet slide-up entrance for the edit modal. */
function SheetContainer({ onClose, children }: { onClose: () => void; children: React.ReactNode }) {
  const progress = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(progress, { toValue: 1, duration: 280, useNativeDriver: true }).start();
  }, [progress]);
  const translateY = progress.interpolate({ inputRange: [0, 1], outputRange: [480, 0] });
  return (
    <Animated.View style={[styles.backdrop, { opacity: progress }]}>
      <Pressable style={{ flex: 1 }} onPress={onClose} />
      <Animated.View style={[styles.editSheet, { transform: [{ translateY }] }]}>
        {children}
      </Animated.View>
    </Animated.View>
  );
}

export function RestaurantMenuScreen() {
  const insets = useSafeAreaInsets();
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

  // Existing categories on this menu — tappable suggestions so categories stay
  // consistent (keeps the OG app's menu sections tidy).
  const categories = useMemo(
    () => Array.from(new Set(menuItems.map(i => i.cuisine_type).filter((c): c is string => !!c && c.trim().length > 0)))
      .sort((a, b) => a.localeCompare(b)),
    [menuItems]
  );
  const renderCategoryChips = (value: string, onPick: (v: string) => void) => {
    if (categories.length === 0) return null;
    return (
      <View style={styles.catChips}>
        {categories.map(c => {
          const active = value.trim().toLowerCase() === c.toLowerCase();
          return (
            <Pressable key={c} onPress={() => onPick(c)} style={[styles.catChip, active && styles.catChipActive]}>
              <Text style={[styles.catChipText, active && styles.catChipTextActive]}>{c}</Text>
            </Pressable>
          );
        })}
      </View>
    );
  };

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
      haptics.success();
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
      haptics.success();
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
            haptics.error();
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
    const vegColor = item.is_veg === false ? NONVEG : item.is_veg ? GREEN : colors.muted;
    return (
      <FadeSlideIn key={item.id ?? index} index={index}>
        <PressableScale haptic="light" scaleTo={0.98} onPress={() => openEdit(item)}>
          <Card unpadded style={[styles.menuCard, unavailable && { opacity: 0.75 }]}>
            <View style={styles.menuCardRow}>
              {/* Refined diet accent strip — rounded, inset, with soft tinted halo */}
              <View style={[styles.vegStripHalo, { backgroundColor: alpha(vegColor, "14") }]}>
                <View style={[styles.vegStrip, { backgroundColor: vegColor }]} />
              </View>

              {item.photo_url ? (
                <FoodImage uri={item.photo_url} size={44} borderRadius={radius.md} style={styles.menuThumb} />
              ) : null}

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
                <AvailabilityToggle on={item.is_available} onToggle={() => handleToggleAvailable(item)} />
              </View>
            </View>
          </Card>
        </PressableScale>
      </FadeSlideIn>
    );
  }

  return (
    <>
      {/* Edit item modal — animated slide-up + backdrop fade */}
      <Modal visible={!!editItem} transparent animationType="none" onRequestClose={() => setEditItem(null)}>
        <SheetContainer onClose={() => setEditItem(null)}>
          <View style={styles.sheetHandle} />
          <View style={styles.sheetHeader}>
            <Text style={styles.sheetTitle}>Edit Item</Text>
            <Pressable onPress={() => { haptics.light(); setEditItem(null); }} hitSlop={16}>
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

            <Text style={styles.label}>Category</Text>
            <TextInput
              style={styles.input}
              value={editCuisine}
              onChangeText={setEditCuisine}
              placeholderTextColor={TEXT3}
              placeholder="e.g. Starters, Main Course, Breads"
            />
            {renderCategoryChips(editCuisine, setEditCuisine)}

            <Text style={styles.label}>Veg / Non-Veg</Text>
            <View style={styles.chipRow}>
              {([null, true, false] as (boolean | null)[]).map(v => (
                <PressableScale
                  key={String(v)}
                  haptic="selection"
                  style={[styles.chip, editIsVeg === v && styles.chipActive]}
                  onPress={() => setEditIsVeg(v)}
                >
                  <Text style={[styles.chipText, editIsVeg === v && styles.chipTextActive]}>
                    {v === null ? "Unset" : v ? "Veg" : "Non-Veg"}
                  </Text>
                </PressableScale>
              ))}
            </View>

            <View style={styles.availRow}>
              <Text style={styles.label}>Available on menu</Text>
              <Switch
                value={editAvailable}
                onValueChange={v => { haptics.selection(); setEditAvailable(v); }}
                trackColor={{ false: BORDER, true: TEAL }}
                thumbColor="#fff"
              />
            </View>

            <Button
              title="Save Changes"
              accent={TEAL}
              haptic="medium"
              loading={editSaving}
              onPress={handleSaveEdit}
              style={{ marginBottom: 10 }}
            />

            <Button
              title="Delete Item"
              variant="danger"
              haptic="warning"
              disabled={editSaving}
              onPress={handleDeleteItem}
            />

            <View style={{ height: 32 }} />
          </ScrollView>
        </SheetContainer>
      </Modal>

      <ScrollView
        style={styles.container}
        contentContainerStyle={[styles.content, { paddingTop: insets.top + 8 }]}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={RED} />}
      >
        {loading && !refreshing && menuItems.length === 0 && (
          <View>{Array.from({ length: 4 }).map((_, i) => <MenuItemSkeleton key={i} />)}</View>
        )}

        {restaurant && <Text style={styles.heading}>{restaurant.name}</Text>}

        <Button
          title={formOpen ? "− Hide Form" : "+ Add Menu Item"}
          variant="ghost"
          accent={TEAL}
          haptic="selection"
          onPress={() => setFormOpen(v => !v)}
          style={{ marginBottom: 12 }}
        />

        {formOpen && (
          <Card style={styles.formCard}>
            <Field label="Item Name *" value={itemName} onChangeText={setItemName} placeholder="e.g. Paneer Tikka" maxLength={80} autoCorrect={false} />
            <Field label="Price (₹) *" value={priceRupees} onChangeText={setPriceRupees} placeholder="e.g. 250" keyboardType="decimal-pad" maxLength={7} />
            <Field label="Description" value={description} onChangeText={setDescription} placeholder="Short description" />
            <Field label="Category" value={cuisineType} onChangeText={setCuisineType} placeholder="e.g. Starters, Main Course, Breads" />
            {renderCategoryChips(cuisineType, setCuisineType)}

            <Text style={styles.label}>Veg / Non-Veg</Text>
            <View style={styles.chipRow}>
              {([null, true, false] as (boolean | null)[]).map(v => (
                <PressableScale
                  key={String(v)}
                  haptic="selection"
                  style={[styles.chip, isVeg === v && styles.chipActive]}
                  onPress={() => setIsVeg(v)}
                >
                  <Text style={[styles.chipText, isVeg === v && styles.chipTextActive]}>
                    {v === null ? "Unset" : v ? "Veg" : "Non-Veg"}
                  </Text>
                </PressableScale>
              ))}
            </View>

            <Button title="Add Item" haptic="medium" onPress={handleAddItem} />
          </Card>
        )}

        <View style={styles.sectionRow}>
          <SectionLabel style={{ marginBottom: 0 }}>Menu ({menuItems.length})</SectionLabel>
          <PressableScale haptic="light" onPress={handleImport}>
            <Text style={styles.importBtn}>Import Samples</Text>
          </PressableScale>
        </View>

        {/* Veg / availability filters */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.filterStrip} contentContainerStyle={{ paddingRight: 8 }}>
          {(["all", "veg", "nonveg"] as const).map(f => {
            const active = vegFilter === f;
            const color = f === "veg" ? GREEN : f === "nonveg" ? NONVEG : TEAL;
            const label = f === "all" ? "All Types" : f === "veg" ? "🟢 Veg" : "🔴 Non-Veg";
            return (
              <PressableScale
                key={f}
                haptic="selection"
                style={[styles.filterChip, active && { backgroundColor: alpha(color, "20"), borderColor: color }]}
                onPress={() => setVegFilter(f)}
              >
                <Text style={[styles.filterChipText, active && { color }]}>{label}</Text>
              </PressableScale>
            );
          })}
          <View style={{ width: 12 }} />
          {(["all", "available", "unavailable"] as const).map(f => {
            const active = availFilter === f;
            const color = f === "available" ? GREEN : f === "unavailable" ? NONVEG : TEXT2;
            const label = f === "all" ? "All Status" : f === "available" ? "Available" : "Unavailable";
            return (
              <PressableScale
                key={f}
                haptic="selection"
                style={[styles.filterChip, active && { backgroundColor: alpha(color, "20"), borderColor: color }]}
                onPress={() => setAvailFilter(f)}
              >
                <Text style={[styles.filterChipText, active && { color }]}>{label}</Text>
              </PressableScale>
            );
          })}
        </ScrollView>

        {menuItems.length === 0 && !loading && (
          <EmptyState
            icon="restaurant-outline"
            title="No menu items yet"
            subtitle="Add your first dish or import samples to get started."
          />
        )}
        {filteredItems.length === 0 && menuItems.length > 0 && (
          <EmptyState
            icon="funnel-outline"
            title="No items match the filter"
            subtitle="Try a different type or availability filter."
          />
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
  heading: { ...t.title, fontSize: 20, marginBottom: 16 },
  formCard: { marginBottom: 16 },
  label: { color: TEXT2, fontSize: 13, marginBottom: 6 },
  input: {
    backgroundColor: colors.inset,
    color: TEXT,
    borderRadius: radius.sm,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    borderWidth: 1,
    borderColor: BORDER,
    marginBottom: 12,
  },
  chipRow: { flexDirection: "row", gap: 8, marginBottom: 14 },
  chip: { borderRadius: radius.pill, paddingHorizontal: 14, paddingVertical: 7, borderWidth: 1, borderColor: colors.borderStrong },
  chipActive: { backgroundColor: TEAL, borderColor: TEAL },
  catChips: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 2, marginBottom: 12 },
  catChip: { borderRadius: radius.pill, paddingHorizontal: 12, paddingVertical: 5, borderWidth: 1, borderColor: BORDER },
  catChipActive: { backgroundColor: TEAL, borderColor: TEAL },
  catChipText: { color: TEXT2, fontSize: 12, fontWeight: "600" },
  catChipTextActive: { color: "#fff", fontWeight: "700" },
  chipText: { color: TEXT2, fontSize: 13 },
  chipTextActive: { color: TEXT, fontWeight: "600" },
  sectionRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 12 },
  importBtn: { color: TEAL, fontSize: 13, fontWeight: "600" },

  menuCard: { marginBottom: 8 },
  menuCardRow: { flexDirection: "row" },
  menuThumb: { marginVertical: 12, marginRight: 2 },
  vegStripHalo: {
    width: 12,
    borderTopLeftRadius: radius.xl,
    borderBottomLeftRadius: radius.xl,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 12,
  },
  vegStrip: { width: 4, flex: 1, borderRadius: 2 },
  menuCardInner: { flex: 1, padding: 14, paddingLeft: 10 },
  menuRow: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 5 },
  menuName: { flex: 1, color: TEXT, fontSize: 16, fontWeight: "700", letterSpacing: -0.3 },
  menuNameUnavailable: { textDecorationLine: "line-through", color: TEXT3 },
  menuPrice: { color: AMBER, fontSize: 16, fontWeight: "800", letterSpacing: -0.3, fontVariant: ["tabular-nums"] },
  menuChevron: { color: TEXT3, fontSize: 20 },
  menuMetaText: { color: TEXT2, fontSize: 13, lineHeight: 18, marginBottom: 10 },

  availToggle: { flexDirection: "row", alignItems: "center", gap: 8, alignSelf: "flex-start" },
  toggleTrack: {
    width: 38,
    height: 22,
    borderRadius: 11,
    borderWidth: 1,
    justifyContent: "center",
  },
  toggleKnob: { width: 16, height: 16, borderRadius: 8 },
  availText: { fontSize: 12, fontWeight: "700" },

  filterStrip: { marginBottom: 12 },
  filterChip: {
    borderRadius: radius.pill,
    paddingHorizontal: 12,
    paddingVertical: 6,
    marginRight: 8,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.card,
  },
  filterChipText: { color: TEXT3, fontSize: 12, fontWeight: "600" },

  // Edit modal
  backdrop: { flex: 1, backgroundColor: colors.backdrop, justifyContent: "flex-end" },
  editSheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: radius.sheet,
    borderTopRightRadius: radius.sheet,
    borderWidth: 1,
    borderColor: colors.border,
    paddingTop: 12,
    maxHeight: "90%",
  },
  sheetHandle: { width: 40, height: 4, borderRadius: 2, backgroundColor: colors.borderStrong, alignSelf: "center", marginBottom: 16 },
  sheetHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 20,
    marginBottom: 16,
  },
  sheetTitle: { ...t.heading, fontSize: 18 },
  sheetClose: { color: TEXT2, fontSize: 16 },
  editScroll: { paddingHorizontal: 20 },
  availRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 16 },
});
