import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator, FlatList, Pressable, RefreshControl,
  ScrollView, StyleSheet, Text, View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as Location from 'expo-location';
import { api, TrendingRestaurant, OrderSummary } from '../../api';
import { useAuth } from '../../context/AuthContext';
import BookTableModal from '../../components/BookTableModal';
import { colors, radius, spacing, typography } from '../../theme';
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
  Biryani: '#d97706',
  Pizza: '#dc2626',
  Burger: '#16a34a',
  Chinese: '#c026d3',
  'South Indian': '#0891b2',
  'North Indian': '#b45309',
  Rolls: '#7c3aed',
  default: '#3b82f6',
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
      <View style={s.hero}>
        <View style={s.heroTextBlock}>
          <Text style={s.heroTitle}>Book a Table</Text>
          <Text style={s.heroSub}>Pre-order your meal · kitchen-ready when you walk in</Text>
        </View>
        <View style={s.heroBadge}>
          <Text style={s.heroBadgeIcon}>🍽️</Text>
        </View>
      </View>

      {/* Perks strip */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={s.perksScroll}
        contentContainerStyle={s.perksRow}
      >
        {PERKS.map((p, i) => (
          <View key={i} style={s.perkChip}>
            <Ionicons name={p.icon} size={13} color={colors.info} />
            <Text style={s.perkLabel}>{p.label}</Text>
          </View>
        ))}
      </ScrollView>

      {/* Active booking banner */}
      {activeDineIn && (
        <Pressable
          style={s.activeBanner}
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
        </Pressable>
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
        {CUISINES.map(c => (
          <Pressable
            key={c.label}
            style={[s.cuisineChip, cuisine === c.label && s.cuisineChipActive]}
            onPress={() => setCuisine(c.label)}
          >
            <Text style={s.cuisineEmoji}>{c.emoji}</Text>
            <Text style={[s.cuisineLabel, cuisine === c.label && s.cuisineLabelActive]}>{c.label}</Text>
          </Pressable>
        ))}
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
            <View style={s.emptyWrap}>
              <Text style={s.emptyIcon}>🍽️</Text>
              <Text style={s.emptyTitle}>No restaurants found</Text>
              <Text style={s.emptySub}>Try a different cuisine or check back soon</Text>
            </View>
          }
          renderItem={({ item: r }) => {
            const accentColor = getCuisineColor(r.cuisine_type);
            const initial = r.name?.[0]?.toUpperCase() ?? '?';
            return (
              <View style={s.card}>
                {/* Colored banner */}
                <View style={[s.cardBanner, { backgroundColor: accentColor + '22', borderBottomColor: accentColor + '33' }]}>
                  <View style={[s.cardAvatar, { backgroundColor: accentColor + '33', borderColor: accentColor + '55' }]}>
                    <Text style={[s.cardAvatarText, { color: accentColor }]}>{initial}</Text>
                  </View>
                  <View style={s.cardBannerRight}>
                    {r.rating != null && (
                      <View style={s.ratingBadge}>
                        <Ionicons name="star" size={11} color="#FBBF24" />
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
                  <Pressable
                    style={({ pressed }) => [s.bookBtn, { backgroundColor: accentColor }, pressed && s.bookBtnPressed]}
                    onPress={() => setBookingRestaurant(r)}
                  >
                    <Ionicons name="restaurant-outline" size={13} color="#fff" />
                    <Text style={s.bookBtnText}>Book</Text>
                  </Pressable>
                </View>
              </View>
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
  heroTitle: { fontSize: 26, fontWeight: '900', color: colors.text, letterSpacing: -0.5 },
  heroSub: { ...typography.xs, color: colors.textSub, lineHeight: 16 },
  heroBadge: {
    width: 48, height: 48, borderRadius: radius.lg,
    backgroundColor: colors.infoFaded,
    borderWidth: 1, borderColor: colors.info + '40',
    alignItems: 'center', justifyContent: 'center',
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
  perkLabel: { fontSize: 12, fontWeight: '600', color: colors.info },

  /* Active banner */
  activeBanner: {
    flexDirection: 'row', alignItems: 'center', gap: spacing.sm,
    marginHorizontal: spacing.lg, marginBottom: spacing.md,
    backgroundColor: colors.infoFaded,
    borderRadius: radius.lg, borderWidth: 1.5, borderColor: colors.info,
    padding: spacing.md,
  },
  activePulse: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.info },
  activeBannerText: { flex: 1 },
  activeBannerTitle: { fontSize: 13, fontWeight: '800', color: colors.info },
  activeBannerSub: { ...typography.xs, color: colors.textSub, marginTop: 2 },

  /* Section label */
  sectionRow: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: spacing.lg, marginBottom: spacing.sm,
  },
  sectionLabel: { fontSize: 15, fontWeight: '800', color: colors.text },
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
  cuisineChipActive: { borderColor: colors.info, backgroundColor: colors.infoFaded },
  cuisineEmoji: { fontSize: 14 },
  cuisineLabel: { fontSize: 13, fontWeight: '600', color: colors.textSub },
  cuisineLabelActive: { color: colors.info, fontWeight: '800' },

  /* List */
  listContent: { paddingHorizontal: spacing.lg, gap: spacing.md, paddingBottom: 40 },

  /* Restaurant card */
  card: {
    backgroundColor: colors.card, borderRadius: radius.xl,
    borderWidth: 1, borderColor: colors.border, overflow: 'hidden',
  },
  cardBanner: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: spacing.lg, paddingVertical: spacing.md,
    borderBottomWidth: 1,
  },
  cardAvatar: {
    width: 44, height: 44, borderRadius: radius.md,
    borderWidth: 1.5, alignItems: 'center', justifyContent: 'center',
  },
  cardAvatarText: { fontSize: 20, fontWeight: '900' },
  cardBannerRight: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  ratingBadge: {
    flexDirection: 'row', alignItems: 'center', gap: 3,
    backgroundColor: 'rgba(251,191,36,0.15)', borderRadius: radius.full,
    paddingHorizontal: 8, paddingVertical: 3,
  },
  ratingText: { fontSize: 12, fontWeight: '800', color: '#FBBF24' },
  distanceBadge: {
    flexDirection: 'row', alignItems: 'center', gap: 3,
    backgroundColor: colors.surface, borderRadius: radius.full,
    paddingHorizontal: 8, paddingVertical: 3,
    borderWidth: 1, borderColor: colors.border,
  },
  distanceText: { fontSize: 11, fontWeight: '600', color: colors.textMuted },

  cardBody: {
    flexDirection: 'row', alignItems: 'center',
    paddingHorizontal: spacing.lg, paddingVertical: spacing.md, gap: spacing.md,
  },
  cardInfo: { flex: 1, gap: 3 },
  cardName: { fontSize: 16, fontWeight: '800', color: colors.text },
  cardMetaRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  cuisineTag: { fontSize: 12, fontWeight: '700' },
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
  bookBtnPressed: { opacity: 0.8 },
  bookBtnText: { fontSize: 13, fontWeight: '800', color: '#fff' },

  /* Loading & empty */
  loadingScreen: { flex: 1 },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.md, paddingVertical: 60 },
  loadingText: { ...typography.sm, color: colors.textSub },
  emptyWrap: { alignItems: 'center', gap: spacing.sm, paddingVertical: 48 },
  emptyIcon: { fontSize: 48 },
  emptyTitle: { fontSize: 16, fontWeight: '800', color: colors.textSub },
  emptySub: { ...typography.sm, color: colors.textMuted, textAlign: 'center' },
});
