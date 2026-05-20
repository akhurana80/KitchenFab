import React, { useEffect, useRef } from 'react';
import { Animated, StyleSheet, View } from 'react-native';
import { colors, radius, spacing } from '../theme';

export function SkeletonBox({ width, height, borderRadius, style }: {
  width?: number | string;
  height: number;
  borderRadius?: number;
  style?: object;
}) {
  const opacity = useRef(new Animated.Value(0.3)).current;

  useEffect(() => {
    const anim = Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, { toValue: 0.7, duration: 800, useNativeDriver: true }),
        Animated.timing(opacity, { toValue: 0.3, duration: 800, useNativeDriver: true }),
      ])
    );
    anim.start();
    return () => anim.stop();
  }, [opacity]);

  return (
    <Animated.View style={[
      { width: width ?? '100%', height, borderRadius: borderRadius ?? radius.sm, backgroundColor: colors.border, opacity },
      style,
    ]} />
  );
}

export function RestaurantCardSkeleton() {
  return (
    <View style={styles.restaurantCard}>
      <View style={styles.cardImageRow}>
        <SkeletonBox width={56} height={56} borderRadius={radius.md} />
        <View style={{ flex: 1, gap: spacing.xs }}>
          <SkeletonBox height={16} width="70%" />
          <SkeletonBox height={13} width="50%" />
          <SkeletonBox height={12} width="40%" />
        </View>
      </View>
    </View>
  );
}

export function MenuItemSkeleton() {
  return (
    <View style={styles.menuItem}>
      <View style={{ flex: 1, gap: spacing.xs }}>
        <SkeletonBox height={15} width="65%" />
        <SkeletonBox height={12} width="80%" />
        <SkeletonBox height={14} width="30%" />
      </View>
      <SkeletonBox width={64} height={32} borderRadius={radius.sm} />
    </View>
  );
}

export function OrderCardSkeleton() {
  return (
    <View style={styles.orderCard}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <View style={{ gap: spacing.xs, flex: 1 }}>
          <SkeletonBox height={15} width="60%" />
          <SkeletonBox height={12} width="40%" />
        </View>
        <View style={{ alignItems: 'flex-end', gap: spacing.xs }}>
          <SkeletonBox height={22} width={80} borderRadius={radius.full} />
          <SkeletonBox height={14} width={60} />
        </View>
      </View>
    </View>
  );
}

export function OfferChipSkeleton() {
  return <SkeletonBox width={110} height={64} borderRadius={radius.md} />;
}

export function OfferBannerSkeleton({ width }: { width: number }) {
  return <SkeletonBox width={width} height={155} borderRadius={radius.xl} />;
}

const styles = StyleSheet.create({
  restaurantCard: {
    backgroundColor: colors.card,
    borderRadius: radius.lg,
    padding: spacing.lg,
    borderWidth: 1,
    borderColor: colors.border,
    gap: spacing.md,
  },
  cardImageRow: { flexDirection: 'row', gap: spacing.md, alignItems: 'center' },
  menuItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    backgroundColor: colors.card,
    borderRadius: radius.md,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  orderCard: {
    backgroundColor: colors.card,
    borderRadius: radius.lg,
    padding: spacing.lg,
    borderWidth: 1,
    borderColor: colors.border,
  },
});
