import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator, FlatList, RefreshControl,
  ScrollView, StyleSheet, Text, View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as Location from 'expo-location';
import { api, TrendingRestaurant, OrderSummary } from '../../api';
import { useAuth } from '../../context/AuthContext';
import BookTableModal from '../../components/BookTableModal';
import { colors, fontWeights, letterSpacing, radius, shadows, spacing, typography } from '../../theme';
import { Card, EmptyState, FadeSlideIn, FoodImage, PressableScale } from '../../components/ui';
import { lightImpact, selectionTap } from '../../utils/haptics';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { HomeStackParamList } from '../../navigation/types';

type Props = NativeStackScreenProps<HomeStackParamList, 'DineIn'>;

const TERMINAL = new Set(['delivered', 'cancelled', 'picked_up', 'completed']);

const CUISINES = [
  { label: 'All', emoji: '🍽️' },
  { label: 'Biryani', emoji: '🍛' },
  { label: 'Pizza', emoji: '🍕' },
  { label: 'Burger', emoji: '🍔' },
  { label: 'Chinese', emoji: '🥢' },
  { label: 'South Indian', emoji: '🥘' },
  { label: 'North Indian', emoji: '🫕' },
  { label: 'Rolls', emoji: '🌯' },
];

const CUISINE_COLORS: Record<string, string> = {
  Biryani: colors.goldEnd,
  Pizza: colors.accentRed,
  Burger: colors.accentGreen,
  Chinese: colors.accentMagenta,
  'South Indian': colors.accentTeal,
  'North Indian': colors.accentAmberDeep,
  Rolls: colors.accentViolet,
  default: colors.info,
};

function getCuisineColor(cuisine?: string | null) {
  if (!cuisine) return CUISINE_COLORS.default;
  for (const key of Object.keys(CUISINE_COLORS)) {
    if (cuisine.toLowerCase().includes(key.toLowerCase())) return CUISINE_COLORS[key];
  }
  return CUISINE_COLORS.default;
}

function formatCurrency(p: number) { return `₹${Math.round(p / 100)}`; }
function titleCase(s: string) { return s.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase()); }

const PERKS = [
  { icon: 'flash-outline' as const, label: 'Fresh on arrival' },
  { icon: 'card-outline' as const, label: '50% deposit' },
  { icon: 'time-outline' as const, label: 'Pick your slot' },
  { icon: 'bicycle-outline' as const, label: 'No delivery fee' },
];

export default function DineInScreen({ navigation }: Props) {
  const { token } = useAuth();
  const [restaurants, setRestaurants] = useState<TrendingRestaurant[]>([]);
  const [activeDineIn, setActiveDineIn] = useState<OrderSummary | null>(null);
  const [cuisine, setCuisine] = useState('All');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [bookingRestaurant, setBookingRestaurant] = useState<TrendingRestaurant | null>(null);

  const load = useCallback(async () => {
    let coords: { lat: number; lng: number } | null = null;
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status === 'granted') {
        const loc = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
        coords = { lat: loc.coords.latitude, lng: loc.coords.longitude };
      }
    } catch {}

    const [rRes, oRes] = await Promise.allSettled([
      api.trendingRestaurants(coords?.lat, coords?.lng),
      token ? api.getOrders() : Promise.resolve([]),
    ]);
    if (rRes.status === 'fulfilled') setRestaurants(rRes.value);
    if (oRes.status === 'fulfilled') {
      const dineInActive = (oRes.value as OrderSummary[]).find(
        o => o.order_type === 'dine_in' && !TERMINAL.has(o.status.toLowerCase()),
      ) ?? null;
      setActiveDineIn(dineInActive);
    }
  }, [token]);

  useEffect(() => {
    setLoading(true);
    load().finally(() => setLoading(false));
  }, [load]);

  const onRefresh = useCallback(() => {
    lightImpact();
    setRefreshing(true);
    load().finally(() => setRefreshing(false));
  }, [load]);

  // Only show restaurants that offer dine-in (undefined = supported, backward-compatible).
  const dineInRestaurants = restaurants.filter(r => r.supports_dine_in !== false);
  const filtered = cuisine === 'All'
    ? dineInRestaurants
    : dineInRestaurants.filter(r => r.cuisine_type?.toLowerCase().includes(cuisine.toLowerCase()));

  const listHeader = (
    <View>
      {/* Hero header */}
      <FadeSlideIn>
        <View style={s.hero}>
          <View style={s.heroTextBlock}>
            <Text style={s.heroTitle}>Book a Table</Text>
            <Text style={s.heroSub}>Pre-order your meal · kitchen-ready when you walk in</Text>
          </View>
          <View style={s.heroBadge}>
            <Text style={s.heroBadgeIcon}>🍽️</Text>
          </View>
        </View>
      </FadeSlideIn>

      {/* Perks strip */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={s.perksScroll}
        contentContainerStyle={s.perksRow}
      >
        {PERKS.map((p, i) => (
          <FadeSlideIn key={i} delay={i * 60}>
            <View style={s.perkChip}>
              <Ionicons name={p.icon} size={13} color={colors.info} />
              <Text style={s.perkLabel}>{p.label}</Text>
            </View>
          </FadeSlideIn>
        ))}
      </ScrollView>

      {/* Active booking banner */}
      {activeDineIn && (
        <PressableScale
          style={s.activeBanner}
          haptic
          onPress={() => navigation.getParent()?.navigate('TrackExploreTab', {
            screen: 'OrderDetail',
            params: { orderId: activeDineIn.id },
          })}
        >
          <View style={s.activePulse} />
          <View style={s.activeBannerText}>
            <Text style={s.activeBannerTitle}>Active Dine-In Booking</Text>
            <Text style={s.activeBannerSub}>{activeDineIn.restaurant_name} · {titleCase(activeDineIn.status)}</Text>
          </View>
          <Ionicons name="chevron-forward" size={16} color={colors.info} />
        </PressableScale>
      )}

      {/* Section label */}
      <View style={s.sectionRow}>
        <Text style={s.sectionLabel}>Restaurants near you</Text>
        <Text style={s.sectionCount}>{filtered.length} places</Text>
      </View>

      {/* Cuisine filter */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={s.cuisineScroll}
        contentContainerStyle={s.cuisineRow}
      >
        {CUISINES.map(c => {
          const active = cuisine === c.label;
          return (
            <PressableScale
              key={c.label}
              scaleTo={0.94}
              style={[s.cuisineChip, active && s.cuisineChipActive]}
              onPress={() => { selectionTap(); setCuisine(c.label); }}
            >
              <Text style={s.cuisineEmoji}>{c.emoji}</Text>
              <Text style={[s.cuisineLabel, active && s.cuisineLabelActive]}>{c.label}</Text>
            </PressableScale>
          );
        })}
      </ScrollView>
    </View>
  );

  return (
    <SafeAreaView style={s.root} edges={['top']}>
      {loading ? (
        <View style={s.loadingScreen}>
          {listHeader}
          <View style={s.centered}>
            <ActivityIndicator color={colors.info} size="large" />
            <Text style={s.loadingText}>Finding restaurants near you…</Text>
          </View>
        </View>
      ) : (
        <FlatList
          data={filtered}
          keyExtractor={r => r.id}
          ListHeaderComponent={listHeader}
          contentContainerStyle={s.listContent}
          showsVerticalScrollIndicator={false}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.info} />}
          ListEmptyComponent={
            <EmptyState
              icon="🍽️"
              tint={colors.info}
              title="No restaurants found"
              subtitle="Try a different cuisine or check back soon"
            />
          }
          renderItem={({ item: r, index }) => {
            const accentColor = getCuisineColor(r.cuisine_type);
            const initial = r.name?.[0]?.toUpperCase() ?? '?';
            return (
              <FadeSlideIn delay={Math.min(index, 8) * 60}>
                <Card elevation="md" noPadding style={s.card}>
                  {/* Colored banner */}
                  <View style={[s.cardBanner, { backgroundColor: accentColor + '22', borderBottomColor: accentColor + '33' }]}>
                    <FoodImage
                      uri={r.photo_url}
                      style={[s.cardAvatar, { backgroundColor: accentColor + '33', borderColor: accentColor + '55' }]}
                      fallback={<Text style={[s.cardAvatarText, { color: accentColor }]}>{initial}</Text>}
                    />
                    <View style={s.cardBannerRight}>
                      {r.rating != null && (
                        <View style={s.ratingBadge}>
                          <Ionicons name="star" size={11} color={colors.star} />
                          <Text style={s.ratingText}>{Number(r.rating).toFixed(1)}</Text>
                        </View>
                      )}
                      {r.distance_km != null && (
                        <View style={s.distanceBadge}>
                          <Ionicons name="location-outline" size={11} color={colors.textMuted} />
                          <Text style={s.distanceText}>{Number(r.distance_km).toFixed(1)} km</Text>
                        </View>
                      )}
                    </View>
                  </View>

                  {/* Card body */}
                  <View style={s.cardBody}>
                    <View style={s.cardInfo}>
                      <Text style={s.cardName} numberOfLines={1}>{r.name}</Text>
                      <View style={s.cardMetaRow}>
                        {r.cuisine_type && (
                          <Text style={[s.cuisineTag, { color: accentColor }]}>{r.cuisine_type}</Text>
                        )}
                        {r.cuisine_type && r.starting_price_paise != null && (
                          <Text style={s.metaDot}>·</Text>
                        )}
                        {r.starting_price_paise != null && (
                          <Text style={s.metaPrice}>from {formatCurrency(r.starting_price_paise)}</Text>
                        )}
                      </View>
                      <View style={s.etaRow}>
                        <Ionicons name="time-outline" size={11} color={colors.textMuted} />
                        <Text style={s.etaText}>~{r.predicted_eta_minutes} min prep · ready when you arrive</Text>
                      </View>
                    </View>
                    <PressableScale
                      haptic
                      scaleTo={0.93}
                      style={[s.bookBtn, { backgroundColor: accentColor, shadowColor: accentColor }]}
                      onPress={() => setBookingRestaurant(r)}
                    >
                      <Ionicons name="restaurant-outline" size={13} color={colors.onDark} />
                      <Text style={s.bookBtnText}>Book</Text>
                    </PressableScale>
                  </View>
                </Card>
              </FadeSlideIn>
            );
          }}
        />
      )}

      <BookTableModal
        visible={bookingRestaurant !== null}
        restaurant={bookingRestaurant}
        navigation={navigation}
        onClose={() => setBookingRestaurant(null)}
      />
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },

  /* Hero */
  hero: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    marginHorizontal: spacing.lg, marginTop: spacing.md, marginBottom: spacing.sm,
  },
  heroTextBlock: { flex: 1, gap: 4 },
  heroTitle: { fontSize: 26, fontWeight: fontWeights.black, color: colors.text, letterSpacing: letterSpacing.tight },
  heroSub: { ...typography.xs, color: colors.textSub, lineHeight: 16 },
  heroBadge: {
    width: 48, height: 48, borderRadius: radius.lg,
    backgroundColor: colors.infoFaded,
    borderWidth: 1, borderColor: colors.info + '40',
    alignItems: 'center', justifyContent: 'center',
    ...shadows.sm,
  },
  heroBadgeIcon: { fontSize: 24 },

  /* Perks */
  perksScroll: { marginBottom: spacing.sm },
  perksRow: { paddingHorizontal: spacing.lg, gap: spacing.sm },
  perkChip: {
    flexDirection: 'row', alignItems: 'center', gap: 5,
    backgroundColor: colors.infoFaded,
    borderRadius: radius.full,
    borderWidth: 1, borderColor: colors.info + '30',
    paddingHorizontal: spacing.md, paddingVertical: 6,
  },
  perkLabel: { fontSize: 12, fontWeight: fontWeights.semibold, color: colors.info },

  /* Active banner */
  activeBanner: {
    flexDirection: 'row', alignItems: 'center', gap: spacing.sm,
    marginHorizontal: spacing.lg, marginBottom: spacing.md,
    backgroundColor: colors.infoFaded,
    borderRadius: radius.lg, borderWidth: 1.5, borderColor: colors.info,
    padding: spacing.md,
    shadowColor: colors.info,
    shadowOpacity: 0.25, shadowRadius: 10,
    shadowOffset: { width: 0, height: 3 },
    elevation: 5,
  },
  activePulse: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.info },
  activeBannerText: { flex: 1 },
  activeBannerTitle: { fontSize: 13, fontWeight: fontWeights.heavy, color: colors.info },
  activeBannerSub: { ...typography.xs, color: colors.textSub, marginTop: 2 },

  /* Section label */
  sectionRow: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: spacing.lg, marginBottom: spacing.sm,
  },
  sectionLabel: {
    fontSize: 12, fontWeight: fontWeights.heavy, color: colors.textSub,
    textTransform: 'uppercase', letterSpacing: letterSpacing.wider,
  },
  sectionCount: { ...typography.xs, color: colors.textMuted },

  /* Cuisine filter */
  cuisineScroll: { marginBottom: spacing.md },
  cuisineRow: { paddingHorizontal: spacing.lg, gap: spacing.sm, paddingVertical: 2 },
  cuisineChip: {
    flexDirection: 'row', alignItems: 'center', gap: 5,
    paddingHorizontal: spacing.md, paddingVertical: 8,
    borderRadius: radius.full, borderWidth: 1.5, borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  cuisineChipActive: {
    borderColor: colors.info,
    backgroundColor: colors.infoFaded,
    shadowColor: colors.info,
    shadowOpacity: 0.3, shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 4,
  },
  cuisineEmoji: { fontSize: 14 },
  cuisineLabel: { fontSize: 13, fontWeight: fontWeights.semibold, color: colors.textSub },
  cuisineLabelActive: { color: colors.info, fontWeight: fontWeights.heavy },

  /* List */
  listContent: { paddingHorizontal: spacing.lg, gap: spacing.md, paddingBottom: 40 },

  /* Restaurant card */
  card: { borderRadius: radius.xl, overflow: 'hidden' },
  cardBanner: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: spacing.lg, paddingVertical: spacing.md,
    borderBottomWidth: 1,
  },
  cardAvatar: {
    width: 44, height: 44, borderRadius: radius.md,
    borderWidth: 1.5, alignItems: 'center', justifyContent: 'center',
  },
  cardAvatarText: { fontSize: 20, fontWeight: fontWeights.black },
  cardBannerRight: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  ratingBadge: {
    flexDirection: 'row', alignItems: 'center', gap: 3,
    backgroundColor: 'rgba(251,191,36,0.15)', borderRadius: radius.full,
    paddingHorizontal: 8, paddingVertical: 3,
  },
  ratingText: { fontSize: 12, fontWeight: fontWeights.heavy, color: colors.star },
  distanceBadge: {
    flexDirection: 'row', alignItems: 'center', gap: 3,
    backgroundColor: colors.surface, borderRadius: radius.full,
    paddingHorizontal: 8, paddingVertical: 3,
    borderWidth: 1, borderColor: colors.border,
  },
  distanceText: { fontSize: 11, fontWeight: fontWeights.semibold, color: colors.textMuted },

  cardBody: {
    flexDirection: 'row', alignItems: 'center',
    paddingHorizontal: spacing.lg, paddingVertical: spacing.md, gap: spacing.md,
  },
  cardInfo: { flex: 1, gap: 3 },
  cardName: { fontSize: 16, fontWeight: fontWeights.heavy, color: colors.text, letterSpacing: letterSpacing.snug },
  cardMetaRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  cuisineTag: { fontSize: 12, fontWeight: fontWeights.bold },
  metaDot: { color: colors.textMuted, fontSize: 12 },
  metaPrice: { ...typography.xs, color: colors.textMuted },
  etaRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 2 },
  etaText: { ...typography.xs, color: colors.textMuted },

  bookBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 5,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md, paddingVertical: spacing.sm + 2,
    shadowOpacity: 0.3, shadowRadius: 6, shadowOffset: { width: 0, height: 3 }, elevation: 4,
  },
  bookBtnText: { fontSize: 13, fontWeight: fontWeights.heavy, color: colors.onDark },

  /* Loading & empty */
  loadingScreen: { flex: 1 },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.md, paddingVertical: 60 },
  loadingText: { ...typography.sm, color: colors.textSub },
});
