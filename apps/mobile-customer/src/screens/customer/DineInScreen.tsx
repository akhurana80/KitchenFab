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

const CUISINES = ['All', 'Biryani', 'Pizza', 'Burger', 'Chinese', 'South Indian', 'North Indian', 'Rolls'];

function formatCurrency(p: number) { return `₹${Math.round(p / 100)}`; }
function titleCase(s: string) { return s.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase()); }

export default function DineInScreen({ navigation }: Props) {
  const { token } = useAuth();
  const [restaurants, setRestaurants] = useState<TrendingRestaurant[]>([]);
  const [activeDineIn, setActiveDineIn] = useState<OrderSummary | null>(null);
  const [cuisine, setCuisine] = useState('All');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [location, setLocation] = useState<{ lat: number; lng: number } | null>(null);
  const [bookingRestaurant, setBookingRestaurant] = useState<TrendingRestaurant | null>(null);

  const load = useCallback(async () => {
    let coords: { lat: number; lng: number } | null = null;
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status === 'granted') {
        const loc = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
        coords = { lat: loc.coords.latitude, lng: loc.coords.longitude };
        setLocation(coords);
      }
    } catch {}


    const [rRes, oRes] = await Promise.allSettled([
      api.trendingRestaurants(coords?.lat, coords?.lng),
      token ? api.getOrders() : Promise.resolve([]),
    ]);
    if (rRes.status === 'fulfilled') setRestaurants(rRes.value);
    if (oRes.status === 'fulfilled') {
      const dineInActive = (oRes.value as OrderSummary[]).find(
        o => o.order_type === 'dine_in' && !TERMINAL.has(o.status.toLowerCase())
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

  const filtered = cuisine === 'All'
    ? restaurants
    : restaurants.filter(r => r.cuisine_type?.toLowerCase().includes(cuisine.toLowerCase()));

  function bookTable(r: TrendingRestaurant) {
    setBookingRestaurant(r);
  }

  return (
    <SafeAreaView style={s.root} edges={['top']}>
      {/* Header */}
      <View style={s.header}>
        <View>
          <Text style={s.headerTitle}>Book a Table 🍽️</Text>
          <Text style={s.headerSub}>Pre-order · pay on arrival · kitchen-ready when you walk in</Text>
        </View>
      </View>

      {/* Active dine-in booking banner */}
      {activeDineIn && (
        <Pressable
          style={s.activeBanner}
          onPress={() => (navigation as any).navigate('TrackExploreTab', {
            screen: 'OrderDetail',
            params: { orderId: activeDineIn.id },
          })}
        >
          <View style={s.activeBannerLeft}>
            <View style={s.activeDot} />
            <View>
              <Text style={s.activeBannerTitle}>Active Dine-In Booking</Text>
              <Text style={s.activeBannerSub}>{activeDineIn.restaurant_name} · {titleCase(activeDineIn.status)}</Text>
            </View>
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.info} />
        </Pressable>
      )}

      {/* Why dine-in here pill */}
      <View style={s.whyRow}>
        {[
          { icon: 'flash-outline' as const, label: 'Fresh on arrival' },
          { icon: 'card-outline' as const, label: '50% deposit' },
          { icon: 'time-outline' as const, label: 'Pick your slot' },
          { icon: 'bicycle-outline' as const, label: 'No delivery fee' },
        ].map((b, i) => (
          <View key={i} style={s.whyChip}>
            <Ionicons name={b.icon} size={12} color={colors.info} />
            <Text style={s.whyLabel}>{b.label}</Text>
          </View>
        ))}
      </View>

      {/* Cuisine filter */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.cuisineScroll} contentContainerStyle={s.cuisineRow}>
        {CUISINES.map(c => (
          <Pressable
            key={c}
            style={[s.cuisineChip, cuisine === c && s.cuisineChipActive]}
            onPress={() => setCuisine(c)}
          >
            <Text style={[s.cuisineLabel, cuisine === c && s.cuisineLabelActive]}>{c}</Text>
          </Pressable>
        ))}
      </ScrollView>

      {/* Restaurant list */}
      {loading ? (
        <View style={s.centered}>
          <ActivityIndicator color={colors.info} size="large" />
          <Text style={s.loadingText}>Finding restaurants near you…</Text>
        </View>
      ) : (
        <FlatList
          data={filtered}
          keyExtractor={r => r.id}
          contentContainerStyle={s.listContent}
          showsVerticalScrollIndicator={false}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.info} />}
          ListEmptyComponent={
            <View style={s.centered}>
              <Text style={s.emptyIcon}>🍽️</Text>
              <Text style={s.emptyText}>No restaurants found</Text>
            </View>
          }
          renderItem={({ item: r }) => (
            <View style={s.card}>
              <View style={s.cardTop}>
                <View style={s.cardLeft}>
                  <Text style={s.cardName} numberOfLines={1}>{r.name}</Text>
                  {r.cuisine_type && <Text style={s.cardCuisine}>{r.cuisine_type}</Text>}
                  <View style={s.cardMeta}>
                    {r.rating != null && (
                      <View style={s.ratingPill}>
                        <Ionicons name="star" size={10} color="#FBBF24" />
                        <Text style={s.ratingText}>{Number(r.rating).toFixed(1)}</Text>
                      </View>
                    )}
                    {r.distance_km != null && (
                      <Text style={s.metaText}>{Number(r.distance_km).toFixed(1)} km</Text>
                    )}
                    {r.starting_price_paise != null && (
                      <Text style={s.metaText}>from {formatCurrency(r.starting_price_paise)}</Text>
                    )}
                  </View>
                </View>
                <Pressable style={s.bookBtn} onPress={() => bookTable(r)}>
                  <Ionicons name="restaurant-outline" size={14} color="#fff" />
                  <Text style={s.bookBtnText}>Book Table</Text>
                </Pressable>
              </View>
              <View style={s.etaRow}>
                <Ionicons name="time-outline" size={12} color={colors.textMuted} />
                <Text style={s.etaText}>~{r.predicted_eta_minutes} min prep · kitchen starts when you arrive</Text>
              </View>
            </View>
          )}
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

  header: { paddingHorizontal: spacing.lg, paddingTop: spacing.md, paddingBottom: spacing.sm },
  headerTitle: { fontSize: 24, fontWeight: '900', color: colors.text },
  headerSub: { ...typography.xs, color: colors.textSub, marginTop: 2, lineHeight: 16 },

  activeBanner: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    marginHorizontal: spacing.lg, marginBottom: spacing.sm,
    backgroundColor: colors.infoFaded, borderRadius: radius.lg,
    borderWidth: 1.5, borderColor: colors.info, padding: spacing.md,
  },
  activeBannerLeft: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  activeDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.info },
  activeBannerTitle: { fontSize: 13, fontWeight: '800', color: colors.info },
  activeBannerSub: { ...typography.xs, color: colors.textSub, marginTop: 1 },

  whyRow: {
    flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs,
    paddingHorizontal: spacing.lg, marginBottom: spacing.sm,
  },
  whyChip: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    backgroundColor: colors.surface, borderRadius: radius.full,
    borderWidth: 1, borderColor: colors.border,
    paddingHorizontal: spacing.sm, paddingVertical: 4,
  },
  whyLabel: { fontSize: 11, fontWeight: '600', color: colors.textSub },

  cuisineScroll: { maxHeight: 44 },
  cuisineRow: { paddingHorizontal: spacing.lg, gap: spacing.sm, alignItems: 'center' },
  cuisineChip: {
    paddingHorizontal: spacing.md, paddingVertical: 6,
    borderRadius: radius.full, borderWidth: 1.5, borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  cuisineChipActive: { borderColor: colors.info, backgroundColor: colors.infoFaded },
  cuisineLabel: { fontSize: 13, fontWeight: '600', color: colors.textSub },
  cuisineLabelActive: { color: colors.info, fontWeight: '800' },

  listContent: { padding: spacing.lg, gap: spacing.sm, paddingBottom: 40 },

  card: {
    backgroundColor: colors.card, borderRadius: radius.lg,
    borderWidth: 1, borderColor: colors.border, padding: spacing.lg, gap: spacing.sm,
  },
  cardTop: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md },
  cardLeft: { flex: 1, gap: 3 },
  cardName: { fontSize: 16, fontWeight: '800', color: colors.text },
  cardCuisine: { ...typography.xs, color: colors.textSub },
  cardMeta: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: 2 },
  ratingPill: {
    flexDirection: 'row', alignItems: 'center', gap: 3,
    backgroundColor: 'rgba(251,191,36,0.15)', borderRadius: radius.full,
    paddingHorizontal: 6, paddingVertical: 2,
  },
  ratingText: { fontSize: 11, fontWeight: '700', color: '#FBBF24' },
  metaText: { ...typography.xs, color: colors.textMuted },
  bookBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 5,
    backgroundColor: colors.info, borderRadius: radius.md,
    paddingHorizontal: spacing.md, paddingVertical: spacing.sm,
    shadowColor: colors.info, shadowOpacity: 0.35, shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 }, elevation: 4,
  },
  bookBtnText: { fontSize: 12, fontWeight: '800', color: '#fff' },
  etaRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  etaText: { ...typography.xs, color: colors.textMuted },

  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.md, paddingVertical: 60 },
  loadingText: { ...typography.sm, color: colors.textSub },
  emptyIcon: { fontSize: 40 },
  emptyText: { fontSize: 16, fontWeight: '700', color: colors.textSub },
});
