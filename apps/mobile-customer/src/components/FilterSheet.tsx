import React, { useEffect, useRef, useState } from 'react';
import { Animated, Dimensions, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors, fontWeights, radius, shadows, spacing, typography } from '../theme';
import { PressableScale } from './ui';
import { selectionTap } from '../utils/haptics';

export type PriceBucket = 'under450' | '450to600' | 'above600';

export type DishFilters = {
  priceBucket: PriceBucket | null;
  dietary: string | null;   // veg | jain | vegan | healthy | non_veg
  size: string | null;
  crust: string | null;
  style: string | null;
  toppings: string[];
};

export const EMPTY_FILTERS: DishFilters = {
  priceBucket: null, dietary: null, size: null, crust: null, style: null, toppings: [],
};

export function activeFilterCount(f: DishFilters): number {
  return (f.priceBucket ? 1 : 0) + (f.dietary ? 1 : 0) + (f.size ? 1 : 0) +
    (f.crust ? 1 : 0) + (f.style ? 1 : 0) + f.toppings.length;
}

// Map a price bucket to {min,max} paise for the search query.
export function priceBucketToRange(b: PriceBucket | null): { minPricePaise?: number; maxPricePaise?: number } {
  if (b === 'under450') return { maxPricePaise: 45000 };
  if (b === '450to600') return { minPricePaise: 45000, maxPricePaise: 60000 };
  if (b === 'above600') return { minPricePaise: 60000 };
  return {};
}

const PRICE_OPTS: { key: PriceBucket; label: string }[] = [
  { key: 'under450', label: 'Under ₹450' },
  { key: '450to600', label: '₹450–₹600' },
  { key: 'above600', label: 'Above ₹600' },
];
const DIETARY = ['veg', 'jain', 'vegan', 'healthy', 'non_veg'];
const DIETARY_LABEL: Record<string, string> = { veg: 'Veg', jain: 'Jain', vegan: 'Vegan', healthy: 'Healthy', non_veg: 'Non-Veg' };
const SIZES = ['Regular', 'Medium', 'Large', 'Extra Large'];
const CRUSTS = ['Thin Crust', 'Cheese Burst', 'Whole Wheat', 'Pan', 'Sourdough', 'Stuffed'];
const STYLES = ['Margherita', 'Farmhouse', 'Garden', 'Four Cheese', 'Marinara'];
const TOPPINGS = ['Paneer', 'Onion', 'Corn', 'Capsicum', 'Tomato', 'Jalapenos', 'Mushroom', 'Olives'];

// Lightweight facet icons (asset-free) — a thumbnail-style cue per chip.
const ICONS: Record<string, string> = {
  veg: '🟢', jain: '🌿', vegan: '🌱', healthy: '🥗', non_veg: '🔴',
  Regular: '🍕', Medium: '🍕', Large: '🍕', 'Extra Large': '🍕',
  'Thin Crust': '🍕', 'Cheese Burst': '🧀', 'Whole Wheat': '🌾', Pan: '🥘', Sourdough: '🍞', Stuffed: '🫓',
  Margherita: '🍃', Farmhouse: '🏡', Garden: '🥬', 'Four Cheese': '🧀', Marinara: '🍅',
  Paneer: '🧀', Onion: '🧅', Corn: '🌽', Capsicum: '🫑', Tomato: '🍅', Jalapenos: '🌶️', Mushroom: '🍄', Olives: '🫒',
};

type Props = {
  visible: boolean;
  initial: DishFilters;
  onApply: (f: DishFilters) => void;
  onClose: () => void;
};

export function FilterSheet({ visible, initial, onApply, onClose }: Props) {
  const slide = useRef(new Animated.Value(800)).current;
  const [f, setF] = useState<DishFilters>(initial);

  useEffect(() => { if (visible) setF(initial); }, [visible, initial]);
  useEffect(() => {
    Animated.timing(slide, { toValue: visible ? 0 : 800, duration: 220, useNativeDriver: true }).start();
  }, [visible, slide]);

  function single<K extends keyof DishFilters>(key: K, val: string) {
    selectionTap();
    setF(prev => ({ ...prev, [key]: prev[key] === val ? null : val }));
  }
  function toggleTopping(t: string) {
    selectionTap();
    setF(prev => ({ ...prev, toppings: prev.toppings.includes(t) ? prev.toppings.filter(x => x !== t) : [...prev.toppings, t] }));
  }

  function Chips({ opts, selected, onPick, labels }: { opts: string[]; selected: string | string[] | null; onPick: (v: string) => void; labels?: Record<string, string> }) {
    const isOn = (v: string) => Array.isArray(selected) ? selected.includes(v) : selected === v;
    return (
      <View style={styles.chipRow}>
        {opts.map(o => (
          <Pressable key={o} onPress={() => onPick(o)} style={[styles.chip, isOn(o) && styles.chipOn]}>
            <Text style={[styles.chipText, isOn(o) && styles.chipTextOn]}>
              {ICONS[o] ? `${ICONS[o]}  ` : ''}{labels?.[o] ?? o}
            </Text>
          </Pressable>
        ))}
      </View>
    );
  }

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} />
      <Animated.View style={[styles.sheet, { transform: [{ translateY: slide }] }]}>
        <View style={styles.header}>
          <Text style={styles.title}>Filters & sorting</Text>
          <Pressable onPress={() => setF(EMPTY_FILTERS)}><Text style={styles.clear}>Clear All</Text></Pressable>
        </View>

        <ScrollView style={styles.body} contentContainerStyle={{ paddingBottom: spacing.lg }}>
          <Text style={styles.section}>Dish Price</Text>
          <Chips opts={PRICE_OPTS.map(p => p.key)} selected={f.priceBucket}
            onPick={v => single('priceBucket', v)}
            labels={Object.fromEntries(PRICE_OPTS.map(p => [p.key, p.label]))} />

          <Text style={styles.section}>Dietary Preference</Text>
          <Chips opts={DIETARY} selected={f.dietary} onPick={v => single('dietary', v)} labels={DIETARY_LABEL} />

          <Text style={styles.section}>Size</Text>
          <Chips opts={SIZES} selected={f.size} onPick={v => single('size', v)} />

          <Text style={styles.section}>Crust</Text>
          <Chips opts={CRUSTS} selected={f.crust} onPick={v => single('crust', v)} />

          <Text style={styles.section}>Style</Text>
          <Chips opts={STYLES} selected={f.style} onPick={v => single('style', v)} />

          <Text style={styles.section}>Toppings</Text>
          <Chips opts={TOPPINGS} selected={f.toppings} onPick={toggleTopping} />
        </ScrollView>

        <View style={styles.footer}>
          <PressableScale style={styles.cancelBtn} scaleTo={0.96} haptic onPress={onClose}>
            <Text style={styles.cancelText}>Close</Text>
          </PressableScale>
          <PressableScale style={styles.applyBtn} scaleTo={0.96} haptic onPress={() => { onApply(f); onClose(); }}>
            <Text style={styles.applyText}>Show results</Text>
          </PressableScale>
        </View>
      </Animated.View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.45)' },
  sheet: { position: 'absolute', left: 0, right: 0, bottom: 0, maxHeight: '85%', backgroundColor: colors.bg, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, ...shadows.lg },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: spacing.lg, paddingVertical: spacing.md, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  title: { ...typography.xl, fontWeight: fontWeights.bold, color: colors.text },
  clear: { ...typography.sm, color: colors.primary, fontWeight: fontWeights.bold },
  body: { paddingHorizontal: spacing.lg, maxHeight: Math.round(Dimensions.get('window').height * 0.62) },
  section: { ...typography.base, fontWeight: fontWeights.bold, color: colors.text, marginTop: spacing.md, marginBottom: spacing.xs },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  chip: { paddingHorizontal: spacing.md, paddingVertical: 8, borderRadius: 999, borderWidth: 1, borderColor: colors.border },
  chipOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { ...typography.sm, color: colors.text },
  chipTextOn: { color: '#fff', fontWeight: fontWeights.bold },
  footer: { flexDirection: 'row', gap: spacing.md, paddingHorizontal: spacing.lg, paddingTop: spacing.md, paddingBottom: spacing.xl, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  cancelBtn: { flex: 1, paddingVertical: spacing.md, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, alignItems: 'center' },
  cancelText: { ...typography.base, color: colors.text, fontWeight: fontWeights.bold },
  applyBtn: { flex: 2, paddingVertical: spacing.md, borderRadius: radius.md, backgroundColor: colors.primary, alignItems: 'center' },
  applyText: { ...typography.base, color: '#fff', fontWeight: fontWeights.bold },
});
