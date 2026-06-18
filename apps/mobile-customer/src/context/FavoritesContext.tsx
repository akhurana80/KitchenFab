import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api, TrendingRestaurant } from '../api';
import { useAuth } from './AuthContext';

type FavoritesState = {
  /** Full restaurant cards for the favourites-only view, newest first. */
  favorites: TrendingRestaurant[];
  /** Fast membership lookup for the heart icon on any card. */
  favoriteIds: Set<string>;
  loading: boolean;
  isFavorite: (restaurantId: string) => boolean;
  /** Optimistically toggle. Pass a full card for instant list update, or just
   *  { id, name } from screens that don't have the full object (the list resyncs after). */
  toggleFavorite: (restaurant: { id: string } & Partial<TrendingRestaurant>) => Promise<void>;
  refresh: () => Promise<void>;
};

const FavoritesContext = createContext<FavoritesState | null>(null);

export function FavoritesProvider({ children }: { children: React.ReactNode }) {
  const { token } = useAuth();
  const [favorites, setFavorites] = useState<TrendingRestaurant[]>([]);
  const [favoriteIds, setFavoriteIds] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(false);

  const apply = useCallback((list: TrendingRestaurant[]) => {
    setFavorites(list);
    setFavoriteIds(new Set(list.map(r => r.id)));
  }, []);

  const refresh = useCallback(async () => {
    if (!token) { apply([]); return; }
    setLoading(true);
    try {
      apply(await api.getFavorites());
    } catch {
      /* keep whatever we have; transient network errors shouldn't wipe the list */
    } finally {
      setLoading(false);
    }
  }, [token, apply]);

  // Load on login; clear on logout. Persisted server-side, so it survives re-login.
  useEffect(() => {
    if (token) { void refresh(); }
    else { apply([]); }
  }, [token, refresh, apply]);

  const isFavorite = useCallback((id: string) => favoriteIds.has(id), [favoriteIds]);

  const toggleFavorite = useCallback(async (restaurant: { id: string } & Partial<TrendingRestaurant>) => {
    const id = restaurant.id;
    const wasFav = favoriteIds.has(id);
    // Optimistic update.
    setFavoriteIds(prev => {
      const next = new Set(prev);
      if (wasFav) next.delete(id); else next.add(id);
      return next;
    });
    setFavorites(prev => (wasFav ? prev.filter(r => r.id !== id) : [restaurant as TrendingRestaurant, ...prev.filter(r => r.id !== id)]));
    try {
      if (wasFav) await api.removeFavorite(id);
      else await api.addFavorite(id);
      // Resync so partial objects (e.g. from the detail screen) get full card data.
      void refresh();
    } catch (e) {
      // Revert on failure.
      setFavoriteIds(prev => {
        const next = new Set(prev);
        if (wasFav) next.add(id); else next.delete(id);
        return next;
      });
      setFavorites(prev => (wasFav ? [restaurant as TrendingRestaurant, ...prev.filter(r => r.id !== id)] : prev.filter(r => r.id !== id)));
      throw e;
    }
  }, [favoriteIds, refresh]);

  return (
    <FavoritesContext.Provider value={{ favorites, favoriteIds, loading, isFavorite, toggleFavorite, refresh }}>
      {children}
    </FavoritesContext.Provider>
  );
}

export function useFavorites() {
  const ctx = useContext(FavoritesContext);
  if (!ctx) throw new Error('useFavorites must be used within a FavoritesProvider');
  return ctx;
}
