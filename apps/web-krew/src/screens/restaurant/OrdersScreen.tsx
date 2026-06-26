import { useState, useEffect, useRef, useCallback } from 'react';
import { api } from '../../api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../components/Toast';
import OrderDetailModal from '../../components/OrderDetailModal';
import ConfirmDialog from '../../components/ConfirmDialog';
import { OrderSkeleton } from '../../components/Skeleton';
import { useFocusTrap } from '../../hooks/useFocusTrap';
import { fmt, timeAgo, elapsedMinutes, toWhatsApp, shortId } from '../../utils/format';
import {
  Bike, Store, UtensilsCrossed, Zap, Clock, Check, X, Phone, MessageCircle,
  RefreshCw, CreditCard, Eye, ChevronUp, ChevronDown, ChefHat, Spinner,
  AlertTriangle, Receipt, User, Navigation, LayoutList, LayoutDashboard, type IconProps,
} from '../../components/icons';
import type { RestaurantOrder } from '../../types';
import { ModeChip } from '../../utils/modeMeta';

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

const POLL_INTERVAL = 30_000;
const PREP_TIME_OPTIONS = [5, 10, 15, 20, 30];

const STATUS_BADGE: Record<string, string> = {
  pending:    'badge-warning',
  created:    'badge-warning',
  table_requested: 'badge-warning',
  accepted:   'badge-info',
  preparing:  'badge-info',
  ready:      'badge-success',
  completed:  'badge-success',
  delivered:  'badge-success',
  cancelled:  'badge-danger',
  picked_up:  'badge-purple',
  on_the_way: 'badge-purple',
};

const TYPE_ICON: Record<string, React.ComponentType<IconProps>> = {
  delivery:      Bike,
  pickup:        Store,
  dine_in:       UtensilsCrossed,
  quick_dine_in: Zap,
};

function needsAction(o: RestaurantOrder): boolean {
  return ['pending', 'created', 'table_requested', 'dine_in_arrived',
    ...(o.order_type === 'pickup' ? ['on_the_way'] : [])
  ].includes(o.status);
}

function orderTypeLabel(o: RestaurantOrder): string {
  switch (o.order_type) {
    case 'delivery':      return 'Delivery';
    case 'pickup':        return 'Pickup';
    case 'dine_in': {
      const parts = ['Dine-In'];
      if (o.party_size)  parts.push(`${o.party_size} guests`);
      if (o.scheduled_at) {
        const d = new Date(o.scheduled_at);
        parts.push(d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true }));
      }
      return parts.join(' · ');
    }
    case 'quick_dine_in': {
      const parts = ['Quick Dine-In'];
      if (o.table_number) parts.push(`T${o.table_number}`);
      return parts.join(' · ');
    }
    default: return '';
  }
}

/** Detail suffix (guests / time / table) shown next to the colored mode chip. */
function orderTypeDetails(o: RestaurantOrder): string {
  if (o.order_type === 'dine_in') {
    const parts: string[] = [];
    if (o.party_size)  parts.push(`${o.party_size} guests`);
    if (o.scheduled_at) {
      const d = new Date(o.scheduled_at);
      parts.push(d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true }));
    }
    return parts.join(' · ');
  }
  if (o.order_type === 'quick_dine_in' && o.table_number) return `T${o.table_number}`;
  return '';
}

function OrderTypeChip({ order }: { order: RestaurantOrder }) {
  if (!order.order_type) return null;
  const details = orderTypeDetails(order);
  return (
    <span className="inline-flex items-center gap-1.5">
      <ModeChip orderType={order.order_type} />
      {details ? <span className="text-xs text-sub">{details}</span> : null}
    </span>
  );
}

function isDeliveryOrPickup(o: RestaurantOrder): boolean {
  return o.order_type === 'delivery' || o.order_type === 'pickup';
}

function isDineIn(o: RestaurantOrder): boolean {
  return o.order_type === 'dine_in' || o.order_type === 'quick_dine_in';
}

// ─── Contact chip (call / WhatsApp) ───────────────────────────────────────────

function ContactChips({ phone, message, label }: { phone: string; message: string; label?: string }) {
  return (
    <div className="flex items-center gap-1.5">
      <a
        href={`tel:${phone}`}
        title="Call"
        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold
                   bg-info/10 text-info border border-info/25 hover:bg-info/20 transition-colors"
      >
        <Phone size={12} />
        <span>Call</span>
      </a>
      <button
        type="button"
        onClick={() => toWhatsApp(phone, message)}
        title="Open WhatsApp"
        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold
                   bg-success/10 text-success border border-success/25 hover:bg-success/20 transition-colors"
      >
        <MessageCircle size={12} />
        <span className="tabular-nums">{label ?? phone}</span>
      </button>
    </div>
  );
}

// ─── Main Screen ──────────────────────────────────────────────────────────────

export default function OrdersScreen() {
  const { token } = useAuth();
  const { show } = useToast();

  const [restaurantId, setRestaurantId] = useState<string | null>(null);
  const [orders, setOrders] = useState<RestaurantOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<Tab>('delivery');
  const [viewMode, setViewMode] = useState<'list' | 'board'>('list');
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
        // Browser notification (parity with the mobile app's local notification).
        try {
          if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
            new Notification('New order received 🛎️', { body: 'A new order needs your attention — open Orders.' });
          }
        } catch {}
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

  // Ask for browser-notification permission so new-order alerts can show.
  useEffect(() => {
    try {
      if (typeof Notification !== 'undefined' && Notification.permission === 'default') {
        void Notification.requestPermission();
      }
    } catch { /* unsupported */ }
  }, []);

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

  // Single source for an order card + its handlers (reused by list & board views).
  const renderCard = (order: RestaurantOrder) => (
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
  );

  // KDS board buckets — same orders grouped by kitchen stage.
  const kdsColumns = [
    { key: 'incoming',  label: 'Incoming',  cls: 'text-warning', dot: 'bg-warning', items: actionOrders },
    { key: 'preparing', label: 'Preparing', cls: 'text-purple',  dot: 'bg-purple',  items: visibleOrders.filter(o => ['accepted', 'preparing'].includes(o.status)) },
    { key: 'ready',     label: 'Ready',     cls: 'text-success', dot: 'bg-success', items: visibleOrders.filter(o => o.status === 'ready') },
  ];

  // ── Render ───────────────────────────────────────────────────────────────────
  return (
    <div className="flex flex-col h-full min-h-screen bg-bg animate-page-in">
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
              className="btn-secondary btn-sm"
            >
              <RefreshCw size={14} className={refreshing ? 'animate-spin' : ''} />
              <span>Refresh</span>
            </button>
          </div>
        </div>
        <p className="text-xs text-muted mb-4">Auto-refreshes every 15s</p>

        {/* ── Tab Bar ── */}
        <div className="flex gap-1 border-b border-border overflow-x-auto">
          {(
            [
              { key: 'delivery',      label: 'Delivery', icon: Bike,            type: 'delivery'      },
              { key: 'pickup',        label: 'Pickup',   icon: Store,           type: 'pickup'        },
              { key: 'dine_in',       label: 'Dine-In',  icon: UtensilsCrossed, type: 'dine_in'       },
              { key: 'quick_dine_in', label: 'Quick',    icon: Zap,             type: 'quick_dine_in' },
              { key: 'history',       label: 'History',  icon: Clock,           type: null            },
            ] as { key: Tab; label: string; icon: React.ComponentType<IconProps>; type: string | null }[]
          ).map(tab => {
            const count = tab.type ? actionCountByType(tab.type) : 0;
            const TabIcon = tab.icon;
            return (
              <button
                key={tab.key}
                onClick={() => setActiveTab(tab.key)}
                className={`relative inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-semibold transition-all whitespace-nowrap flex-shrink-0 ${
                  activeTab === tab.key
                    ? 'text-warning border-b-2 border-warning -mb-px'
                    : 'text-sub hover:text-text'
                }`}
              >
                <TabIcon size={15} />
                {tab.label}
                {count > 0 && (
                  <span className="ml-0.5 inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 bg-primary text-white text-[10px] font-black rounded-full tabular-nums">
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
                  { key: 'all',           label: 'All',      icon: null            },
                  { key: 'delivery',      label: 'Delivery', icon: Bike            },
                  { key: 'pickup',        label: 'Pickup',   icon: Store           },
                  { key: 'dine_in',       label: 'Dine-In',  icon: UtensilsCrossed },
                  { key: 'quick_dine_in', label: 'Quick',    icon: Zap             },
                ] as { key: HistoryFilter; label: string; icon: React.ComponentType<IconProps> | null }[]
              ).map(f => {
                const FilterIcon = f.icon;
                return (
                  <button
                    key={f.key}
                    onClick={() => setHistoryTypeFilter(f.key)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold border transition-all ${
                      historyTypeFilter === f.key
                        ? 'bg-warning/15 text-warning border-warning/40'
                        : 'border-border text-sub hover:border-muted hover:text-text'
                    }`}
                  >
                    {FilterIcon && <FilterIcon size={12} />}
                    {f.label}
                  </button>
                );
              })}
              <span className="text-xs text-muted ml-1 tabular-nums">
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

        {/* ── List ⇄ Board view toggle (rush-hour kitchen view) ── */}
        {activeTab !== 'history' && (
          <div className="flex items-center gap-2 mb-4">
            {([['list', LayoutList, 'List'], ['board', LayoutDashboard, 'Board']] as const).map(([mode, Icon, label]) => {
              const on = viewMode === mode;
              return (
                <button
                  key={mode}
                  onClick={() => setViewMode(mode)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold transition-all ${
                    on ? 'bg-text text-bg' : 'bg-surface text-sub border border-border hover:text-text'
                  }`}
                >
                  <Icon size={14} />
                  {label}
                </button>
              );
            })}
          </div>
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
            ) : viewMode === 'board' ? (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {kdsColumns.map(col => (
                  <div key={col.key} className="flex flex-col gap-3">
                    <div className="flex items-center gap-2 px-1">
                      <span className={`w-2.5 h-2.5 rounded-full ${col.dot}`} />
                      <h3 className="text-sm font-bold text-text tracking-tight">{col.label}</h3>
                      <span className={`ml-auto text-xs font-bold tabular-nums ${col.cls}`}>{col.items.length}</span>
                    </div>
                    {col.items.length === 0 ? (
                      <p className="text-xs text-muted italic text-center py-6 card">Empty</p>
                    ) : (
                      col.items.map(renderCard)
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <div className="space-y-3">
                {actionOrders.map(renderCard)}
                {actionOrders.length > 0 && inProgressOrders.length > 0 && (
                  <p className="text-xs font-bold text-muted uppercase tracking-wider px-1 pt-1">In Progress</p>
                )}
                {inProgressOrders.map(renderCard)}
              </div>
            )}
          </>
        )}
      </div>

      {/* ── Serve & Charge Confirm Dialog ── */}
      <ConfirmDialog
        open={!!serveConfirmId}
        title="Serve & Charge"
        message="Are you sure you want to serve this order and charge the customer? This will complete the order."
        confirmLabel="Yes, Serve & Charge"
        icon={<Zap size={24} />}
        onConfirm={() => serveConfirmId && handleServeAndCharge(serveConfirmId)}
        onCancel={() => setServeConfirmId(null)}
      />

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
  const actionNeeded = needsAction(order);

  const borderClass = isCritical
    ? 'border-primary/60 shadow-[0_4px_24px_-8px_rgba(226,55,68,0.35)]'
    : isUrgent
    ? 'border-orange/50 shadow-[0_4px_20px_-8px_rgba(255,107,53,0.3)]'
    : 'border-border';

  const accentClass = actionNeeded ? 'border-l-4 border-l-warning' : '';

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
  const statusBadge = STATUS_BADGE[order.status] ?? 'badge-neutral';

  return (
    <div className={`card card-hover p-4 ${borderClass} ${accentClass}`}>
      {/* ── Top Row ── */}
      <div className="flex items-start justify-between gap-2 mb-2">
        <div className="flex items-center gap-2 flex-wrap">
          {/* Short ID */}
          <span className="font-mono text-sm font-black text-text">#{shortId(order.id)}</span>

          {/* Elapsed */}
          <span className={`inline-flex items-center gap-1 text-xs font-semibold px-2 py-0.5 rounded-full tabular-nums ${
            isCritical
              ? 'bg-primary/15 text-primary animate-pulse'
              : isUrgent
              ? 'bg-orange/15 text-orange'
              : 'bg-card text-muted'
          }`}>
            {(isCritical || isUrgent) && <AlertTriangle size={11} />}
            {timeAgo(order.created_at)}
          </span>

          {/* Order type label */}
          {order.order_type && <OrderTypeChip order={order} />}
        </div>

        {/* Status badge */}
        <span className={`${statusBadge} flex-shrink-0`}>
          {statusLabel}
        </span>
      </div>

      {/* ── Amount ── */}
      <p className="text-xl font-black text-text mb-2 tabular-nums">{fmt(order.total_paise)}</p>

      {/* ── Customer ── */}
      {(order.customer_name || order.customer_phone) && (
        <div className="flex items-center gap-3 mb-1.5 flex-wrap">
          {order.customer_name && (
            <span className="inline-flex items-center gap-1.5 text-sm text-sub font-medium">
              <User size={14} className="text-muted" />
              {order.customer_name}
            </span>
          )}
          {order.customer_phone && (
            <ContactChips
              phone={order.customer_phone}
              message={`Hi, your order #${shortId(order.id)} update:`}
            />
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
                <ContactChips
                  phone={order.driver_phone}
                  message={`Hi, order #${shortId(order.id)} update:`}
                  label="WhatsApp"
                />
              )}
            </div>
          ) : missingDriver ? (
            <span className="badge-warning animate-pulse normal-case tracking-normal font-semibold">
              <AlertTriangle size={11} />
              No driver assigned
            </span>
          ) : null}
        </div>
      )}

      {/* ── Customer is on the way (pickup) ── */}
      {isPickupOnTheWay && (
        <div className="mt-2 flex items-center gap-2 bg-warning/10 border border-warning/30 rounded-xl px-3 py-2">
          <Navigation size={16} className="text-warning" />
          <span className="text-sm font-semibold text-warning">Customer is on the way</span>
        </div>
      )}

      {/* ── dine_in_arrived notice ── */}
      {isDineInArrived && (
        <div className="mt-2 flex items-center gap-2 bg-info/10 border border-info/30 rounded-xl px-3 py-2">
          <UtensilsCrossed size={16} className="text-info" />
          <span className="text-sm font-semibold text-info">Guests have arrived</span>
        </div>
      )}

      {/* ── Action Buttons ── */}
      <div className="flex flex-wrap gap-2 mt-3 pt-3 border-t border-border">

        {/* pending/created + NOT quick_dine_in: Accept + Cancel */}
        {isPendingOrCreated && !isQuickDineIn && (
          <>
            <ActionBtn icon={<Check size={14} />} label="Accept" className="btn-success btn-sm" onClick={onAccept} busy={busy} />
            <ActionBtn icon={<X size={14} />} label="Cancel" className="btn-danger btn-sm" onClick={onCancel} busy={busy} />
          </>
        )}

        {/* pending/created + quick_dine_in: Start Preparing */}
        {isPendingOrCreated && isQuickDineIn && (
          <ActionBtn icon={<Zap size={14} />} label="Start Preparing" className="btn btn-sm bg-amber text-white hover:bg-warning" onClick={onStartPreparing} busy={busy} />
        )}

        {/* dine_in + table_requested: Confirm Table + Decline */}
        {isDineInType && isTableRequested && (
          <>
            <ActionBtn icon={<Check size={14} />} label="Confirm Table" className="btn-success btn-sm" onClick={onTableConfirm} busy={busy} />
            <ActionBtn icon={<X size={14} />} label="Decline" className="btn-danger btn-sm" onClick={onTableDecline} busy={busy} />
          </>
        )}

        {/* dine_in_arrived: Send Bill */}
        {isDineInArrived && (
          <ActionBtn icon={<CreditCard size={14} />} label="Send Bill" className="btn btn-sm bg-amber text-white hover:bg-warning" onClick={onSendBill} busy={busy} />
        )}

        {/* Pickup + accepted (waiting for deposit): disabled Start Preparing */}
        {isPickupWaitingDeposit && (
          <div className="flex flex-col gap-0.5">
            <button disabled className="btn-secondary btn-sm opacity-50 cursor-not-allowed">
              <ChefHat size={14} />
              Start Preparing
            </button>
            <span className="text-xs text-muted">Waiting for customer to head over (taps "I'm On My Way")</span>
          </div>
        )}

        {/* Pickup + on_the_way, delivery/dine_in + accepted (non-quick): Start Preparing */}
        {!isQuickDineIn && !isPickupWaitingDeposit && (isAccepted || isPickupOnTheWay) && (
          <ActionBtn icon={<ChefHat size={14} />} label="Start Preparing" className="btn-success btn-sm" onClick={onMarkPreparing} busy={busy} />
        )}

        {/* preparing + non-quick-dine-in: Mark Ready */}
        {isPreparing && !isQuickDineIn && (
          <ActionBtn icon={<Check size={14} />} label="Mark Ready" className="btn-success btn-sm" onClick={onMarkReady} busy={busy} />
        )}

        {/* quick_dine_in accepted/preparing/ready: Serve & Charge */}
        {isQuickDineIn && (isAcceptedOrPreparing || isReady) && (
          <ActionBtn icon={<Zap size={14} />} label="Serve & Charge" className="btn btn-sm bg-amber text-white hover:bg-warning" onClick={onServeAndCharge} busy={busy} />
        )}

        {/* accepted/preparing: Set Prep Time dropdown (not for pickup waiting deposit) */}
        {isAcceptedOrPreparing && !isPickupWaitingDeposit && (
          <div className="relative">
            <button
              disabled={busy}
              onClick={onTogglePrepDropdown}
              aria-expanded={prepDropdownOpen}
              className="btn-secondary btn-sm"
            >
              <Clock size={14} />
              <span>Set Prep Time</span>
              {prepDropdownOpen ? <ChevronUp size={13} className="text-muted" /> : <ChevronDown size={13} className="text-muted" />}
            </button>
            {prepDropdownOpen && (
              <div className="absolute bottom-full left-0 mb-1.5 z-20 modal-panel !rounded-xl overflow-hidden min-w-[140px] py-1">
                {PREP_TIME_OPTIONS.map(min => (
                  <button
                    key={min}
                    onClick={() => onSetPrepTime(min)}
                    className="w-full text-left px-4 py-2 text-sm text-text hover:bg-card transition-colors flex items-center gap-2"
                  >
                    <Clock size={13} className="text-muted" />
                    <span className="tabular-nums">{min} min</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Send Bill for dine_in/quick_dine_in (not dine_in_arrived — that has dedicated button above) */}
        {isDineIn(order) && !isDineInArrived && (
          <ActionBtn icon={<CreditCard size={14} />} label="Send Bill" className="btn-secondary btn-sm" onClick={onSendBill} busy={busy} />
        )}

        {/* Send Bill for delivery/pickup */}
        {isDelivPickup && !isDineInArrived && (
          <ActionBtn icon={<CreditCard size={14} />} label="Send Bill" className="btn-secondary btn-sm" onClick={onSendBill} busy={busy} />
        )}

        {/* View Details — always */}
        <ActionBtn icon={<Eye size={14} />} label="View Details" className="btn-ghost btn-sm border border-border" onClick={onViewDetail} busy={false} />
      </div>
    </div>
  );
}

// ─── Action Button ────────────────────────────────────────────────────────────

function ActionBtn({
  icon,
  label,
  className,
  onClick,
  busy,
}: {
  icon?: React.ReactNode;
  label: string;
  className: string;
  onClick: () => void;
  busy: boolean;
}) {
  return (
    <button disabled={busy} onClick={onClick} className={className}>
      {busy ? (
        <>
          <Spinner size={14} />
          <span>Working…</span>
        </>
      ) : (
        <>
          {icon}
          <span>{label}</span>
        </>
      )}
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
        <div className="icon-chip w-14 h-14 rounded-2xl bg-card text-muted">
          <Receipt size={26} />
        </div>
        <p className="text-sub font-medium">No order history yet</p>
        <p className="text-muted text-sm">Completed orders will appear here.</p>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      {items.map(order => {
        const statusBadge = STATUS_BADGE[order.status] ?? 'badge-neutral';
        return (
          <div
            key={order.id}
            className="card card-hover px-4 py-3 !rounded-xl flex items-center justify-between gap-4"
          >
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap mb-1">
                <span className="font-mono text-sm font-black text-text">#{shortId(order.id)}</span>
                <OrderTypeChip order={order} />
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                <span className={statusBadge}>
                  {order.status.replace(/_/g, ' ')}
                </span>
                {order.created_at && (
                  <span className="text-xs text-muted tabular-nums">{timeAgo(order.created_at)}</span>
                )}
              </div>
            </div>
            <div className="flex items-center gap-3 flex-shrink-0">
              <span className="text-base font-black text-text tabular-nums">{fmt(order.total_paise)}</span>
              <button onClick={() => onViewDetail(order.id)} className="btn-secondary btn-sm">
                <Eye size={13} />
                Details
              </button>
            </div>
          </div>
        );
      })}

      {hasMore && (
        <div className="pt-2 flex justify-center">
          <button onClick={onLoadMore} disabled={loadingMore} className="btn-secondary">
            {loadingMore ? (
              <>
                <Spinner size={16} />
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
  const messages: Record<Tab, { icon: React.ComponentType<IconProps>; title: string; body: string }> = {
    delivery: {
      icon: Bike,
      title: 'No delivery orders',
      body: 'Delivery orders will appear here automatically.',
    },
    pickup: {
      icon: Store,
      title: 'No pickup orders',
      body: 'Pickup orders will appear here automatically.',
    },
    dine_in: {
      icon: UtensilsCrossed,
      title: 'No dine-in orders',
      body: 'Dine-in orders will appear here automatically.',
    },
    quick_dine_in: {
      icon: Zap,
      title: 'No quick dine-in orders',
      body: 'Quick dine-in orders will appear here automatically.',
    },
    history: {
      icon: Receipt,
      title: 'No order history',
      body: 'Completed orders will appear here.',
    },
  };
  const { icon: Icon, title, body } = messages[tab];
  return (
    <div className="flex flex-col items-center justify-center py-24 gap-3 text-center animate-fade-in">
      <div className="icon-chip w-14 h-14 rounded-2xl bg-card text-muted">
        <Icon size={26} />
      </div>
      <p className="text-text font-semibold">{title}</p>
      <p className="text-muted text-sm max-w-xs">{body}</p>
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
  const panelRef = useFocusTrap<HTMLDivElement>(true);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [onClose]);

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
      className="modal-overlay flex items-center justify-center p-4"
      onClick={e => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label="Send bill"
        className="modal-panel w-full max-w-sm"
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-border">
          <div className="flex items-center gap-2.5">
            <span className="icon-chip w-8 h-8 rounded-lg bg-info/15 text-info">
              <CreditCard size={16} />
            </span>
            <h3 className="text-base font-black text-text">Send Bill</h3>
          </div>
          <button onClick={onClose} aria-label="Close" className="btn-ghost btn-sm !min-h-[32px] !px-2 rounded-lg">
            <X size={18} />
          </button>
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
                className="input !pl-8 tabular-nums"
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
              className="input"
            />
          </div>
        </div>
        <div className="flex gap-3 px-6 pb-6">
          <button onClick={onClose} disabled={sending} className="btn-secondary flex-1">
            Cancel
          </button>
          <button onClick={handleSend} disabled={sending} className="btn-primary flex-1">
            {sending ? (
              <>
                <Spinner size={16} />
                <span>Sending…</span>
              </>
            ) : (
              <>
                <CreditCard size={16} />
                <span>Send Bill</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
