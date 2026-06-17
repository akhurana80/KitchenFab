import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated, Dimensions, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { MenuItem, MenuOptionApi, MenuOptionGroupApi } from '../api';
import { useCart, CartModifier } from '../context/CartContext';
import { colors, fontWeights, radius, shadows, spacing, typography } from '../theme';
import { PressableScale } from './ui';
import { lightImpact, selectionTap } from '../utils/haptics';

function fmt(paise: number) {
  return `₹${Math.round(paise / 100)}`;
}

const QUICK_NOTES = ['No onion or garlic', 'No chilli', 'Less spicy', 'Extra spicy'];

type Props = {
  visible: boolean;
  item: MenuItem | null;
  onClose: () => void;
};

export function ItemCustomizationSheet({ visible, item, onClose }: Props) {
  const { addCustomLine } = useCart();
  const slide = useRef(new Animated.Value(800)).current;

  const variants = item?.variants ?? [];
  const groups = useMemo(
    () => [...(item?.optionGroups ?? [])].sort((a, b) => a.sortOrder - b.sortOrder),
    [item]
  );

  const [variantId, setVariantId] = useState<string>('');
  const [selected, setSelected] = useState<Record<string, string[]>>({});
  const [note, setNote] = useState('');
  const [qty, setQty] = useState(1);

  // Initialise defaults whenever a new item opens.
  useEffect(() => {
    if (!item) return;
    const defV = variants.find(v => v.isDefault) ?? variants[0];
    setVariantId(defV?.id ?? '');
    const init: Record<string, string[]> = {};
    for (const g of groups) {
      const defaults = g.options.filter(o => o.isDefault).slice(0, g.maxSelect).map(o => o.id);
      init[g.id] = defaults;
    }
    setSelected(init);
    setNote('');
    setQty(1);
  }, [item]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    Animated.timing(slide, { toValue: visible ? 0 : 800, duration: 220, useNativeDriver: true }).start();
  }, [visible, slide]);

  function optionDelta(opt: MenuOptionApi): number {
    return opt.pricesByVariant[variantId] ?? opt.priceDeltaPaise;
  }

  function toggle(group: MenuOptionGroupApi, opt: MenuOptionApi) {
    selectionTap();
    setSelected(prev => {
      const cur = prev[group.id] ?? [];
      if (group.maxSelect === 1) {
        return { ...prev, [group.id]: [opt.id] };
      }
      if (cur.includes(opt.id)) {
        return { ...prev, [group.id]: cur.filter(id => id !== opt.id) };
      }
      if (cur.length >= group.maxSelect) return prev; // cap reached
      return { ...prev, [group.id]: [...cur, opt.id] };
    });
  }

  const basePaise = useMemo(() => {
    const v = variants.find(x => x.id === variantId);
    return v ? v.basePricePaise : (item?.price_paise ?? 0);
  }, [variantId, item, variants]);

  const addonsPaise = useMemo(() => {
    let sum = 0;
    for (const g of groups) {
      for (const id of selected[g.id] ?? []) {
        const o = g.options.find(x => x.id === id);
        if (o) sum += optionDelta(o);
      }
    }
    return sum;
  }, [selected, groups, variantId]); // eslint-disable-line react-hooks/exhaustive-deps

  const unitPaise = basePaise + addonsPaise;

  // Required groups must have at least minSelect (>=1 when required).
  const missingRequired = groups.filter(g => {
    const need = g.isRequired ? Math.max(1, g.minSelect) : g.minSelect;
    return (selected[g.id] ?? []).length < need;
  });
  const canAdd = missingRequired.length === 0 && (variants.length === 0 || !!variantId);

  function handleAdd() {
    if (!item || !canAdd) return;
    const v = variants.find(x => x.id === variantId);
    const modifiers: CartModifier[] = [];
    for (const g of groups) {
      for (const id of selected[g.id] ?? []) {
        const o = g.options.find(x => x.id === id);
        if (o) modifiers.push({ name: `${g.name}: ${o.name}`, pricePaise: optionDelta(o) });
      }
    }
    if (note.trim()) modifiers.push({ name: `Note: ${note.trim()}`, pricePaise: 0 });
    const optionIds = groups.flatMap(g => selected[g.id] ?? []);
    const name = v ? `${item.menu_item_name} (${v.name})` : item.menu_item_name;
    for (let i = 0; i < qty; i++) {
      addCustomLine({
        menuItemId: item.menu_item_id,
        name,
        pricePaise: basePaise,
        modifiers,
        restaurantId: item.restaurant_id,
        restaurantName: item.restaurant_name,
        isVeg: item.is_veg,
        photoUrl: item.photo_url,
        variantId: variantId || undefined,
        optionIds,
      });
    }
    lightImpact();
    onClose();
  }

  if (!item) return null;

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} />
      <Animated.View style={[styles.sheet, { transform: [{ translateY: slide }] }]}>
        <View style={styles.header}>
          <Text style={styles.title} numberOfLines={1}>{item.menu_item_name}</Text>
          <PressableScale onPress={onClose} scaleTo={0.9} haptic style={styles.closeBtn}>
            <Ionicons name="close" size={20} color={colors.text} />
          </PressableScale>
        </View>

        <ScrollView style={styles.body} contentContainerStyle={{ paddingBottom: spacing.lg }}>
          {/* Size variants */}
          {variants.length > 0 && (
            <View style={styles.group}>
              <Text style={styles.groupTitle}>Size</Text>
              <Text style={styles.groupSub}>Required · select 1</Text>
              {[...variants].sort((a, b) => a.sortOrder - b.sortOrder).map(v => (
                <Pressable key={v.id} style={styles.optRow} onPress={() => { selectionTap(); setVariantId(v.id); }}>
                  <View style={styles.optLeft}>
                    <View style={[styles.radio, variantId === v.id && styles.radioOn]}>
                      {variantId === v.id && <View style={styles.radioDot} />}
                    </View>
                    <Text style={styles.optName}>{v.name}</Text>
                  </View>
                  <Text style={styles.optPrice}>{fmt(v.basePricePaise)}</Text>
                </Pressable>
              ))}
            </View>
          )}

          {/* Option groups */}
          {groups.map(g => {
            const single = g.maxSelect === 1;
            const chosen = selected[g.id] ?? [];
            return (
              <View key={g.id} style={styles.group}>
                <Text style={styles.groupTitle}>{g.name}</Text>
                <Text style={styles.groupSub}>
                  {g.isRequired ? 'Required · ' : ''}
                  {single ? 'select 1' : `select up to ${g.maxSelect}`}
                </Text>
                {g.options.map(o => {
                  const on = chosen.includes(o.id);
                  const delta = optionDelta(o);
                  return (
                    <Pressable key={o.id} style={styles.optRow} onPress={() => toggle(g, o)}>
                      <View style={styles.optLeft}>
                        {o.isVeg != null && (
                          <View style={[styles.vegDot, { borderColor: o.isVeg ? colors.success : colors.error }]}>
                            <View style={[styles.vegInner, { backgroundColor: o.isVeg ? colors.success : colors.error }]} />
                          </View>
                        )}
                        {single ? (
                          <View style={[styles.radio, on && styles.radioOn]}>{on && <View style={styles.radioDot} />}</View>
                        ) : (
                          <View style={[styles.check, on && styles.checkOn]}>{on && <Ionicons name="checkmark" size={13} color="#fff" />}</View>
                        )}
                        <Text style={styles.optName}>{o.name}</Text>
                        {o.isMostOrdered && <Text style={styles.mostBadge}>Most Ordered</Text>}
                      </View>
                      <Text style={styles.optPrice}>{delta > 0 ? `+${fmt(delta)}` : delta < 0 ? fmt(delta) : ''}</Text>
                    </Pressable>
                  );
                })}
              </View>
            );
          })}

          {/* Cooking request */}
          <View style={styles.group}>
            <Text style={styles.groupTitle}>Add a cooking request (optional)</Text>
            <TextInput
              style={styles.noteInput}
              value={note}
              onChangeText={setNote}
              placeholder="e.g. Don't make it too spicy"
              placeholderTextColor={colors.textMuted}
              maxLength={100}
              multiline
            />
            <View style={styles.chips}>
              {QUICK_NOTES.map(n => (
                <Pressable key={n} style={styles.chip} onPress={() => { selectionTap(); setNote(n); }}>
                  <Text style={styles.chipText}>{n}</Text>
                </Pressable>
              ))}
            </View>
          </View>
        </ScrollView>

        {/* Footer */}
        <View style={styles.footer}>
          <View style={styles.qtyCtrl}>
            <PressableScale style={styles.qtyBtn} scaleTo={0.9} haptic onPress={() => setQty(q => Math.max(1, q - 1))}>
              <Text style={styles.qtyBtnText}>−</Text>
            </PressableScale>
            <Text style={styles.qtyCount}>{qty}</Text>
            <PressableScale style={styles.qtyBtn} scaleTo={0.9} haptic onPress={() => setQty(q => q + 1)}>
              <Text style={styles.qtyBtnText}>+</Text>
            </PressableScale>
          </View>
          <PressableScale
            style={[styles.addBtn, !canAdd && styles.addBtnDisabled]}
            scaleTo={0.96}
            haptic
            onPress={handleAdd}
          >
            <Text style={styles.addBtnText}>
              {canAdd ? `Add item · ${fmt(unitPaise * qty)}` : `Select ${missingRequired[0]?.name ?? 'options'}`}
            </Text>
          </PressableScale>
        </View>
      </Animated.View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.45)' },
  sheet: {
    position: 'absolute', left: 0, right: 0, bottom: 0,
    maxHeight: '88%',
    backgroundColor: colors.bg,
    borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl,
    ...shadows.lg,
  },
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: spacing.lg, paddingVertical: spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border,
  },
  title: { ...typography.xl, color: colors.text, flex: 1, marginRight: spacing.sm },
  closeBtn: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface },
  body: { paddingHorizontal: spacing.lg, maxHeight: Math.round(Dimensions.get('window').height * 0.62) },
  group: { paddingVertical: spacing.md, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  groupTitle: { ...typography.base, color: colors.text, fontWeight: fontWeights.bold },
  groupSub: { ...typography.sm, color: colors.textMuted, marginBottom: spacing.xs },
  optRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: spacing.sm },
  optLeft: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flex: 1 },
  optName: { ...typography.base, color: colors.text, flexShrink: 1 },
  optPrice: { ...typography.base, color: colors.textMuted, marginLeft: spacing.sm },
  radio: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' },
  radioOn: { borderColor: colors.primary },
  radioDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.primary },
  check: { width: 20, height: 20, borderRadius: 5, borderWidth: 2, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' },
  checkOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  vegDot: { width: 14, height: 14, borderRadius: 3, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  vegInner: { width: 6, height: 6, borderRadius: 3 },
  mostBadge: { ...typography.sm, color: colors.primary, fontWeight: fontWeights.bold },
  noteInput: {
    ...typography.base, color: colors.text, minHeight: 56, borderWidth: 1, borderColor: colors.border,
    borderRadius: radius.md, padding: spacing.sm, textAlignVertical: 'top', marginTop: spacing.xs,
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs, marginTop: spacing.sm },
  chip: { paddingHorizontal: spacing.sm, paddingVertical: 6, borderRadius: 999, borderWidth: 1, borderColor: colors.border },
  chipText: { ...typography.sm, color: colors.text },
  footer: {
    flexDirection: 'row', alignItems: 'center', gap: spacing.md,
    paddingHorizontal: spacing.lg, paddingTop: spacing.md, paddingBottom: spacing.xl,
    borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border,
  },
  qtyCtrl: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, paddingHorizontal: spacing.xs },
  qtyBtn: { width: 34, height: 38, alignItems: 'center', justifyContent: 'center' },
  qtyBtnText: { ...typography.xl, color: colors.primary },
  qtyCount: { ...typography.base, color: colors.text, fontWeight: fontWeights.bold, minWidth: 18, textAlign: 'center' },
  addBtn: { flex: 1, backgroundColor: colors.primary, borderRadius: radius.md, paddingVertical: spacing.md, alignItems: 'center' },
  addBtnDisabled: { backgroundColor: colors.textMuted },
  addBtnText: { ...typography.base, color: '#fff', fontWeight: fontWeights.bold },
});
