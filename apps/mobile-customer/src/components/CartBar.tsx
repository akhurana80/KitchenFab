import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, radius, spacing } from '../theme';
import { useCart } from '../context/CartContext';

function formatCurrency(paise: number) {
  return `₹${Math.round(paise / 100)}`;
}

type Props = {
  onPress: () => void;
};

export function CartBar({ onPress }: Props) {
  const { totalItems, totalPaise, restaurantName } = useCart();
  const { bottom } = useSafeAreaInsets();

  if (totalItems === 0) return null;

  return (
    <Pressable
      style={[styles.bar, { marginBottom: Math.max(spacing.md, bottom) }]}
      onPress={onPress}
    >
      <View style={styles.left}>
        <View style={styles.badge}>
          <Text style={styles.badgeText}>{totalItems}</Text>
        </View>
        <View>
          <Text style={styles.label}>View Cart</Text>
          <Text style={styles.sub} numberOfLines={1}>{restaurantName}</Text>
        </View>
      </View>
      <Text style={styles.total}>{formatCurrency(totalPaise)}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  bar: {
    backgroundColor: colors.primary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.md,
    marginHorizontal: spacing.lg,
    borderRadius: radius.lg,
    shadowColor: colors.primary,
    shadowOpacity: 0.4,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
  left: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  badge: {
    backgroundColor: 'rgba(255,255,255,0.25)',
    borderRadius: radius.sm,
    width: 28,
    height: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { color: '#fff', fontWeight: '800', fontSize: 13 },
  label: { color: '#fff', fontWeight: '800', fontSize: 15 },
  sub: { color: 'rgba(255,255,255,0.8)', fontSize: 12, maxWidth: 180 },
  total: { color: '#fff', fontWeight: '900', fontSize: 16 },
});
