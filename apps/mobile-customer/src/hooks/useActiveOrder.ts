import { useCallback, useEffect, useRef, useState } from 'react';
import { api, OrderSummary } from '../api';
import { useAuth } from '../context/AuthContext';

const TERMINAL = new Set(['delivered', 'cancelled', 'picked_up', 'completed']);

export function useActiveOrder() {
  const { token } = useAuth();
  const [activeOrder, setActiveOrder] = useState<OrderSummary | null>(null);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const refresh = useCallback(async () => {
    if (!token) return;
    try {
      const orders = await api.getOrders();
      const active = orders.find(o => !TERMINAL.has(o.status.toLowerCase())) ?? null;
      setActiveOrder(active);
    } catch {}
  }, [token]);

  useEffect(() => {
    refresh();
    intervalRef.current = setInterval(refresh, 60000);
    return () => { if (intervalRef.current) clearInterval(intervalRef.current); };
  }, [refresh]);

  return { activeOrder, hasActiveOrder: !!activeOrder, refresh };
}
