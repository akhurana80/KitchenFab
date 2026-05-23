import React, { useEffect, useRef, useState } from 'react';
import {
  FlatList, Modal, Pressable, StyleSheet, Text, View, useWindowDimensions,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors, radius, spacing, typography } from '../theme';
import type { Offer } from '../api';

const BANNER_PALETTES = [
  { bg: '#E23744', circle: 'rgba(255,255,255,0.14)', emoji: '🍕' },
  { bg: '#059669', circle: 'rgba(255,255,255,0.14)', emoji: '🍜' },
  { bg: '#7C3AED', circle: 'rgba(255,255,255,0.14)', emoji: '🍛' },
  { bg: '#D97706', circle: 'rgba(255,255,255,0.14)', emoji: '🍔' },
  { bg: '#DB2777', circle: 'rgba(255,255,255,0.14)', emoji: '🎉' },
  { bg: '#1D4ED8', circle: 'rgba(255,255,255,0.14)', emoji: '🍱' },
] as const;

function formatDiscount(offer: Offer): string {
  return offer.discount_type === 'percentage'
    ? `${offer.discount_value}% OFF`
    : `₹${Math.round(offer.discount_value / 100)} OFF`;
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
            onPress={() => onPress(item)}
          />
        )}
        onMomentumScrollEnd={e => {
          setCurrent(Math.round(e.nativeEvent.contentOffset.x / cardWidth));
        }}
      />
      {offers.length > 1 && (
        <View style={s.dots}>
          {offers.map((_, i) => (
            <View key={i} style={[s.dot, i === current && s.dotActive]} />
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
    <Pressable
      style={({ pressed }) => [s.card, { width, backgroundColor: palette.bg, opacity: pressed ? 0.93 : 1 }]}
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
    </Pressable>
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
            <Pressable style={s.applyBtn} onPress={() => onApply(offer)}>
              <Text style={s.applyBtnText}>Apply to Cart</Text>
            </Pressable>
          )}
          <Pressable onPress={onClose} style={s.dismiss}>
            <Text style={s.dismissText}>Maybe later</Text>
          </Pressable>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const s = StyleSheet.create({
  wrap: { gap: spacing.sm },
  dots: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 5 },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.border },
  dotActive: { width: 20, backgroundColor: colors.primary },

  card: {
    borderRadius: radius.xl, height: 172, overflow: 'hidden',
    flexDirection: 'row', alignItems: 'center',
    paddingLeft: spacing.xxl, paddingRight: spacing.xl, position: 'relative',
  },
  circleLg: { position: 'absolute', width: 200, height: 200, borderRadius: 100, top: -70, right: -50 },
  circleSm: { position: 'absolute', width: 120, height: 120, borderRadius: 60, bottom: -45, right: 30 },
  body: { flex: 1, gap: 5, zIndex: 1 },
  discount: { fontSize: 36, fontWeight: '900', color: '#fff', letterSpacing: -1 },
  title: { fontSize: 12, color: 'rgba(255,255,255,0.88)', fontWeight: '600', lineHeight: 16 },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 2 },
  codePill: {
    backgroundColor: 'rgba(255,255,255,0.22)', borderRadius: radius.sm,
    paddingHorizontal: 8, paddingVertical: 3,
    borderWidth: 1, borderColor: 'rgba(255,255,255,0.3)',
  },
  codeText: { fontSize: 11, fontWeight: '900', color: '#fff', letterSpacing: 0.8 },
  minText: { fontSize: 11, color: 'rgba(255,255,255,0.75)', fontWeight: '500' },
  applied: { fontSize: 11, fontWeight: '700', color: 'rgba(255,255,255,0.95)', marginTop: 2 },
  tap: { fontSize: 11, fontWeight: '600', color: 'rgba(255,255,255,0.7)', marginTop: 2 },
  emoji: { fontSize: 58, position: 'absolute', right: spacing.xl, zIndex: 1 },

  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl,
    padding: spacing.xxl, paddingBottom: 36, gap: spacing.md, alignItems: 'center',
  },
  handle: { width: 36, height: 4, borderRadius: 2, backgroundColor: colors.border, marginBottom: spacing.sm },
  discountBadge: {
    backgroundColor: colors.primaryFaded, borderRadius: radius.full,
    paddingHorizontal: spacing.xl, paddingVertical: spacing.sm,
    borderWidth: 1, borderColor: colors.primary,
  },
  discountBadgeText: { fontSize: 22, fontWeight: '900', color: colors.primary },
  modalCode: { fontSize: 28, fontWeight: '900', color: colors.text, letterSpacing: 1 },
  modalTitle: { fontSize: 15, color: colors.textSub, textAlign: 'center', lineHeight: 22 },
  modalMeta: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  modalMetaText: { ...typography.xs, color: colors.textMuted },
  appliedRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: spacing.sm },
  appliedText: { color: colors.success, fontWeight: '700', fontSize: 15 },
  applyBtn: {
    backgroundColor: colors.primary, borderRadius: radius.lg,
    paddingVertical: spacing.lg, paddingHorizontal: spacing.xxxl,
    marginTop: spacing.sm, width: '100%', alignItems: 'center',
  },
  applyBtnText: { color: '#fff', fontWeight: '900', fontSize: 16 },
  dismiss: { paddingVertical: spacing.sm },
  dismissText: { color: colors.textMuted, fontSize: 14 },
});
