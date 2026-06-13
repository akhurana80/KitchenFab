import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors, fontWeights, modeMeta, spacing, typography, OrderMode } from '../theme';
import { Card } from './ui';

const MODES: OrderMode[] = ['delivery', 'pickup', 'dine_in', 'quick_dine_in'];

/**
 * Rewards unification strip — one points balance across every eating mode.
 * "Earn here, spend anywhere" with the 4 mode icons in their identity colors.
 */
export function EarnAnywhereStrip() {
  return (
    <Card elevation="sm" style={s.card}>
      <View style={s.textBlock}>
        <Text style={s.title}>Earn here, spend anywhere</Text>
        <Text style={s.sub}>One balance across delivery, pickup & dine-in</Text>
      </View>
      <View style={s.iconsRow}>
        {MODES.map(m => (
          <View key={m} style={[s.iconWrap, { backgroundColor: modeMeta[m].faded }]}>
            <Ionicons name={modeMeta[m].icon} size={14} color={modeMeta[m].color} />
          </View>
        ))}
      </View>
    </Card>
  );
}

const s = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  textBlock: { flex: 1, gap: 2 },
  title: { fontSize: 14, fontWeight: fontWeights.heavy, color: colors.text },
  sub: { ...typography.xs, color: colors.textSub },
  iconsRow: { flexDirection: 'row', gap: spacing.xs },
  iconWrap: {
    width: 28, height: 28, borderRadius: 14,
    alignItems: 'center', justifyContent: 'center',
  },
});
