import React from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, fontWeights, letterSpacing, radius, shadows, spacing, typography } from '../theme';
import { PressableScale } from './ui';
import { useCart } from '../context/CartContext';

function formatCurrency(paise: number) {
  return `₹${Math.round(paise / 100)}`;
}

type Props = {
  onPress: () => void;
};

const MAX_THUMBS = 3;

export function CartBar({ onPress }: Props) {
  const { items, totalItems, totalPaise, restaurantName } = useCart();
  const { bottom } = useSafeAreaInsets();

  if (totalItems === 0) return null;

  // Distinct dish photos, most-recently-added first, capped for the stack.
  const thumbs = [...items].reverse()
    .filter(l => !!l.photoUrl)
    .filter((l, i, arr) => arr.findIndex(x => x.menuItemId === l.menuItemId) === i)
    .slice(0, MAX_THUMBS);

  return (
    <PressableScale
      scaleTo={0.97}
      haptic
      style={[styles.bar, { marginBottom: Math.max(spacing.md, bottom) }]}
      onPress={onPress}
    >
      <View style={styles.left}>
        {thumbs.length > 0 ? (
          <View style={styles.thumbStack}>
            {thumbs.map((l, i) => (
              <Image
                key={l.lineKey}
                source={{ uri: l.photoUrl }}
                style={[styles.thumb, { marginLeft: i === 0 ? 0 : -14, zIndex: MAX_THUMBS - i }]}
              />
            ))}
          </View>
        ) : (
          <View style={styles.badge}>
            <Text style={styles.badgeText}>{totalItems}</Text>
          </View>
        )}
        <View>
          <Text style={styles.label}>{totalItems} item{totalItems === 1 ? '' : 's'} · View Cart</Text>
          <Text style={styles.sub} numberOfLines={1}>{restaurantName}</Text>
        </View>
      </View>
      <Text style={styles.total}>{formatCurrency(totalPaise)}</Text>
    </PressableScale>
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
    ...shadows.glow,
  },
  left: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  thumbStack: { flexDirection: 'row', alignItems: 'center' },
  thumb: {
    width: 28,
    height: 28,
    borderRadius: radius.sm,
    borderWidth: 1.5,
    borderColor: colors.primary,
    backgroundColor: colors.surface,
  },
  badge: {
    backgroundColor: 'rgba(0,0,0,0.18)',
    borderRadius: radius.sm,
    width: 28,
    height: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: {
    color: colors.onPrimary,
    fontWeight: fontWeights.heavy,
    fontSize: 13,
  },
  label: {
    color: colors.onPrimary,
    fontWeight: fontWeights.heavy,
    fontSize: 15,
    letterSpacing: letterSpacing.snug,
  },
  sub: {
    ...typography.xs,
    color: 'rgba(0,0,0,0.6)',
    fontWeight: fontWeights.semibold,
    maxWidth: 180,
  },
  total: {
    color: colors.onPrimary,
    fontWeight: fontWeights.black,
    fontSize: 16,
    letterSpacing: letterSpacing.snug,
  },
});
