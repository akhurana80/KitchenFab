import React, { useCallback, useEffect } from 'react';
import { NavigationContainer, createNavigationContainerRef } from '@react-navigation/native';
import * as Notifications from 'expo-notifications';
import * as Linking from 'expo-linking';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: true,
  }),
});
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import {
  useFonts,
  Inter_400Regular,
  Inter_600SemiBold,
  Inter_700Bold,
  Inter_800ExtraBold,
} from '@expo-google-fonts/inter';
import { AuthProvider } from './src/context/AuthContext';
import { CartProvider } from './src/context/CartContext';
import { FavoritesProvider } from './src/context/FavoritesContext';
import { RootNavigator } from './src/navigation/RootNavigator';
import type { RootStackParamList } from './src/navigation/types';
import { ToastProvider } from './src/components/Toast';
import { OfflineBanner } from './src/components/OfflineBanner';
import { colors } from './src/theme';
import { parseTableLink, setPendingTableLink } from './src/utils/tableLink';
import { applyInterFont } from './src/utils/fontPatch';

// Route every Text/TextInput through Inter (weight → family). Runs at module
// load, before the first render, so faces apply as soon as they finish loading.
applyInterFont();

const navigationRef = createNavigationContainerRef<RootStackParamList>();

/** Table QR deep link → stash table context and open the restaurant in Instant Table mode. */
function handleDeepLink(url: string | null) {
  if (!url) return;
  const link = parseTableLink(url);
  if (!link) return;
  setPendingTableLink(link);
  if (!navigationRef.isReady()) return;
  try {
    navigationRef.navigate('Main', {
      screen: 'HomeTab',
      params: {
        screen: 'RestaurantDetail',
        params: {
          restaurantId: link.restaurantId,
          restaurantName: 'Menu',
          initialMode: 'quick_dine_in' as const,
        },
      },
    });
  } catch {
    // Logged out (Auth screen mounted) — the pending link is kept and the
    // table number still prefills once the user reaches the instant-table flow.
  }
}

export default function App() {
  // Load Inter in the background — never blocks first render; text falls back
  // to the system font until the faces are ready.
  useFonts({
    Inter_400Regular,
    Inter_600SemiBold,
    Inter_700Bold,
    Inter_800ExtraBold,
  });

  const onNavReady = useCallback(() => {
    Linking.getInitialURL().then(handleDeepLink).catch(() => {});
  }, []);

  useEffect(() => {
    const sub = Linking.addEventListener('url', ({ url }) => handleDeepLink(url));
    return () => sub.remove();
  }, []);

  return (
    <SafeAreaProvider>
      <AuthProvider>
        <FavoritesProvider>
        <CartProvider>
          <NavigationContainer ref={navigationRef} onReady={onNavReady}>
            {/* expo-status-bar dropped the Android `backgroundColor` prop in SDK 56
                (edge-to-edge is always on); the bar is translucent over the app bg. */}
            <StatusBar style="light" />
            <RootNavigator />
            <OfflineBanner />
            <ToastProvider />
          </NavigationContainer>
        </CartProvider>
        </FavoritesProvider>
      </AuthProvider>
    </SafeAreaProvider>
  );
}
