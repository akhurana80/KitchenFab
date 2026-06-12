import React, { useEffect, useRef, useState } from 'react';
import {
  Animated, FlatList, Modal, Pressable, StyleSheet, Text, View, useWindowDimensions,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors, fontWeights, letterSpacing, radius, shadows, spacing, typography } from '../theme';
import { Button, PressableScale } from './ui';
import { selectionTap } from '../utils/haptics';
import type { Offer } from '../api';

const BANNER_PALETTES = [
  { bg: colors.accentRose, circle: 'rgba(255,255,255,0.14)', emoji: '🍕' },
  { bg: colors.accentEmerald, circle: 'rgba(255,255,255,0.14)', emoji: '🍜' },
  { bg: colors.accentViolet, circle: 'rgba(255,255,255,0.14)', emoji: '🍛' },
  { bg: colors.goldEnd, circle: 'rgba(255,255,255,0.14)', emoji: '🍔' },
  { bg: colors.accentPinkDeep, circle: 'rgba(255,255,255,0.14)', emoji: '🎉' },
  { bg: colors.accentBlue, circle: 'rgba(255,255,255,0.14)', emoji: '🍱' },
] as const;

function formatDiscount(offer: Offer): string {
  return offer.discount_type === 'percentage'
    ? `${offer.discount_value}% OFF`
    : `₹${Math.round(offer.discount_value / 100)} OFF`;
}

/** Carousel dot whose width + tint animate when it becomes active. */
function CarouselDot({ active }: { active: boolean }) {
  const anim = useRef(new Animated.Value(active ? 1 : 0)).current;

  useEffect(() => {
    Animated.timing(anim, {
      toValue: active ? 1 : 0,
      duration: 240,
      useNativeDriver: false, // width is not transformable
    }).start();
  }, [active, anim]);

  return (
    <Animated.View
      style={[
        s.dot,
        {
          width: anim.interpolate({ inputRange: [0, 1], outputRange: [6, 22] }),
          backgroundColor: anim.interpolate({
            inputRange: [0, 1],
            outputRange: [colors.border, colors.primary],
          }),
        },
      ]}
    />
  );
}

export function OfferBanners({
  offers,
  loading,
  appliedCoupon,
  onPress,
}: {
  offers: Offer[];
  loading: boolean;
  appliedCoupon: string;
  onPress: (offer: Offer) => void;
}) {
  const { width } = useWindowDimensions();
  const cardWidth = width - spacing.lg * 2;
  const flatRef = useRef<FlatList<Offer>>(null);
  const [current, setCurrent] = useState(0);

  useEffect(() => {
    if (offers.length <= 1) return;
    const timer = setInterval(() => {
      setCurrent(prev => {
        const next = (prev + 1) % offers.length;
        flatRef.current?.scrollToIndex({ index: next, animated: true });
        return next;
      });
    }, 3500);
    return () => clearInterval(timer);
  }, [offers.length]);

  if (loading || offers.length === 0) return null;

  return (
    <View style={s.wrap}>
      <FlatList
        ref={flatRef}
        data={offers}
        horizontal
        snapToInterval={cardWidth}
        decelerationRate="fast"
        showsHorizontalScrollIndicator={false}
        keyExtractor={o => o.id}
        renderItem={({ item, index }) => (
          <OfferBannerCard
            offer={item}
            width={cardWidth}
            palette={BANNER_PALETTES[index % BANNER_PALETTES.length]}
            isApplied={appliedCoupon === item.code}
            onPress={() => { selectionTap(); onPress(item); }}
          />
        )}
        onMomentumScrollEnd={e => {
          setCurrent(Math.round(e.nativeEvent.contentOffset.x / cardWidth));
        }}
      />
      {offers.length > 1 && (
        <View style={s.dots}>
          {offers.map((_, i) => (
            <CarouselDot key={i} active={i === current} />
          ))}
        </View>
      )}
    </View>
  );
}

function OfferBannerCard({
  offer, width, palette, isApplied, onPress,
}: {
  offer: Offer;
  width: number;
  palette: typeof BANNER_PALETTES[number];
  isApplied: boolean;
  onPress: () => void;
}) {
  return (
    <PressableScale
      scaleTo={0.98}
      style={[s.card, { width, backgroundColor: palette.bg, shadowColor: palette.bg }]}
      onPress={onPress}
    >
      <View style={[s.circleLg, { backgroundColor: palette.circle }]} />
      <View style={[s.circleSm, { backgroundColor: palette.circle }]} />
      <View style={s.body}>
        <Text style={s.discount}>{formatDiscount(offer)}</Text>
        <Text style={s.title} numberOfLines={1}>{offer.title}</Text>
        <View style={s.meta}>
          <View style={s.codePill}>
            <Text style={s.codeText}>{offer.code}</Text>
          </View>
          {offer.min_order_paise > 0 && (
            <Text style={s.minText}>Min ₹{Math.round(offer.min_order_paise / 100)}</Text>
          )}
        </View>
        {isApplied
          ? <Text style={s.applied}>✓ Applied to cart</Text>
          : <Text style={s.tap}>Tap to apply →</Text>
        }
      </View>
      <Text style={s.emoji}>{palette.emoji}</Text>
    </PressableScale>
  );
}

export function OfferModal({
  offer, isApplied, onApply, onClose,
}: {
  offer: Offer | null;
  isApplied: boolean;
  onApply: (offer: Offer) => void;
  onClose: () => void;
}) {
  if (!offer) return null;
  return (
    <Modal visible animationType="slide" transparent onRequestClose={onClose}>
      <Pressable style={s.overlay} onPress={onClose}>
        <Pressable style={s.sheet} onPress={e => e.stopPropagation()}>
          <View style={s.handle} />
          <View style={s.discountBadge}>
            <Text style={s.discountBadgeText}>{formatDiscount(offer)}</Text>
          </View>
          <Text style={s.modalCode}>{offer.code}</Text>
          <Text style={s.modalTitle}>{offer.title}</Text>
          {offer.min_order_paise > 0 && (
            <View style={s.modalMeta}>
              <Ionicons name="information-circle-outline" size={14} color={colors.textMuted} />
              <Text style={s.modalMetaText}>Min. order ₹{Math.round(offer.min_order_paise / 100)}</Text>
            </View>
          )}
          {isApplied ? (
            <View style={s.appliedRow}>
              <Ionicons name="checkmark-circle" size={20} color={colors.success} />
              <Text style={s.appliedText}>Coupon applied to your cart</Text>
            </View>
          ) : (
            <Button
              label="Apply to Cart"
              size="lg"
              fullWidth
              style={s.applyBtn}
              onPress={() => onApply(offer)}
            />
          )}
          <Button label="Maybe later" variant="ghost" size="sm" textStyle={s.dismissText} onPress={onClose} />
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const s = StyleSheet.create({
  wrap: { gap: spacing.sm },
  dots: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 5 },
  dot: { height: 6, borderRadius: radius.full },

  card: {
    borderRadius: radius.xl, height: 172, overflow: 'hidden',
    flexDirection: 'row', alignItems: 'center',
    paddingLeft: spacing.xxl, paddingRight: spacing.xl, position: 'relative',
    shadowOpacity: 0.35, shadowRadius: 14,
    shadowOffset: { width: 0, height: 6 },
    elevation: 8,
  },
  circleLg: { position: 'absolute', width: 200, height: 200, borderRadius: 100, top: -70, right: -50 },
  circleSm: { position: 'absolute', width: 120, height: 120, borderRadius: 60, bottom: -45, right: 30 },
  body: { flex: 1, gap: 5, zIndex: 1 },
  discount: { fontSize: 36, fontWeight: fontWeights.black, color: colors.onDark, letterSpacing: letterSpacing.tighter },
  title: { fontSize: 12, color: 'rgba(255,255,255,0.88)', fontWeight: fontWeights.semibold, lineHeight: 16 },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 2 },
  codePill: {
    backgroundColor: 'rgba(255,255,255,0.22)', borderRadius: radius.sm,
    paddingHorizontal: 8, paddingVertical: 3,
    borderWidth: 1, borderColor: 'rgba(255,255,255,0.3)',
  },
  codeText: { fontSize: 11, fontWeight: fontWeights.black, color: colors.onDark, letterSpacing: letterSpacing.wider },
  minText: { fontSize: 11, color: 'rgba(255,255,255,0.75)', fontWeight: fontWeights.medium },
  applied: { fontSize: 11, fontWeight: fontWeights.bold, color: 'rgba(255,255,255,0.95)', marginTop: 2 },
  tap: { fontSize: 11, fontWeight: fontWeights.semibold, color: 'rgba(255,255,255,0.7)', marginTop: 2 },
  emoji: { fontSize: 58, position: 'absolute', right: spacing.xl, zIndex: 1 },

  overlay: { flex: 1, backgroundColor: colors.overlay, justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl,
    borderTopWidth: 1, borderColor: colors.border,
    padding: spacing.xxl, paddingBottom: 36, gap: spacing.md, alignItems: 'center',
    ...shadows.lg,
  },
  handle: { width: 36, height: 4, borderRadius: radius.full, backgroundColor: colors.borderStrong, marginBottom: spacing.sm },
  discountBadge: {
    backgroundColor: colors.primaryFaded, borderRadius: radius.full,
    paddingHorizontal: spacing.xl, paddingVertical: spacing.sm,
    borderWidth: 1, borderColor: colors.primary,
    ...shadows.glowSoft,
  },
  discountBadgeText: { fontSize: 22, fontWeight: fontWeights.black, color: colors.primary },
  modalCode: { fontSize: 28, fontWeight: fontWeights.black, color: colors.text, letterSpacing: letterSpacing.widest },
  modalTitle: { ...typography.base, color: colors.textSub, textAlign: 'center' },
  modalMeta: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  modalMetaText: { ...typography.xs, color: colors.textMuted },
  appliedRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: spacing.sm },
  appliedText: { color: colors.success, fontWeight: fontWeights.bold, fontSize: 15 },
  applyBtn: { marginTop: spacing.sm },
  dismissText: { color: colors.textMuted, fontWeight: fontWeights.medium },
});
