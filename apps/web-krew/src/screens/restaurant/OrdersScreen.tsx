import { useState, useEffect, useRef, useCallback } from 'react';
import { api } from '../../api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../components/Toast';
import OrderDetailModal from '../../components/OrderDetailModal';
import { OrderSkeleton } from '../../components/Skeleton';
import { fmt, timeAgo, elapsedMinutes, toWhatsApp, shortId } from '../../utils/format';
import type { RestaurantOrder } from '../../types';

// ─── Types ────────────────────────────────────────────────────────────────────

type Tab = 'delivery' | 'pickup' | 'dine_in' | 'quick_dine_in' | 'history';
type HistoryFilter = 'all' | 'delivery' | 'pickup' | 'dine_in' | 'quick_dine_in';

type HistoryPage = {
  items: RestaurantOrder[];
  total: number;
  page: number;
  totalPages: number;
};

// ─── Constants ────────────────────────────────────────────────────────────────

const POLL_INTERVAL = 15_000;
const PREP_TIME_OPTIONS = [5, 10, 15, 20, 30];

const STATUS_COLOR: Record<string, string> = {
  pending:    'bg-yellow-500/20 text-yellow-400 border-yellow-500/30',
  created:    'bg-yellow-500/20 text-yellow-400 border-yellow-500/30',
  table_requested: 'bg-yellow-500/20 text-yellow-400 border-yellow-500/30',
  accepted:   'bg-blue-500/20 text-blue-400 border-blue-500/30',
  preparing:  'bg-blue-500/20 text-blue-400 border-blue-500/30',
  ready:      'bg-green-500/20 text-green-400 border-green-500/30',
  completed:  'bg-green-500/20 text-green-400 border-green-500/30',
  delivered:  'bg-green-500/20 text-green-400 border-green-500/30',
  cancelled:  'bg-red-500/20 text-red-400 border-red-500/30',
  picked_up:  'bg-purple-500/20 text-purple-400 border-purple-500/30',
  on_the_way: 'bg-purple-500/20 text-purple-400 border-purple-500/30',
};

function needsAction(o: RestaurantOrder): boolean {
  return ['pending', 'created', 'table_requested', 'dine_in_arrived',
    ...(o.order_type === 'pickup' ? ['on_the_way'] : [])
  ].includes(o.status);
}

function orderTypeLabel(o: RestaurantOrder): string {
  switch (o.order_type) {
    case 'delivery':      return '🛵 Delivery';
    case 'pickup':        return '🏪 Pickup';
    case 'dine_in': {
      const parts = ['🍽️ Dine-In'];
      if (o.party_size)  parts.push(`${o.party_size} guests`);
      if (o.scheduled_at) {
        const d = new Date(o.scheduled_at);
        parts.push(d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true }));
      }
      return parts.join(' · ');
    }
    case 'quick_dine_in': {
      const parts = ['⚡ Quick Dine-In'];
      if (o.table_number) parts.push(`T${o.table_number}`);
      return parts.join(' · ');
    }
    default: return '';
  }
}

function isDeliveryOrPickup(o: RestaurantOrder): boolean {
  return o.order_type === 'delivery' || o.order_type === 'pickup';
}

function isDineIn(o: RestaurantOrder): boolean {
  return o.order_type === 'dine_in' || o.order_type === 'quick_dine_in';
}

// ─── Main Screen ──────────────────────────────────────────────────────────────

export default function OrdersScreen() {
  const { token } = useAuth();
  const { show } = useToast();

  const [restaurantId, setRestaurantId] = useState<string | null>(null);
  const [orders, setOrders] = useState<RestaurantOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<Tab>('delivery');
  const [historyTypeFilter, setHistoryTypeFilter] = useState<HistoryFilter>('all');
  const [refreshing, setRefreshing] = useState(false);

  // History
  const [history, setHistory] = useState<RestaurantOrder[]>([]);
  const [historyPage, setHistoryPage] = useState(1);
  const [historyTotalPages, setHistoryTotalPages] = useState(1);
  const [historyTotal, setHistoryTotal] = useState(0);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyLoadingMore, setHistoryLoadingMore] = useState(false);

  // Detail modal
  const [detailOrderId, setDetailOrderId] = useState<string | null>(null);

  // Send-bill modal
  const [billOrderId, setBillOrderId] = useState<string | null>(null);

  // Serve & charge confirm
  const [serveConfirmId, setServeConfirmId] = useState<string | null>(null);

  // Busy / action in progress
  const [busyOrderIds, setBusyOrderIds] = useState<Set<string>>(new Set());

  // Prep time dropdowns open state
  const [prepDropdownId, setPrepDropdownId] = useState<string | null>(null);

  // Previous action-needed IDs for vibration detection
  const prevActionIds = useRef<Set<string>>(new Set());

  // ── Load restaurant ──────────────────────────────────────────────────────────
  useEffect(() => {
    if (!token) return;
    api.myRestaurants(token)
      .then(rs => {
        if (rs && rs.length > 0) setRestaurantId(rs[0].id);
      })
      .catch(e => show(e instanceof Error ? e.message : 'Failed to load restaurant', 'error'));
  }, [token]);

  // ── Fetch live orders ────────────────────────────────────────────────────────
  const fetchOrders = useCallback(async (quiet = false) => {
    if (!token || !restaurantId) return;
    if (!quiet) setLoading(true);
    else setRefreshing(true);
    try {
      const data = await api.restaurantOrders(token, restaurantId);
      const incoming = data ?? [];
      setOrders(incoming);

      // Vibrate on new action-needed orders
      const currentActionIds = new Set(incoming.filter(needsAction).map(o => o.id));
      const isNew = [...currentActionIds].some(id => !prevActionIds.current.has(id));
      if (isNew && prevActionIds.current.size > 0) {
        try { navigator.vibrate?.([200, 100, 200]); } catch {}
      }
      prevActionIds.current = currentActionIds;
    } catch (e) {
      if (!quiet) show(e instanceof Error ? e.message : 'Failed to load orders', 'error');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [token, restaurantId]);

  useEffect(() => {
    if (!restaurantId) return;
    fetchOrders(false);
  }, [restaurantId, fetchOrders]);

  // ── Auto-poll every 15s ──────────────────────────────────────────────────────
  useEffect(() => {
    if (!restaurantId) return;
    const id = setInterval(() => fetchOrders(true), POLL_INTERVAL);
    return () => clearInterval(id);
  }, [restaurantId, fetchOrders]);

  // ── Load history when tab switches ──────────────────────────────────────────
  const fetchHistory = useCallback(async (page: number, append = false) => {
    if (!token || !restaurantId) return;
    if (append) setHistoryLoadingMore(true);
    else setHistoryLoading(true);
    try {
      const res: HistoryPage = await api.restaurantOrdersHistory(token, restaurantId, page);
      setHistoryPage(res.page);
      setHistoryTotalPages(res.totalPages);
      setHistoryTotal(res.total);
      setHistory(prev => append ? [...prev, ...(res.items ?? [])] : (res.items ?? []));
    } catch (e) {
      show(e instanceof Error ? e.message : 'Failed to load history', 'error');
    } finally {
      setHistoryLoading(false);
      setHistoryLoadingMore(false);
    }
  }, [token, restaurantId]);

  useEffect(() => {
    if (activeTab === 'history' && restaurantId) {
      setHistory([]);
      fetchHistory(1, false);
    }
  }, [activeTab, restaurantId]);

  // ── Helpers ──────────────────────────────────────────────────────────────────
  function setBusy(id: string, busy: boolean) {
    setBusyOrderIds(prev => {
      const next = new Set(prev);
      busy ? next.add(id) : next.delete(id);
      return next;
    });
  }

  function updateOrder(id: string, patch: Partial<RestaurantOrder>) {
    setOrders(prev => prev.map(o => o.id === id ? { ...o, ...patch } : o));
  }

  // ── Actions ──────────────────────────────────────────────────────────────────
  async function handleDecide(orderId: string, decision: 'accepted' | 'cancelled') {
    if (!token) return;
    setBusy(orderId, true);
    try {
      await api.decideOrder(token, orderId, decision);
      updateOrder(orderId, { status: decision });
      show(decision === 'accepted' ? 'Order accepted' : 'Order cancelled', decision === 'accepted' ? 'success' : 'error');
    } catch (e) {
      show(e instanceof Error ? e.message : 'Action failed', 'error');
    } finally {
      setBusy(orderId, false);
    }
  }

  async function handleStartPreparing(orderId: string) {
    // For quick_dine_in pending: treat as accept
    await handleDecide(orderId, 'accepted');
  }

  async function handleTableConfirm(orderId: string) {
    if (!token) return;
    setBusy(orderId, true);
    try {
      await api.tableConfirm(token, orderId);
      updateOrder(orderId, { status: 'accepted' });
      show('Table confirmed', 'success');
    } catch (e) {
      show(e instanceof Error ? e.message : 'Action failed', 'error');
    } finally {
      setBusy(orderId, false);
    }
  }

  async function handleTableDecline(orderId: string) {
    if (!token) return;
    setBusy(orderId, true);
    try {
      await api.tableDecline(token, orderId);
      updateOrder(orderId, { status: 'cancelled' });
      show('Table declined', 'error');
    } catch (e) {
      show(e instanceof Error ? e.message : 'Action failed', 'error');
    } finally {
      setBusy(orderId, false);
    }
  }

  async function handleServeAndCharge(orderId: string) {
    if (!token) return;
    setServeConfirmId(null);
    setBusy(orderId, true);
    try {
      await api.serveAndCharge(token, orderId);
      updateOrder(orderId, { status: 'completed' });
      show('Order served & charged', 'success');
    } catch (e) {
      show(e instanceof Error ? e.message : 'Action failed', 'error');
    } finally {
      setBusy(orderId, false);
    }
  }

  async function handleSetPrepTime(orderId: string, minutes: number) {
    if (!token) return;
    setPrepDropdownId(null);
    setBusy(orderId, true);
    try {
      await api.updateOrderPrep(token, orderId, minutes);
      show(`Prep time set to ${minutes} min`, 'success');
    } catch (e) {
      show(e instanceof Error ? e.message : 'Action failed', 'error');
    } finally {
      setBusy(orderId, false);
    }
  }

  async function handleMarkPreparing(orderId: string) {
    if (!token) return;
    setBusy(orderId, true);
    try {
      await api.updateOrderStatus(token, orderId, 'preparing');
      updateOrder(orderId, { status: 'preparing' });
      show('Started preparing', 'success');
    } catch (e) {
      show(e instanceof Error ? e.message : 'Action failed', 'error');
    } finally {
      setBusy(orderId, false);
    }
  }

  async function handleMarkReady(orderId: string) {
    if (!token) return;
    setBusy(orderId, true);
    try {
      await api.updateOrderStatus(token, orderId, 'ready');
      updateOrder(orderId, { status: 'ready' });
      show('Order marked ready', 'success');
    } catch (e) {
      show(e instanceof Error ? e.message : 'Action failed', 'error');
    } finally {
      setBusy(orderId, false);
    }
  }

  // ── Filtered lists ───────────────────────────────────────────────────────────
  function tabOrders(): RestaurantOrder[] {
    if (activeTab === 'delivery')      return orders.filter(o => o.order_type === 'delivery');
    if (activeTab === 'pickup')        return orders.filter(o => o.order_type === 'pickup');
    if (activeTab === 'dine_in')       return orders.filter(o => o.order_type === 'dine_in');
    if (activeTab === 'quick_dine_in') return orders.filter(o => o.order_type === 'quick_dine_in');
    return [];
  }

  const actionCountByType = (type: string) =>
    orders.filter(o => o.order_type === type && needsAction(o)).length;

  const filteredHistory = historyTypeFilter === 'all'
    ? history
    : history.filter(o => o.order_type === historyTypeFilter);

  const visibleOrders = tabOrders().sort((a, b) => {
    const aNeedsAction = needsAction(a) ? 0 : 1;
    const bNeedsAction = needsAction(b) ? 0 : 1;
    if (aNeedsAction !== bNeedsAction) return aNeedsAction - bNeedsAction;
    const aTime = a.created_at ? new Date(a.created_at).getTime() : 0;
    const bTime = b.created_at ? new Date(b.created_at).getTime() : 0;
    return bTime - aTime;
  });

  const actionOrders     = visibleOrders.filter(needsAction);
  const inProgressOrders = visibleOrders.filter(o => !needsAction(o));

  // ── Render ───────────────────────────────────────────────────────────────────
  return (
    <div className="flex flex-col h-full min-h-screen bg-bg">
      {/* ── Page Header ── */}
      <div className="px-6 pt-6 pb-0">
        <div className="flex items-center justify-between mb-1">
          <h1 className="text-2xl font-black text-text tracking-tight">Orders</h1>
          <div className="flex items-center gap-3">
            {refreshing && (
              <span className="text-xs text-muted animate-pulse">Refreshing…</span>
            )}
            <button
              onClick={() => fetchOrders(false)}
              disabled={loading || refreshing}
              title="Refresh now"
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-sub border border-border hover:border-muted hover:text-text transition-all disabled:opacity-40"
            >
              <span className={refreshing ? 'animate-spin inline-block' : ''}>↻</span>
              <span>Refresh</span>
            </button>
          </div>
        </div>
        <p className="text-xs text-muted mb-4">Auto-refreshes every 15s</p>

        {/* ── Tab Bar ── */}
        <div className="flex gap-1 border-b border-border overflow-x-auto">
          {(
            [
              { key: 'delivery',      label: '🛵 Delivery',   type: 'delivery'      },
              { key: 'pickup',        label: '🏪 Pickup',     type: 'pickup'        },
              { key: 'dine_in',       label: '🍽️ Dine-In',   type: 'dine_in'       },
              { key: 'quick_dine_in', label: '⚡ Quick',      type: 'quick_dine_in' },
              { key: 'history',       label: '🕐 History',    type: null            },
            ] as { key: Tab; label: string; type: string | null }[]
          ).map(tab => {
            const count = tab.type ? actionCountByType(tab.type) : 0;
            return (
              <button
                key={tab.key}
                onClick={() => setActiveTab(tab.key)}
                className={`relative px-4 py-2.5 text-sm font-semibold transition-all whitespace-nowrap flex-shrink-0 ${
                  activeTab === tab.key
                    ? 'text-warning border-b-2 border-warning -mb-px'
                    : 'text-sub hover:text-text'
                }`}
              >
                {tab.label}
                {count > 0 && (
                  <span className="ml-1.5 inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 bg-primary text-white text-[10px] font-black rounded-full">
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* ── Content ── */}
      <div className="flex-1 overflow-y-auto px-6 py-4">

        {/* ── History Tab ── */}
        {activeTab === 'history' && (
          <>
            <div className="flex gap-1.5 mb-4 flex-wrap items-center">
              {(
                [
                  { key: 'all',           label: 'All'          },
                  { key: 'delivery',      label: '🛵 Delivery'  },
                  { key: 'pickup',        label: '🏪 Pickup'    },
                  { key: 'dine_in',       label: '🍽️ Dine-In'  },
                  { key: 'quick_dine_in', label: '⚡ Quick'     },
                ] as { key: HistoryFilter; label: string }[]
              ).map(f => (
                <button
                  key={f.key}
                  onClick={() => setHistoryTypeFilter(f.key)}
                  className={`px-3 py-1 rounded-full text-xs font-semibold border transition-all ${
                    historyTypeFilter === f.key
                      ? 'bg-warning/15 text-warning border-warning/40'
                      : 'border-border text-sub hover:border-muted hover:text-text'
                  }`}
                >
                  {f.label}
                </button>
              ))}
              <span className="text-xs text-muted ml-1">
                {historyTotal} total · showing {filteredHistory.length}
              </span>
            </div>
            <HistoryList
              items={filteredHistory}
              loading={historyLoading}
              loadingMore={historyLoadingMore}
              hasMore={historyPage < historyTotalPages}
              onLoadMore={() => fetchHistory(historyPage + 1, true)}
              onViewDetail={setDetailOrderId}
            />
          </>
        )}

        {/* ── Live Order Tabs ── */}
        {activeTab !== 'history' && (
          <>
            {loading ? (
              <div className="space-y-3">
                {[1, 2, 3].map(i => <OrderSkeleton key={i} />)}
              </div>
            ) : visibleOrders.length === 0 ? (
              <EmptyState tab={activeTab} />
            ) : (
              <div className="space-y-3">
                {actionOrders.map(order => (
                  <OrderCard
                    key={order.id}
                    order={order}
                    busy={busyOrderIds.has(order.id)}
                    prepDropdownOpen={prepDropdownId === order.id}
                    onAccept={() => handleDecide(order.id, 'accepted')}
                    onCancel={() => handleDecide(order.id, 'cancelled')}
                    onStartPreparing={() => handleStartPreparing(order.id)}
                    onMarkPreparing={() => handleMarkPreparing(order.id)}
                    onTableConfirm={() => handleTableConfirm(order.id)}
                    onTableDecline={() => handleTableDecline(order.id)}
                    onServeAndCharge={() => setServeConfirmId(order.id)}
                    onSetPrepTime={minutes => handleSetPrepTime(order.id, minutes)}
                    onMarkReady={() => handleMarkReady(order.id)}
                    onSendBill={() => setBillOrderId(order.id)}
                    onViewDetail={() => setDetailOrderId(order.id)}
                    onTogglePrepDropdown={() =>
                      setPrepDropdownId(prev => prev === order.id ? null : order.id)
                    }
                  />
                ))}
                {actionOrders.length > 0 && inProgressOrders.length > 0 && (
                  <p className="text-xs font-bold text-muted uppercase tracking-wider px-1 pt-1">In Progress</p>
                )}
                {inProgressOrders.map(order => (
                  <OrderCard
                    key={order.id}
                    order={order}
                    busy={busyOrderIds.has(order.id)}
                    prepDropdownOpen={prepDropdownId === order.id}
                    onAccept={() => handleDecide(order.id, 'accepted')}
                    onCancel={() => handleDecide(order.id, 'cancelled')}
                    onStartPreparing={() => handleStartPreparing(order.id)}
                    onMarkPreparing={() => handleMarkPreparing(order.id)}
                    onTableConfirm={() => handleTableConfirm(order.id)}
                    onTableDecline={() => handleTableDecline(order.id)}
                    onServeAndCharge={() => setServeConfirmId(order.id)}
                    onSetPrepTime={minutes => handleSetPrepTime(order.id, minutes)}
                    onMarkReady={() => handleMarkReady(order.id)}
                    onSendBill={() => setBillOrderId(order.id)}
                    onViewDetail={() => setDetailOrderId(order.id)}
                    onTogglePrepDropdown={() =>
                      setPrepDropdownId(prev => prev === order.id ? null : order.id)
                    }
                  />
                ))}
              </div>
            )}
          </>
        )}
      </div>

      {/* ── Serve & Charge Confirm Dialog ── */}
      {serveConfirmId && (
        <ConfirmDialog
          title="Serve & Charge"
          message="Are you sure you want to serve this order and charge the customer? This will complete the order."
          confirmLabel="Yes, Serve & Charge"
          confirmClass="bg-amber-600 hover:bg-amber-500 text-white"
          onConfirm={() => handleServeAndCharge(serveConfirmId)}
          onCancel={() => setServeConfirmId(null)}
        />
      )}

      {/* ── Send Bill Modal ── */}
      {billOrderId && (
        <SendBillModal
          orderId={billOrderId}
          token={token}
          onClose={() => setBillOrderId(null)}
          onSuccess={status => {
            show(`Bill sent · ${status}`, 'success');
            setBillOrderId(null);
          }}
          onError={msg => show(msg, 'error')}
        />
      )}

      {/* ── Order Detail Modal ── */}
      {detailOrderId && (
        <OrderDetailModal
          orderId={detailOrderId}
          onClose={() => setDetailOrderId(null)}
        />
      )}
    </div>
  );
}

// ─── Order Card ───────────────────────────────────────────────────────────────

type CardProps = {
  order: RestaurantOrder;
  busy: boolean;
  prepDropdownOpen: boolean;
  onAccept: () => void;
  onCancel: () => void;
  onStartPreparing: () => void;
  onMarkPreparing: () => void;
  onTableConfirm: () => void;
  onTableDecline: () => void;
  onServeAndCharge: () => void;
  onSetPrepTime: (minutes: number) => void;
  onMarkReady: () => void;
  onSendBill: () => void;
  onViewDetail: () => void;
  onTogglePrepDropdown: () => void;
};

function OrderCard({
  order,
  busy,
  prepDropdownOpen,
  onAccept,
  onCancel,
  onStartPreparing,
  onMarkPreparing,
  onTableConfirm,
  onTableDecline,
  onServeAndCharge,
  onSetPrepTime,
  onMarkReady,
  onSendBill,
  onViewDetail,
  onTogglePrepDropdown,
}: CardProps) {
  const elapsed = elapsedMinutes(order.created_at);
  const isUrgent   = elapsed >= 10 && elapsed < 20;
  const isCritical = elapsed >= 20;

  const borderClass = isCritical
    ? 'border-red-500/60 shadow-red-900/20 shadow-lg'
    : isUrgent
    ? 'border-orange-500/50 shadow-orange-900/20 shadow-md'
    : 'border-border';

  const isPendingOrCreated   = order.status === 'pending' || order.status === 'created';
  const isTableRequested     = order.status === 'table_requested';
  const isDineInArrived      = order.status === 'dine_in_arrived';
  const isAccepted           = order.status === 'accepted';
  const isPreparing          = order.status === 'preparing';
  const isAcceptedOrPreparing = isAccepted || isPreparing;
  const isOnTheWay           = order.status === 'on_the_way';
  const isReady              = order.status === 'ready';
  const isQuickDineIn        = order.order_type === 'quick_dine_in';
  const isDineInType         = order.order_type === 'dine_in';
  const isPickup             = order.order_type === 'pickup';
  const isDelivPickup        = isDeliveryOrPickup(order);

  // Pickup awaiting 50% deposit (accepted but customer hasn't paid yet)
  const isPickupWaitingDeposit = isPickup && isAccepted;
  // Pickup customer en route (deposit paid)
  const isPickupOnTheWay = isPickup && isOnTheWay;

  const missingDriver =
    isDelivPickup &&
    isAcceptedOrPreparing &&
    !order.driver_name &&
    !order.driver_phone;

  const statusLabel = (order.status ?? '').replace(/_/g, ' ');
  const statusColor = STATUS_COLOR[order.status] ?? 'bg-card text-sub border-border';

  return (
    <div className={`bg-surface border rounded-2xl p-4 transition-all ${borderClass}`}>
      {/* ── Top Row ── */}
      <div className="flex items-start justify-between gap-2 mb-2">
        <div className="flex items-center gap-2 flex-wrap">
          {/* Short ID */}
          <span className="font-mono text-sm font-black text-text">#{shortId(order.id)}</span>

          {/* Elapsed */}
          <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${
            isCritical
              ? 'bg-red-500/20 text-red-400 animate-pulse'
              : isUrgent
              ? 'bg-orange-500/20 text-orange-400'
              : 'bg-card text-muted'
          }`}>
            {timeAgo(order.created_at)}
            {isCritical && ' 🔴'}
            {isUrgent && !isCritical && ' ⚠️'}
          </span>

          {/* Order type label */}
          {order.order_type && (
            <span className="text-xs text-sub bg-card border border-border px-2 py-0.5 rounded-full">
              {orderTypeLabel(order)}
            </span>
          )}
        </div>

        {/* Status badge */}
        <span className={`flex-shrink-0 text-xs font-bold px-2.5 py-0.5 rounded-full border uppercase tracking-wide ${statusColor}`}>
          {statusLabel}
        </span>
      </div>

      {/* ── Amount ── */}
      <p className="text-xl font-black text-text mb-2">{fmt(order.total_paise)}</p>

      {/* ── Customer ── */}
      {(order.customer_name || order.customer_phone) && (
        <div className="flex items-center gap-3 mb-1.5 flex-wrap">
          {order.customer_name && (
            <span className="text-sm text-sub font-medium">{order.customer_name}</span>
          )}
          {order.customer_phone && (
            <div className="flex items-center gap-2">
              <a
                href={`tel:${order.customer_phone}`}
                className="flex items-center gap-1 text-xs text-blue-400 hover:text-blue-300 font-semibold transition-colors"
                title="Call customer"
              >
                <span>📞</span>
                <span>Call</span>
              </a>
              <button
                onClick={() => toWhatsApp(order.customer_phone!, `Hi, your order #${shortId(order.id)} update:`)}
                className="flex items-center gap-1 text-xs text-green-400 hover:text-green-300 font-semibold transition-colors"
                title="Open WhatsApp"
              >
                <span>💬</span>
                <span>{order.customer_phone}</span>
              </button>
            </div>
          )}
        </div>
      )}

      {/* ── Driver ── */}
      {isDelivPickup && (
        <div className="mb-2">
          {order.driver_name || order.driver_phone ? (
            <div className="flex items-center gap-3 flex-wrap">
              <span className="text-xs text-muted font-semibold uppercase tracking-wide">Driver</span>
              {order.driver_name && (
                <span className="text-sm text-sub font-medium">{order.driver_name}</span>
              )}
              {order.driver_phone && (
                <div className="flex items-center gap-2">
                  <a
                    href={`tel:${order.driver_phone}`}
                    className="flex items-center gap-1 text-xs text-blue-400 hover:text-blue-300 font-semibold transition-colors"
                    title="Call driver"
                  >
                    <span>📞</span>
                    <span>Call</span>
                  </a>
                  <button
                    onClick={() => toWhatsApp(order.driver_phone!, `Hi, order #${shortId(order.id)} update:`)}
                    className="flex items-center gap-1 text-xs text-green-400 hover:text-green-300 font-semibold transition-colors"
                    title="Open WhatsApp"
                  >
                    <span>💬</span>
                    <span>WhatsApp</span>
                  </button>
                </div>
              )}
            </div>
          ) : missingDriver ? (
            <span className="inline-flex items-center gap-1 text-xs font-semibold bg-yellow-500/15 text-yellow-400 border border-yellow-500/30 px-2 py-0.5 rounded-full animate-pulse">
              🟡 No driver assigned
            </span>
          ) : null}
        </div>
      )}

      {/* ── Customer is on the way (pickup) ── */}
      {isPickupOnTheWay && (
        <div className="mt-2 flex items-center gap-2 bg-warning/10 border border-warning/30 rounded-xl px-3 py-2">
          <span className="text-base">🚶</span>
          <span className="text-sm font-semibold text-warning">Customer is on the way · deposit paid</span>
        </div>
      )}

      {/* ── dine_in_arrived notice ── */}
      {isDineInArrived && (
        <div className="mt-2 flex items-center gap-2 bg-info/10 border border-info/30 rounded-xl px-3 py-2">
          <span className="text-base">🍽️</span>
          <span className="text-sm font-semibold text-info">Guests have arrived</span>
        </div>
      )}

      {/* ── Action Buttons ── */}
      <div className="flex flex-wrap gap-2 mt-3 pt-3 border-t border-border">

        {/* pending/created + NOT quick_dine_in: Accept + Cancel */}
        {isPendingOrCreated && !isQuickDineIn && (
          <>
            <ActionBtn label="✓ Accept"  className="bg-green-600 hover:bg-green-500 text-white" onClick={onAccept}  busy={busy} />
            <ActionBtn label="✗ Cancel"  className="bg-primary hover:bg-primary/80 text-white"  onClick={onCancel}  busy={busy} />
          </>
        )}

        {/* pending/created + quick_dine_in: Start Preparing */}
        {isPendingOrCreated && isQuickDineIn && (
          <ActionBtn label="⚡ Start Preparing" className="bg-amber-600 hover:bg-amber-500 text-white" onClick={onStartPreparing} busy={busy} />
        )}

        {/* dine_in + table_requested: Confirm Table + Decline */}
        {isDineInType && isTableRequested && (
          <>
            <ActionBtn label="✓ Confirm Table" className="bg-green-600 hover:bg-green-500 text-white" onClick={onTableConfirm} busy={busy} />
            <ActionBtn label="✗ Decline"       className="bg-primary hover:bg-primary/80 text-white"  onClick={onTableDecline} busy={busy} />
          </>
        )}

        {/* dine_in_arrived: Send Bill */}
        {isDineInArrived && (
          <ActionBtn label="💳 Send Bill" className="bg-amber-600 hover:bg-amber-500 text-white" onClick={onSendBill} busy={busy} />
        )}

        {/* Pickup + accepted (waiting for deposit): disabled Start Preparing */}
        {isPickupWaitingDeposit && (
          <div className="flex flex-col gap-0.5">
            <button disabled className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-card border border-border text-muted opacity-50 cursor-not-allowed">
              🍳 Start Preparing
            </button>
            <span className="text-xs text-muted">Waiting for 50% deposit</span>
          </div>
        )}

        {/* Pickup + on_the_way, delivery/dine_in + accepted (non-quick): Start Preparing */}
        {!isQuickDineIn && !isPickupWaitingDeposit && (isAccepted || isPickupOnTheWay) && (
          <ActionBtn label="🍳 Start Preparing" className="bg-green-700/80 hover:bg-green-700 text-white" onClick={onMarkPreparing} busy={busy} />
        )}

        {/* preparing + non-quick-dine-in: Mark Ready */}
        {isPreparing && !isQuickDineIn && (
          <ActionBtn label="✓ Mark Ready" className="bg-green-600/90 hover:bg-green-600 text-white" onClick={onMarkReady} busy={busy} />
        )}

        {/* quick_dine_in accepted/preparing/ready: Serve & Charge */}
        {isQuickDineIn && (isAcceptedOrPreparing || isReady) && (
          <ActionBtn label="⚡ Serve & Charge" className="bg-amber-600 hover:bg-amber-500 text-white" onClick={onServeAndCharge} busy={busy} />
        )}

        {/* accepted/preparing: Set Prep Time dropdown (not for pickup waiting deposit) */}
        {isAcceptedOrPreparing && !isPickupWaitingDeposit && (
          <div className="relative">
            <button
              disabled={busy}
              onClick={onTogglePrepDropdown}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-sub bg-card border border-border hover:border-muted hover:text-text transition-all disabled:opacity-40"
            >
              <span>⏱️</span><span>Set Prep Time</span>
              <span className="text-muted">{prepDropdownOpen ? '▲' : '▼'}</span>
            </button>
            {prepDropdownOpen && (
              <div className="absolute bottom-full left-0 mb-1 z-20 bg-surface border border-border rounded-xl shadow-2xl overflow-hidden min-w-[130px]">
                {PREP_TIME_OPTIONS.map(min => (
                  <button key={min} onClick={() => onSetPrepTime(min)} className="w-full text-left px-4 py-2 text-sm text-text hover:bg-card transition-colors">
                    {min} min
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Send Bill for dine_in/quick_dine_in (not dine_in_arrived — that has dedicated button above) */}
        {isDineIn(order) && !isDineInArrived && (
          <ActionBtn label="💳 Send Bill" className="bg-card border border-border text-sub hover:text-text hover:border-muted" onClick={onSendBill} busy={busy} />
        )}

        {/* Send Bill for delivery/pickup */}
        {isDelivPickup && !isDineInArrived && (
          <ActionBtn label="💳 Send Bill" className="bg-card border border-border text-sub hover:text-text hover:border-muted" onClick={onSendBill} busy={busy} />
        )}

        {/* View Details — always */}
        <ActionBtn label="🔍 View Details" className="bg-card border border-border text-sub hover:text-text hover:border-muted" onClick={onViewDetail} busy={false} />
      </div>
    </div>
  );
}

// ─── Action Button ────────────────────────────────────────────────────────────

function ActionBtn({
  label,
  className,
  onClick,
  busy,
}: {
  label: string;
  className: string;
  onClick: () => void;
  busy: boolean;
}) {
  return (
    <button
      disabled={busy}
      onClick={onClick}
      className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all disabled:opacity-40 ${className}`}
    >
      {busy ? (
        <span className="flex items-center gap-1">
          <span className="inline-block w-3 h-3 border-2 border-current border-t-transparent rounded-full animate-spin" />
          <span>Working…</span>
        </span>
      ) : label}
    </button>
  );
}

// ─── History List ─────────────────────────────────────────────────────────────

function HistoryList({
  items,
  loading,
  loadingMore,
  hasMore,
  onLoadMore,
  onViewDetail,
}: {
  items: RestaurantOrder[];
  loading: boolean;
  loadingMore: boolean;
  hasMore: boolean;
  onLoadMore: () => void;
  onViewDetail: (id: string) => void;
}) {
  if (loading) {
    return (
      <div className="space-y-3">
        {[1, 2, 3, 4, 5].map(i => <OrderSkeleton key={i} />)}
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-24 gap-3 text-center">
        <div className="text-4xl opacity-50">📋</div>
        <p className="text-sub font-medium">No order history yet</p>
        <p className="text-muted text-sm">Completed orders will appear here.</p>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      {items.map(order => {
        const statusColor = STATUS_COLOR[order.status] ?? 'bg-card text-sub border-border';
        const typeLabel = orderTypeLabel(order);
        return (
          <div
            key={order.id}
            className="bg-surface border border-border rounded-xl px-4 py-3 flex items-center justify-between gap-4"
          >
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap mb-0.5">
                <span className="font-mono text-sm font-black text-text">#{shortId(order.id)}</span>
                {typeLabel && (
                  <span className="text-xs text-muted">{typeLabel}</span>
                )}
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                <span className={`text-xs font-bold px-2 py-0.5 rounded-full border uppercase ${statusColor}`}>
                  {order.status.replace(/_/g, ' ')}
                </span>
                {order.created_at && (
                  <span className="text-xs text-muted">{timeAgo(order.created_at)}</span>
                )}
              </div>
            </div>
            <div className="flex items-center gap-3 flex-shrink-0">
              <span className="text-base font-black text-text">{fmt(order.total_paise)}</span>
              <button
                onClick={() => onViewDetail(order.id)}
                className="px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-card border border-border text-sub hover:text-text hover:border-muted transition-all"
              >
                Details
              </button>
            </div>
          </div>
        );
      })}

      {hasMore && (
        <div className="pt-2 flex justify-center">
          <button
            onClick={onLoadMore}
            disabled={loadingMore}
            className="px-6 py-2.5 rounded-xl text-sm font-semibold border border-border text-sub hover:text-text hover:border-muted transition-all disabled:opacity-40 flex items-center gap-2"
          >
            {loadingMore ? (
              <>
                <span className="inline-block w-4 h-4 border-2 border-current border-t-transparent rounded-full animate-spin" />
                <span>Loading…</span>
              </>
            ) : 'Load more'}
          </button>
        </div>
      )}
    </div>
  );
}

// ─── Empty State ──────────────────────────────────────────────────────────────

function EmptyState({ tab }: { tab: Tab }) {
  const messages: Record<Tab, { icon: string; title: string; body: string }> = {
    delivery: {
      icon: '🛵',
      title: 'No delivery orders',
      body: 'Delivery orders will appear here automatically.',
    },
    pickup: {
      icon: '🏪',
      title: 'No pickup orders',
      body: 'Pickup orders will appear here automatically.',
    },
    dine_in: {
      icon: '🍽️',
      title: 'No dine-in orders',
      body: 'Dine-in orders will appear here automatically.',
    },
    quick_dine_in: {
      icon: '⚡',
      title: 'No quick dine-in orders',
      body: 'Quick dine-in orders will appear here automatically.',
    },
    history: {
      icon: '📋',
      title: 'No order history',
      body: 'Completed orders will appear here.',
    },
  };
  const { icon, title, body } = messages[tab];
  return (
    <div className="flex flex-col items-center justify-center py-24 gap-3 text-center">
      <div className="text-5xl opacity-40">{icon}</div>
      <p className="text-text font-semibold">{title}</p>
      <p className="text-muted text-sm max-w-xs">{body}</p>
    </div>
  );
}

// ─── Confirm Dialog ───────────────────────────────────────────────────────────

function ConfirmDialog({
  title,
  message,
  confirmLabel,
  confirmClass,
  onConfirm,
  onCancel,
}: {
  title: string;
  message: string;
  confirmLabel: string;
  confirmClass: string;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm"
      onClick={e => { if (e.target === e.currentTarget) onCancel(); }}
    >
      <div className="bg-surface border border-border rounded-2xl w-full max-w-sm shadow-2xl">
        <div className="px-6 pt-6 pb-4">
          <h3 className="text-base font-black text-text mb-2">{title}</h3>
          <p className="text-sm text-sub leading-relaxed">{message}</p>
        </div>
        <div className="flex gap-3 px-6 pb-6">
          <button
            onClick={onCancel}
            className="flex-1 py-2.5 rounded-xl text-sm font-semibold text-sub border border-border hover:border-muted hover:text-text transition-all"
          >
            Cancel
          </button>
          <button
            onClick={onConfirm}
            className={`flex-1 py-2.5 rounded-xl text-sm font-bold transition-all ${confirmClass}`}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Send Bill Modal ──────────────────────────────────────────────────────────

function SendBillModal({
  orderId,
  token,
  onClose,
  onSuccess,
  onError,
}: {
  orderId: string;
  token: string | null;
  onClose: () => void;
  onSuccess: (status: string) => void;
  onError: (msg: string) => void;
}) {
  const [extraRupees, setExtraRupees] = useState('');
  const [extraNote, setExtraNote] = useState('');
  const [sending, setSending] = useState(false);

  async function handleSend() {
    if (!token) return;
    const paise = extraRupees ? Math.round(parseFloat(extraRupees) * 100) : 0;
    if (extraRupees && (isNaN(paise) || paise < 0)) {
      onError('Enter a valid extra amount');
      return;
    }
    setSending(true);
    try {
      const res = await api.sendBill(token, orderId, paise, extraNote.trim() || undefined);
      onSuccess(res.status ?? 'sent');
    } catch (e) {
      onError(e instanceof Error ? e.message : 'Failed to send bill');
      setSending(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm"
      onClick={e => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div className="bg-surface border border-border rounded-2xl w-full max-w-sm shadow-2xl">
        <div className="flex items-center justify-between px-6 py-4 border-b border-border">
          <h3 className="text-base font-black text-text">Send Bill</h3>
          <button onClick={onClose} className="text-muted hover:text-sub text-2xl leading-none">×</button>
        </div>
        <div className="px-6 py-5 space-y-4">
          <div>
            <label className="block text-xs font-semibold text-sub uppercase tracking-wider mb-1.5">
              Extra Amount (₹) <span className="text-muted font-normal normal-case tracking-normal">optional</span>
            </label>
            <div className="relative">
              <span className="absolute left-4 top-1/2 -translate-y-1/2 text-sm font-bold text-sub">₹</span>
              <input
                type="number"
                min="0"
                step="1"
                placeholder="0"
                value={extraRupees}
                onChange={e => setExtraRupees(e.target.value)}
                className="w-full bg-card border border-border rounded-xl pl-8 pr-4 py-2.5 text-sm text-text placeholder-muted focus:border-info focus:outline-none transition-colors"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-sub uppercase tracking-wider mb-1.5">
              Note <span className="text-muted font-normal normal-case tracking-normal">optional</span>
            </label>
            <input
              type="text"
              placeholder="e.g. Extra service charge"
              value={extraNote}
              onChange={e => setExtraNote(e.target.value)}
              className="w-full bg-card border border-border rounded-xl px-4 py-2.5 text-sm text-text placeholder-muted focus:border-info focus:outline-none transition-colors"
            />
          </div>
        </div>
        <div className="flex gap-3 px-6 pb-6">
          <button
            onClick={onClose}
            disabled={sending}
            className="flex-1 py-2.5 rounded-xl text-sm font-semibold text-sub border border-border hover:border-muted hover:text-text transition-all disabled:opacity-40"
          >
            Cancel
          </button>
          <button
            onClick={handleSend}
            disabled={sending}
            className="flex-1 py-2.5 rounded-xl text-sm font-bold text-white bg-primary hover:bg-primary/90 transition-all disabled:opacity-40 flex items-center justify-center gap-2"
          >
            {sending ? (
              <>
                <span className="inline-block w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                <span>Sending…</span>
              </>
            ) : '💳 Send Bill'}
          </button>
        </div>
      </div>
    </div>
  );
}
