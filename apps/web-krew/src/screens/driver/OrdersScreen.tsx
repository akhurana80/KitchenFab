import { useState, useEffect, useCallback, useRef } from 'react';
import { api } from '../../api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../components/Toast';
import { OrderSkeleton } from '../../components/Skeleton';
import { fmt, shortId } from '../../utils/format';
import type { DriverOrder } from '../../types';

type Incentive = {
  id: string;
  title: string;
  target_deliveries: number;
  reward_paise: number;
  status: string;
};

const ACTIVE_STATUSES = ['picked_up', 'on_the_way', 'accepted'];

const PROGRESS_STEPS = [
  { key: 'accepted',   label: 'Accepted'  },
  { key: 'picked_up',  label: 'Picked Up' },
  { key: 'on_the_way', label: 'En Route'  },
  { key: 'delivered',  label: 'Delivered' },
];

function stepIndex(status: string) {
  return PROGRESS_STEPS.findIndex(s => s.key === status);
}

function nextAction(status: string): { label: string; nextStatus: string } | null {
  if (status === 'accepted')   return { label: 'Mark Picked Up', nextStatus: 'picked_up'  };
  if (status === 'picked_up')  return { label: 'Mark En Route',  nextStatus: 'on_the_way' };
  if (status === 'on_the_way') return { label: 'Mark Delivered', nextStatus: 'delivered'  };
  return null;
}

function incentiveBadge(status: string) {
  if (status === 'completed') return 'bg-info/15 text-info';
  if (status === 'expired')   return 'bg-card text-muted';
  return 'bg-success/15 text-success'; // active
}

export default function OrdersScreen() {
  const { token } = useAuth();
  const { show }  = useToast();

  const [available, setAvailable]    = useState<DriverOrder[]>([]);
  const [active,    setActive]       = useState<DriverOrder[]>([]);
  const [incentives, setIncentives]  = useState<Incentive[]>([]);
  const [loading,   setLoading]      = useState(true);
  const [accepting, setAccepting]    = useState<string | null>(null);
  const [advancing, setAdvancing]    = useState<string | null>(null);
  const [locating,  setLocating]     = useState<string | null>(null);

  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const fetchAvailable = useCallback(async () => {
    if (!token) return;
    try {
      const orders = await api.availableDeliveryOrders(token);
      setAvailable(orders ?? []);
    } catch {
      // silent refresh
    }
  }, [token]);

  const fetchAll = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    try {
      const [allOrders, inc] = await Promise.all([
        api.myOrders(token),
        api.driverIncentives(token),
      ]);
      const filtered = (allOrders ?? []).filter(o => ACTIVE_STATUSES.includes(o.status));
      setActive(filtered);
      setIncentives(inc ?? []);
      await fetchAvailable();
    } catch (e) {
      show(e instanceof Error ? e.message : 'Failed to load orders', 'error');
    } finally {
      setLoading(false);
    }
  }, [token, fetchAvailable, show]);

  // Initial load
  useEffect(() => {
    void fetchAll();
  }, [fetchAll]);

  // Auto-refresh available orders every 10s
  useEffect(() => {
    intervalRef.current = setInterval(() => { void fetchAvailable(); }, 10_000);
    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current);
    };
  }, [fetchAvailable]);

  async function handleAccept(orderId: string) {
    if (!token || accepting) return;
    setAccepting(orderId);
    try {
      await api.acceptDeliveryOrder(token, orderId);
      show('Delivery accepted!', 'success');
      await fetchAll();
    } catch (e) {
      show(e instanceof Error ? e.message : 'Failed to accept order', 'error');
    } finally {
      setAccepting(null);
    }
  }

  async function handleAdvanceStatus(orderId: string, newStatus: string) {
    if (!token || advancing) return;
    setAdvancing(orderId);
    try {
      await api.updateOrderStatus(token, orderId, newStatus);
      show('Status updated', 'success');
      // Refresh active orders
      const allOrders = await api.myOrders(token);
      const filtered = (allOrders ?? []).filter(o => ACTIVE_STATUSES.includes(o.status));
      setActive(filtered);
    } catch (e) {
      show(e instanceof Error ? e.message : 'Failed to update status', 'error');
    } finally {
      setAdvancing(null);
    }
  }

  function handleShareLocation(orderId: string) {
    if (!token || !navigator.geolocation) {
      show('Geolocation not supported', 'error');
      return;
    }
    setLocating(orderId);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          await api.sendDriverLocation(token, orderId, pos.coords.latitude, pos.coords.longitude);
          show('Location shared', 'success');
        } catch (e) {
          show(e instanceof Error ? e.message : 'Failed to share location', 'error');
        } finally {
          setLocating(null);
        }
      },
      (err) => {
        show(`Location error: ${err.message}`, 'error');
        setLocating(null);
      },
      { enableHighAccuracy: true, timeout: 10_000 }
    );
  }

  // ── Loading ────────────────────────────────────────────────────────────────
  if (loading) {
    return (
      <div className="p-6 space-y-6">
        <div className="h-7 w-48 animate-pulse bg-card rounded-lg" />
        <div className="space-y-3">
          <OrderSkeleton />
          <OrderSkeleton />
        </div>
      </div>
    );
  }

  return (
    <div className="p-6 space-y-8">

      {/* ── Available Orders ─────────────────────────────────────────────────── */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-black text-text tracking-tight">Available Orders</h2>
          <button
            onClick={() => void fetchAvailable()}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-sub border border-border hover:border-muted hover:text-text transition-all"
          >
            <span>🔄</span>
            <span>Refresh</span>
          </button>
        </div>

        {available.length === 0 ? (
          <div className="bg-surface border border-border rounded-2xl p-10 flex flex-col items-center gap-4 text-center">
            <div className="text-5xl">🛵</div>
            <div>
              <p className="text-base font-bold text-text mb-1">No available orders right now</p>
              <p className="text-sm text-sub">New orders will appear here automatically.</p>
            </div>
            <button
              onClick={() => void fetchAvailable()}
              className="px-5 py-2.5 rounded-xl text-sm font-bold text-white bg-success hover:bg-success/90 transition-all"
            >
              Refresh
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            {available.map(order => (
              <AvailableOrderCard
                key={order.id}
                order={order}
                accepting={accepting === order.id}
                onAccept={() => void handleAccept(order.id)}
              />
            ))}
          </div>
        )}
      </section>

      {/* ── Active Deliveries ─────────────────────────────────────────────────── */}
      <section className="space-y-4">
        <h2 className="text-lg font-black text-text tracking-tight">Active Delivery</h2>

        {active.length === 0 ? (
          <div className="bg-surface border border-border rounded-xl p-6 text-center">
            <p className="text-sm text-muted">No active deliveries.</p>
          </div>
        ) : (
          <div className="space-y-3">
            {active.map(order => (
              <ActiveDeliveryCard
                key={order.id}
                order={order}
                advancing={advancing === order.id}
                locating={locating === order.id}
                onAdvance={(status) => void handleAdvanceStatus(order.id, status)}
                onShareLocation={() => handleShareLocation(order.id)}
              />
            ))}
          </div>
        )}
      </section>

      {/* ── Driver Incentives ─────────────────────────────────────────────────── */}
      {incentives.length > 0 && (
        <section className="space-y-4">
          <h2 className="text-lg font-black text-text tracking-tight">Driver Incentives</h2>
          <div className="space-y-3">
            {incentives.map(inc => (
              <div key={inc.id} className="bg-surface border border-border rounded-xl p-4 flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <p className="text-sm font-bold text-text truncate">{inc.title}</p>
                  <p className="text-xs text-sub mt-0.5">
                    Complete {inc.target_deliveries} deliveries · Earn {fmt(inc.reward_paise)}
                  </p>
                </div>
                <span className={`flex-shrink-0 text-xs font-bold px-2.5 py-1 rounded-full capitalize ${incentiveBadge(inc.status)}`}>
                  {inc.status}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

// ── Available Order Card ───────────────────────────────────────────────────────

type AvailableCardProps = {
  order: DriverOrder;
  accepting: boolean;
  onAccept: () => void;
};

function AvailableOrderCard({ order, accepting, onAccept }: AvailableCardProps) {
  return (
    <div className="bg-surface border border-border rounded-2xl p-4 space-y-3 hover:border-muted transition-all">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-semibold text-muted uppercase tracking-wider mb-1">
            #{shortId(order.id)}
          </p>
          <p className="text-sm font-bold text-text truncate">{order.restaurant_name}</p>
          <p className="text-xs text-sub mt-0.5 truncate">📍 {order.delivery_address}</p>
        </div>
        <div className="flex-shrink-0 text-right">
          <p className="text-lg font-black text-success">{fmt(order.total_paise)}</p>
        </div>
      </div>
      <button
        onClick={onAccept}
        disabled={accepting}
        className="w-full py-2.5 rounded-xl text-sm font-bold text-white bg-success hover:bg-success/90 disabled:opacity-50 transition-all"
      >
        {accepting ? 'Accepting…' : 'Accept Delivery'}
      </button>
    </div>
  );
}

// ── Active Delivery Card ───────────────────────────────────────────────────────

type ActiveCardProps = {
  order: DriverOrder;
  advancing: boolean;
  locating: boolean;
  onAdvance: (status: string) => void;
  onShareLocation: () => void;
};

function ActiveDeliveryCard({ order, advancing, locating, onAdvance, onShareLocation }: ActiveCardProps) {
  const current = stepIndex(order.status);
  const action  = nextAction(order.status);

  return (
    <div className="bg-surface border border-success/30 rounded-2xl p-4 space-y-4">
      {/* Header */}
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-semibold text-muted uppercase tracking-wider mb-1">
            #{shortId(order.id)}
          </p>
          <p className="text-sm font-bold text-text truncate">{order.restaurant_name}</p>
          <p className="text-xs text-sub mt-0.5 truncate">📍 {order.delivery_address}</p>
        </div>
        <div className="flex-shrink-0 text-right">
          <p className="text-lg font-black text-warning">{fmt(order.total_paise)}</p>
        </div>
      </div>

      {/* Progress Steps */}
      <div className="relative flex items-center justify-between">
        {/* Connecting line */}
        <div className="absolute left-4 right-4 top-4 h-0.5 bg-border" />
        <div
          className="absolute left-4 top-4 h-0.5 bg-success transition-all"
          style={{ width: current <= 0 ? '0%' : `${(current / (PROGRESS_STEPS.length - 1)) * 100}%` }}
        />

        {PROGRESS_STEPS.map((step, i) => {
          const done    = i < current;
          const isCurrent = i === current;
          return (
            <div key={step.key} className="relative flex flex-col items-center gap-1.5 z-10">
              <div
                className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold transition-all ${
                  done
                    ? 'bg-success text-white'
                    : isCurrent
                    ? 'bg-success/20 border-2 border-success text-success'
                    : 'bg-card border-2 border-border text-muted'
                }`}
              >
                {done ? '✓' : i + 1}
              </div>
              <span className={`text-xs font-semibold whitespace-nowrap ${isCurrent ? 'text-success' : done ? 'text-sub' : 'text-muted'}`}>
                {step.label}
              </span>
            </div>
          );
        })}
      </div>

      {/* Action Buttons */}
      <div className="flex gap-2 pt-1">
        {action && (
          <button
            onClick={() => onAdvance(action.nextStatus)}
            disabled={advancing}
            className="flex-1 py-2.5 rounded-xl text-sm font-bold text-white bg-success hover:bg-success/90 disabled:opacity-50 transition-all"
          >
            {advancing ? 'Updating…' : action.label}
          </button>
        )}
        {order.status !== 'delivered' && (
          <button
            onClick={onShareLocation}
            disabled={locating}
            className="flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-sm font-semibold border border-border text-sub hover:border-muted hover:text-text disabled:opacity-50 transition-all"
          >
            <span>📡</span>
            <span>{locating ? 'Sharing…' : 'Share Location'}</span>
          </button>
        )}
      </div>
    </div>
  );
}
