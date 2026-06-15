import { useState, useEffect, useCallback, useRef } from 'react';
import { api } from '../../api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../components/Toast';
import { OrderSkeleton } from '../../components/Skeleton';
import { useFocusTrap } from '../../hooks/useFocusTrap';
import { fmt, shortId } from '../../utils/format';
import {
  Bike, RefreshCw, MapPin, Check, Navigation, Spinner, Clock, X, ChevronRight, Wallet, Package,
} from '../../components/icons';
import LiveTrackingMap from '../../components/LiveTrackingMap';
import type { DriverOrder, WalletSummary } from '../../types';

type Incentive = {
  id: string;
  title: string;
  target_deliveries: number;
  reward_paise: number;
  status: string;
};

const ACTIVE_STATUSES = ['accepted', 'ready', 'picked_up', 'out_for_delivery'];

const PROGRESS_STEPS = [
  { key: 'accepted',        label: 'Accepted'  },
  { key: 'picked_up',       label: 'Picked Up' },
  { key: 'out_for_delivery',label: 'En Route'  },
  { key: 'delivered',       label: 'Delivered' },
];

function stepIndex(status: string) {
  const idx = PROGRESS_STEPS.findIndex(s => s.key === status);
  return idx === -1 ? 0 : idx;
}

function nextAction(status: string): { label: string; nextStatus: string } | null {
  if (status === 'accepted' || status === 'ready') return { label: 'Mark Picked Up',  nextStatus: 'picked_up'        };
  if (status === 'picked_up')                      return { label: 'Mark En Route',   nextStatus: 'out_for_delivery' };
  if (status === 'out_for_delivery')               return { label: 'Mark Delivered',  nextStatus: 'delivered'        };
  return null;
}

export default function OrdersScreen() {
  const { token } = useAuth();
  const { show }  = useToast();

  const [approvalStatus, setApprovalStatus] = useState<string | null>(null);
  const [available,   setAvailable]   = useState<DriverOrder[]>([]);
  const [active,      setActive]      = useState<DriverOrder[]>([]);
  const [incentives,  setIncentives]  = useState<Incentive[]>([]);
  const [wallet,      setWallet]      = useState<WalletSummary | null>(null);
  const [loading,     setLoading]     = useState(true);
  const [accepting,   setAccepting]   = useState<string | null>(null);
  const [advancing,   setAdvancing]   = useState<string | null>(null);
  const [locating,    setLocating]    = useState<string | null>(null);
  const [selectedIncentive, setSelectedIncentive] = useState<Incentive | null>(null);

  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const fetchAvailable = useCallback(async () => {
    if (!token) return;
    try {
      const orders = await api.availableDeliveryOrders(token);
      setAvailable((orders ?? []).filter(o => ['accepted', 'ready'].includes(o.status)));
    } catch { /* silent */ }
  }, [token]);

  const fetchAll = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    try {
      const [allOrders, inc, walletRes, onboardingRes] = await Promise.allSettled([
        api.myOrders(token),
        api.driverIncentives(token),
        api.walletSummary(token),
        api.myDriverOnboarding(token),
      ]);
      if (allOrders.status === 'fulfilled')   setActive((allOrders.value ?? []).filter(o => ACTIVE_STATUSES.includes(o.status)));
      if (inc.status === 'fulfilled')         setIncentives(inc.value ?? []);
      if (walletRes.status === 'fulfilled')   setWallet(walletRes.value ?? null);
      if (onboardingRes.status === 'fulfilled') setApprovalStatus(onboardingRes.value?.approval_status ?? 'none');
      else setApprovalStatus('none');
      await fetchAvailable();
    } catch (e) {
      show(e instanceof Error ? e.message : 'Failed to load orders', 'error');
    } finally {
      setLoading(false);
    }
  }, [token, fetchAvailable, show]);

  useEffect(() => { void fetchAll(); }, [fetchAll]);

  useEffect(() => {
    intervalRef.current = setInterval(() => { void fetchAvailable(); }, 10_000);
    return () => { if (intervalRef.current) clearInterval(intervalRef.current); };
  }, [fetchAvailable]);

  async function handleAccept(orderId: string) {
    if (!token || accepting) return;
    setAccepting(orderId);
    try {
      await api.acceptDeliveryOrder(token, orderId);
      show('Delivery accepted!', 'success');
      await fetchAll();
    } catch (e) { show(e instanceof Error ? e.message : 'Failed to accept order', 'error'); }
    finally { setAccepting(null); }
  }

  async function handleAdvanceStatus(orderId: string, newStatus: string) {
    if (!token || advancing) return;
    setAdvancing(orderId);
    try {
      await api.updateOrderStatus(token, orderId, newStatus);
      if (newStatus === 'delivered') show('Delivery complete!', 'success');
      else show('Status updated', 'success');
      const allOrders = await api.myOrders(token);
      setActive((allOrders ?? []).filter(o => ACTIVE_STATUSES.includes(o.status)));
    } catch (e) { show(e instanceof Error ? e.message : 'Failed to update status', 'error'); }
    finally { setAdvancing(null); }
  }

  function handleShareLocation(orderId: string) {
    if (!token || !navigator.geolocation) { show('Geolocation not supported', 'error'); return; }
    setLocating(orderId);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          await api.sendDriverLocation(token, orderId, pos.coords.latitude, pos.coords.longitude);
          show('Location shared', 'success');
        } catch (e) { show(e instanceof Error ? e.message : 'Failed to share location', 'error'); }
        finally { setLocating(null); }
      },
      (err) => { show(`Location error: ${err.message}`, 'error'); setLocating(null); },
      { enableHighAccuracy: true, timeout: 10_000 },
    );
  }

  const todayDeliveries = wallet ? parseInt(wallet.earnings.deliveries, 10) || 0 : 0;
  const todayEarnings   = wallet ? parseInt(wallet.earnings.earned_paise, 10) || 0 : 0;

  // ── Not approved gate ────────────────────────────────────────────────────────
  if (approvalStatus !== null && approvalStatus !== 'approved') {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] p-8 text-center gap-4 animate-page-in">
        <div className="icon-chip w-16 h-16 rounded-2xl bg-warning/15 text-warning">
          <Clock size={30} />
        </div>
        <h2 className="text-xl font-black text-text">
          {approvalStatus === 'none' ? 'Complete Onboarding' : 'Approval Pending'}
        </h2>
        <p className="text-sm text-sub max-w-xs leading-relaxed">
          {approvalStatus === 'none'
            ? 'Go to the Onboarding tab to submit your details before accepting deliveries.'
            : "Your application is under review. You'll be notified once approved — usually within 24 hours."}
        </p>
      </div>
    );
  }

  // ── Loading ──────────────────────────────────────────────────────────────────
  if (loading) {
    return (
      <div className="p-6 space-y-6">
        <div className="grid grid-cols-2 gap-3">
          <div className="h-20 animate-pulse bg-card rounded-2xl" />
          <div className="h-20 animate-pulse bg-card rounded-2xl" />
        </div>
        <div className="h-7 w-48 animate-pulse bg-card rounded-lg" />
        <div className="space-y-3">
          <OrderSkeleton />
          <OrderSkeleton />
        </div>
      </div>
    );
  }

  return (
    <>
      {/* ── Incentive detail modal ───────────────────────────────────────────── */}
      {selectedIncentive && (
        <IncentiveModal
          incentive={selectedIncentive}
          todayDeliveries={todayDeliveries}
          onClose={() => setSelectedIncentive(null)}
        />
      )}

      <div className="p-6 space-y-8 animate-page-in">

        {/* ── Today's stats ──────────────────────────────────────────────────── */}
        <div className="grid grid-cols-2 gap-3">
          <div className="card card-hover p-4 flex items-center justify-between gap-3">
            <div>
              <p className="text-2xl font-black text-text tabular-nums">{todayDeliveries}</p>
              <p className="text-xs text-muted mt-1">Today's Deliveries</p>
            </div>
            <span className="icon-chip bg-info/15 text-info">
              <Package size={18} />
            </span>
          </div>
          <div className="card card-hover p-4 border-success/30 flex items-center justify-between gap-3">
            <div>
              <p className="text-2xl font-black text-success tabular-nums">{fmt(todayEarnings)}</p>
              <p className="text-xs text-muted mt-1">Today's Earnings</p>
            </div>
            <span className="icon-chip bg-success/15 text-success">
              <Wallet size={18} />
            </span>
          </div>
        </div>

        {/* ── Active Delivery ────────────────────────────────────────────────── */}
        {active.length > 0 && (
          <section className="space-y-3">
            <h2 className="text-lg font-black text-text tracking-tight">Active Delivery</h2>
            {active.map(order => (
              <ActiveDeliveryCard
                key={order.id}
                order={order}
                token={token}
                advancing={advancing === order.id}
                locating={locating === order.id}
                onAdvance={(status) => void handleAdvanceStatus(order.id, status)}
                onShareLocation={() => handleShareLocation(order.id)}
              />
            ))}
          </section>
        )}

        {/* ── Available Orders ───────────────────────────────────────────────── */}
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <h2 className="text-lg font-black text-text tracking-tight">Available Orders</h2>
              {available.length > 0 && (
                <span className="flex items-center gap-1.5 px-2.5 py-0.5 bg-primary/15 border border-primary/30 rounded-full text-xs font-bold text-primary tabular-nums">
                  <span className="w-1.5 h-1.5 rounded-full bg-primary pulse-dot" />
                  {available.length}
                </span>
              )}
            </div>
            <button onClick={() => void fetchAvailable()} className="btn-secondary btn-sm">
              <RefreshCw size={14} />
              Refresh
            </button>
          </div>

          {available.length === 0 ? (
            <div className="card p-10 flex flex-col items-center gap-4 text-center">
              <div className="icon-chip w-16 h-16 rounded-2xl bg-card text-muted">
                <Bike size={30} />
              </div>
              <div>
                <p className="text-base font-bold text-text mb-1">No orders nearby</p>
                <p className="text-sm text-sub">Stay online — orders will appear here.</p>
              </div>
              <button onClick={() => void fetchAvailable()} className="btn-success">
                <RefreshCw size={16} />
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

        {/* ── Incentives ─────────────────────────────────────────────────────── */}
        {incentives.length > 0 && (
          <section className="space-y-3">
            <h2 className="text-lg font-black text-text tracking-tight">Incentives</h2>
            {incentives.map(inc => (
              <IncentiveCard
                key={inc.id}
                incentive={inc}
                todayDeliveries={todayDeliveries}
                onClick={() => setSelectedIncentive(inc)}
              />
            ))}
          </section>
        )}
      </div>
    </>
  );
}

// ── Available Order Card ─────────────────────────────────────────────────────

function AvailableOrderCard({ order, accepting, onAccept }: {
  order: DriverOrder; accepting: boolean; onAccept: () => void;
}) {
  const BASE_PAISE  = 2500;
  const commission  = Math.round(order.total_paise * 0.1);
  const estimated   = BASE_PAISE + commission;

  return (
    <div className="card card-hover p-4 space-y-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2 mb-1">
            <span className="text-xs font-bold px-1.5 py-0.5 bg-primary/15 border border-primary/30 rounded text-primary">NEW</span>
            <span className="text-xs font-mono text-muted">#{shortId(order.id)}</span>
          </div>
          <p className="text-sm font-bold text-text truncate">{order.restaurant_name}</p>
          <p className="text-xs text-sub mt-0.5 truncate flex items-center gap-1">
            <MapPin size={11} className="text-muted" />
            {order.delivery_address}
          </p>
        </div>
        <div className="flex-shrink-0 text-right">
          <p className="text-lg font-black text-success tabular-nums">+{fmt(estimated)}</p>
          <p className="text-xs text-muted">₹25 base + 10%</p>
        </div>
      </div>
      <button onClick={onAccept} disabled={accepting} className="btn-primary w-full">
        {accepting ? (
          <>
            <Spinner size={16} />
            <span>Accepting…</span>
          </>
        ) : (
          <>
            <Check size={16} />
            <span>Accept Delivery</span>
          </>
        )}
      </button>
    </div>
  );
}

// ── Active Delivery Card ─────────────────────────────────────────────────────

function ActiveDeliveryCard({ order, token, advancing, locating, onAdvance, onShareLocation }: {
  order: DriverOrder; token: string | null; advancing: boolean; locating: boolean;
  onAdvance: (status: string) => void; onShareLocation: () => void;
}) {
  const current = stepIndex(order.status);
  const action  = nextAction(order.status);
  const [showMap, setShowMap] = useState(false);

  const pickup  = order.restaurant_lat && order.restaurant_lng
    ? { lat: Number(order.restaurant_lat), lng: Number(order.restaurant_lng) } : null;
  const dropoff = order.delivery_lat && order.delivery_lng
    ? { lat: Number(order.delivery_lat), lng: Number(order.delivery_lng) } : null;
  const hasMap  = !!(dropoff || pickup);

  return (
    <div className="bg-surface border border-success/30 rounded-2xl p-4 space-y-4">
      {/* Header */}
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2 mb-1">
            <span className="w-2 h-2 rounded-full bg-success animate-pulse" />
            <span className="text-xs font-bold text-success">Active Delivery</span>
            <span className="text-xs font-mono text-muted">#{shortId(order.id)}</span>
          </div>
          <p className="text-sm font-bold text-text truncate">{order.restaurant_name}</p>
        </div>
        <p className="text-lg font-black text-text flex-shrink-0">{fmt(order.total_paise)}</p>
      </div>

      {/* Addresses */}
      <div className="bg-bg rounded-xl p-3 space-y-2">
        <div className="flex gap-3">
          <span className="w-2.5 h-2.5 rounded-full bg-warning flex-shrink-0 mt-0.5" />
          <div className="min-w-0">
            <p className="text-xs font-bold text-muted uppercase tracking-wider">Pick Up</p>
            <p className="text-sm font-semibold text-text">{order.restaurant_name}</p>
            {order.restaurant_address && <p className="text-xs text-sub">{order.restaurant_address}</p>}
          </div>
        </div>
        <div className="w-0.5 h-3 bg-border ml-1" />
        <div className="flex gap-3">
          <span className="w-2.5 h-2.5 rounded-full bg-success flex-shrink-0 mt-0.5" />
          <div className="min-w-0">
            <p className="text-xs font-bold text-muted uppercase tracking-wider">Drop Off</p>
            <p className="text-sm font-semibold text-text truncate">{order.delivery_address}</p>
          </div>
        </div>
      </div>

      {/* Live map */}
      {hasMap && (
        <div className="space-y-2">
          <button
            type="button"
            onClick={() => setShowMap(v => !v)}
            className="flex items-center gap-1.5 text-xs font-semibold text-sub hover:text-text transition-all"
          >
            <MapPin size={14} /> {showMap ? 'Hide map' : 'Show map'}
          </button>
          {showMap && (
            <LiveTrackingMap
              orderId={order.id}
              token={token}
              pickup={pickup}
              dropoff={dropoff}
              height={200}
            />
          )}
        </div>
      )}

      {/* Progress Steps */}
      <div className="relative flex items-center justify-between px-1">
        <div className="absolute left-4 right-4 top-4 h-0.5 bg-border" />
        <div
          className="absolute left-4 top-4 h-0.5 bg-success transition-all"
          style={{ width: current <= 0 ? '0%' : `${(current / (PROGRESS_STEPS.length - 1)) * 100}%` }}
        />
        {PROGRESS_STEPS.map((step, i) => {
          const done    = i < current;
          const isCurr  = i === current;
          return (
            <div key={step.key} className="relative flex flex-col items-center gap-1.5 z-10">
              <div className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold transition-all ${
                done    ? 'bg-success text-white'
                : isCurr ? 'bg-success/20 border-2 border-success text-success'
                : 'bg-card border-2 border-border text-muted'
              }`}>
                {done ? '✓' : i + 1}
              </div>
              <span className={`text-xs font-semibold whitespace-nowrap ${isCurr ? 'text-success' : done ? 'text-sub' : 'text-muted'}`}>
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
            📡 {locating ? 'Sharing…' : 'Share Location'}
          </button>
        )}
      </div>
    </div>
  );
}

// ── Incentive Card ───────────────────────────────────────────────────────────

function IncentiveCard({ incentive, todayDeliveries, onClick }: {
  incentive: Incentive; todayDeliveries: number; onClick: () => void;
}) {
  const isActive  = incentive.status === 'active';
  const progress  = Math.min(todayDeliveries / Math.max(incentive.target_deliveries, 1), 1);
  const remaining = Math.max(incentive.target_deliveries - todayDeliveries, 0);

  return (
    <button
      onClick={onClick}
      className={`w-full text-left bg-surface border rounded-xl p-4 space-y-3 hover:border-muted transition-all ${isActive ? 'border-success/30' : 'border-border'}`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-bold text-text">{incentive.title}</p>
          <p className="text-xs text-sub mt-0.5">
            Complete {incentive.target_deliveries} deliveries to earn this reward
          </p>
        </div>
        <p className="text-base font-black text-success flex-shrink-0">{fmt(incentive.reward_paise)}</p>
      </div>

      {isActive && (
        <div className="space-y-1.5">
          <div className="w-full h-1.5 bg-card rounded-full overflow-hidden">
            <div
              className="h-full bg-success rounded-full transition-all"
              style={{ width: `${Math.round(progress * 100)}%` }}
            />
          </div>
          <div className="flex items-center justify-between">
            <span className="text-xs text-muted">{todayDeliveries}/{incentive.target_deliveries} deliveries</span>
            <span className={`text-xs font-semibold ${remaining === 0 ? 'text-success' : 'text-warning'}`}>
              {remaining === 0 ? 'Done! 🎉' : `${remaining} more`}
            </span>
          </div>
        </div>
      )}

      <div className="flex items-center justify-between">
        <span className={`text-xs font-bold px-2.5 py-0.5 rounded-full capitalize ${
          isActive ? 'bg-success/15 text-success' : 'bg-card text-sub'
        }`}>
          {isActive ? '● Active' : '✓ Completed'}
        </span>
        <span className="text-xs text-muted">Tap for details ›</span>
      </div>
    </button>
  );
}

// ── Incentive Detail Modal ────────────────────────────────────────────────────

function IncentiveModal({ incentive, todayDeliveries, onClose }: {
  incentive: Incentive; todayDeliveries: number; onClose: () => void;
}) {
  const isActive   = incentive.status === 'active';
  const progress   = Math.min(todayDeliveries / Math.max(incentive.target_deliveries, 1), 1);
  const remaining  = Math.max(incentive.target_deliveries - todayDeliveries, 0);
  const progressPct = Math.round(progress * 100);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center p-4 sm:items-center" onClick={e => e.target === e.currentTarget && onClose()}>
      <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={onClose} />
      <div className="relative bg-surface border border-border rounded-2xl w-full max-w-md shadow-2xl space-y-5 p-6">
        <div className="flex items-start justify-between gap-4">
          <h2 className="text-lg font-black text-text">{incentive.title}</h2>
          <button onClick={onClose} className="text-muted hover:text-text text-2xl leading-none flex-shrink-0">×</button>
        </div>

        {/* Reward hero */}
        <div className="bg-bg rounded-2xl p-6 text-center">
          <p className="text-xs font-bold text-muted uppercase tracking-widest mb-2">Reward</p>
          <p className="text-4xl font-black text-success">{fmt(incentive.reward_paise)}</p>
        </div>

        <span className={`inline-flex items-center gap-2 px-4 py-2 rounded-full text-sm font-bold border ${
          isActive ? 'bg-success/15 border-success/30 text-success' : 'bg-card border-border text-sub'
        }`}>
          {isActive ? '● Active — Earn this reward today!' : '✓ Completed'}
        </span>

        {/* Stats */}
        <div className="bg-surface border border-border rounded-xl divide-y divide-border">
          <div className="flex items-center justify-between px-4 py-3">
            <span className="text-sm text-sub">Target Deliveries</span>
            <span className="text-sm font-bold text-text">{incentive.target_deliveries}</span>
          </div>
          <div className="flex items-center justify-between px-4 py-3">
            <span className="text-sm text-sub">Today's Deliveries</span>
            <span className="text-sm font-bold text-success">{todayDeliveries}</span>
          </div>
          {isActive && (
            <div className="flex items-center justify-between px-4 py-3">
              <span className="text-sm text-sub">Remaining</span>
              <span className={`text-sm font-bold ${remaining === 0 ? 'text-success' : 'text-warning'}`}>
                {remaining === 0 ? 'Done! 🎉' : `${remaining} more`}
              </span>
            </div>
          )}
        </div>

        {/* Progress bar */}
        {isActive && (
          <div className="space-y-2">
            <div className="w-full h-3 bg-card rounded-full overflow-hidden">
              <div
                className={`h-full rounded-full transition-all ${remaining === 0 ? 'bg-success' : 'bg-success'}`}
                style={{ width: `${progressPct}%` }}
              />
            </div>
            <p className={`text-sm font-bold text-center ${remaining === 0 ? 'text-success' : 'text-success'}`}>
              {progressPct}% complete
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
