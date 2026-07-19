import { useCallback, useState } from 'react';
import type { NavigationProp } from '@react-navigation/native';
import { api } from '../api';
import { useCart, OrderTypeAvailability } from '../context/CartContext';
import { showToast } from '../components/Toast';
import { errorFeedback, successFeedback } from '../utils/haptics';

/**
 * Reorder that routes through Checkout + payment instead of silently creating an
 * order. Fetches a cart-ready snapshot of the past order, loads it into the cart,
 * and navigates to the Home stack's Checkout screen. Works from any tab's stack —
 * navigation.getParent() resolves to the tab navigator in every case.
 *
 * Returns `run(orderId)` and a `pendingId` so callers can show a per-row spinner.
 */
export function useReorderToCart(navigation: NavigationProp<any>) {
  const { loadCart } = useCart();
  const [pendingId, setPendingId] = useState<string | null>(null);

  const run = useCallback(async (orderId: string) => {
    setPendingId(orderId);
    try {
      const data = await api.reorderItems(orderId);
      const supports: OrderTypeAvailability = {
        delivery: data.supports.delivery,
        pickup: data.supports.pickup,
        dine_in: data.supports.dine_in,
        quick_dine_in: data.supports.quick_dine_in,
      };
      if (!supports.delivery && !supports.pickup && !supports.dine_in && !supports.quick_dine_in) {
        errorFeedback();
        showToast({ message: 'This restaurant is not accepting orders right now.', type: 'error' });
        return;
      }
      loadCart({
        restaurantId: data.restaurantId,
        restaurantName: data.restaurantName,
        lines: data.items.map(i => ({
          menuItemId: i.menuItemId ?? i.name, // stable key fallback if the menu item was removed
          name: i.name,
          quantity: i.quantity,
          pricePaise: i.pricePaise,
          isVeg: i.isVeg,
          photoUrl: i.photoUrl,
          modifiers: i.modifiers,
        })),
        supports,
        charges: {
          gstFoodPercent: data.charges.gstFoodPercent,
          gstServicesPercent: data.charges.gstServicesPercent,
          deliveryFeePaise: data.charges.deliveryFeePaise,
          freeDeliveryAbovePaise: data.charges.freeDeliveryAbovePaise,
          platformFeePaise: data.charges.platformFeePaise,
          platformMinPaise: data.charges.platformMinPaise,
        },
        packagingPaise: data.packagingPaise,
      });
      successFeedback();
      navigation.getParent()?.navigate('HomeTab', { screen: 'Checkout' });
    } catch (e) {
      errorFeedback();
      showToast({ message: e instanceof Error ? e.message : 'Could not reorder', type: 'error' });
    } finally {
      setPendingId(null);
    }
  }, [loadCart, navigation]);

  return { run, pendingId };
}
