import { useState, useEffect, useCallback, useRef } from 'react';
import { api } from '../../api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../components/Toast';
import { TableSkeleton } from '../../components/Skeleton';
import OrderDetailModal from '../../components/OrderDetailModal';
import { fmt, timeAgo, shortId } from '../../utils/format';
import { Search, Package, Wallet, RefreshCw, ChevronLeft, ChevronRight } from '../../components/icons';

// ─── Types ────────────────────────────────────────────────────────────────────

type Order = {
  id: string;
  status: string;
  order_type: string;
  total_paise: number;
  restaurant_name: string;
  created_at?: string;
  customer_name?: string | null;
  customer_phone?: string | null;
};

type Payout = {
  id: string;
  amount_paise: number;
  method: string;
  status: string;
  phone: string | null;
  role: string;
  created_at: string;
};

// ─── Constants ────────────────────────────────────────────────────────────────

const PAGE_SIZE = 10;

const ORDER_STATUSES = [
  'all', 'pending', 'created', 'accepted', 'preparing', 'ready',
  'picked_up', 'on_the_way', 'delivered', 'completed', 'cancelled',
] as const;

const ORDER_TYPES = ['all', 'delivery', 'pickup', 'dine_in', 'quick_dine_in'] as const;

const PAYOUT_STATUSES = ['pending', 'approved', 'paid', 'rejected'] as const;

const STATUS_BADGE: Record<string, string> = {
  pending:    'badge-warning',
  created:    'badge-warning',
  accepted:   'badge-info',
  preparing:  'badge-orange',
  ready:      'badge-success',
  picked_up:  'badge-purple',
  on_the_way: 'badge-purple',
  delivered:  'badge-success',
  completed:  'badge-success',
  cancelled:  'badge-danger',
};

const TYPE_BADGE: Record<string, string> = {
  delivery:      'badge-info',
  pickup:        'badge-warning',
  dine_in:       'badge-purple',
  quick_dine_in: 'badge-orange',
};

const PAYOUT_STATUS_BADGE: Record<string, string> = {
  pending:  'badge-warning',
  approved: 'badge-info',
  paid:     'badge-success',
  rejected: 'badge-danger',
};

// ─── OrdersScreen ─────────────────────────────────────────────────────────────

export default function OrdersScreen() {
  const { token }  = useAuth();
  const { show }   = useToast();

  // Orders state
  const [orders,      setOrders]      = useState<Order[]>([]);
  const [total,       setTotal]       = useState(0);
  const [page,        setPage]        = useState(1);
  const [totalPages,  setTotalPages]  = useState(1);
  const [loading,     setLoading]     = useState(true);
  const [search,      setSearch]      = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [typeFilter,   setTypeFilter]   = useState('all');
  const [modalId,     setModalId]     = useState<string | null>(null);

  // Payouts state
  const [payouts,         setPayouts]         = useState<Payout[]>([]);
  const [payoutsLoading,  setPayoutsLoading]  = useState(true);
  const [payoutStatusTab, setPayoutStatusTab] = useState<string>('pending');
  const [payoutActing,    setPayoutActing]    = useState<Record<string, boolean>>({});

  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // ── Fetch orders ──────────────────────────────────────────────────────────

  const loadOrders = useCallback(async (pg: number, q: string, status: string, type: string) => {
    if (!token) return;
    setLoading(true);
    try {
      const res = await api.adminAllOrders(token, {
        page: pg, limit: PAGE_SIZE,
        search:    q.trim() || undefined,
        status:    status !== 'all' ? status : undefined,
        orderType: type   !== 'all' ? type   : undefined,
      });
      setOrders(res.items);
      setTotal(res.total);
      setTotalPages(res.totalPages);
    } catch (err) {
      show(err instanceof Error ? err.message : 'Failed to load orders', 'error');
    } finally {
      setLoading(false);
    }
  }, [token, show]);

  useEffect(() => {
    loadOrders(page, search, statusFilter, typeFilter);
  }, [page, loadOrders]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Fetch payouts ─────────────────────────────────────────────────────────

  const loadPayouts = useCallback(async () => {
    if (!token) return;
    setPayoutsLoading(true);
    try {
      const data = await api.adminPayouts(token);
      setPayouts(data);
    } catch (err) {
      show(err instanceof Error ? err.message : 'Failed to load payouts', 'error');
    } finally {
      setPayoutsLoading(false);
    }
  }, [token, show]);

  useEffect(() => { loadPayouts(); }, [loadPayouts]);

  // ── Debounced search ──────────────────────────────────────────────────────

  function handleSearchChange(val: string) {
    setSearch(val);
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      setPage(1);
      loadOrders(1, val, statusFilter, typeFilter);
    }, 300);
  }

  function handleStatusFilterChange(val: string) {
    setStatusFilter(val);
    setPage(1);
    loadOrders(1, search, val, typeFilter);
  }

  function handleTypeFilterChange(val: string) {
    setTypeFilter(val);
    setPage(1);
    loadOrders(1, search, statusFilter, val);
  }

  // ── Payout action ─────────────────────────────────────────────────────────

  async function handlePayoutAction(id: string, status: 'approved' | 'paid' | 'rejected') {
    if (!token) return;
    setPayoutActing(prev => ({ ...prev, [id]: true }));
    try {
      await api.updatePayoutApproval(token, id, status);
      setPayouts(prev => prev.map(p => p.id === id ? { ...p, status } : p));
      show(`Payout ${status}`, 'success');
    } catch (err) {
      show(err instanceof Error ? err.message : 'Failed to update payout', 'error');
    } finally {
      setPayoutActing(prev => ({ ...prev, [id]: false }));
    }
  }

  // ── Derived ───────────────────────────────────────────────────────────────

  const filteredPayouts = payouts.filter(p => p.status === payoutStatusTab);

  // ── Render ────────────────────────────────────────────────────────────────

  return (
    <div className="p-6 space-y-6 max-w-7xl mx-auto animate-page-in">

      {/* ── Header ─────────────────────────────────────────────────────────── */}
      <div className="flex items-center gap-3">
        <h1 className="text-2xl font-black text-text tracking-tight">Orders</h1>
        <span className="bg-card border border-border text-sub text-xs font-bold px-2.5 py-1 rounded-full tabular-nums">
          {total.toLocaleString()}
        </span>
      </div>

      {/* ── Filters ────────────────────────────────────────────────────────── */}
      <div className="flex flex-wrap gap-3">
        <div className="relative flex-1 min-w-[200px]">
          <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted pointer-events-none" />
          <input
            type="text"
            placeholder="Search by ID, restaurant, customer…"
            value={search}
            onChange={e => handleSearchChange(e.target.value)}
            className="input pl-10"
          />
        </div>
        <select
          value={statusFilter}
          onChange={e => handleStatusFilterChange(e.target.value)}
          className="input w-auto cursor-pointer capitalize"
        >
          {ORDER_STATUSES.map(s => (
            <option key={s} value={s}>{s === 'all' ? 'All Statuses' : s.replace(/_/g, ' ')}</option>
          ))}
        </select>
        <select
          value={typeFilter}
          onChange={e => handleTypeFilterChange(e.target.value)}
          className="input w-auto cursor-pointer capitalize"
        >
          {ORDER_TYPES.map(t => (
            <option key={t} value={t}>{t === 'all' ? 'All Types' : t.replace(/_/g, ' ')}</option>
          ))}
        </select>
      </div>

      {/* ── Orders table ───────────────────────────────────────────────────── */}
      <div className="card overflow-hidden">
        {loading ? (
          <div className="p-5">
            <TableSkeleton rows={8} cols={7} />
          </div>
        ) : orders.length === 0 ? (
          <div className="px-5 py-14 flex flex-col items-center gap-3 text-center">
            <span className="icon-chip w-14 h-14 rounded-2xl bg-card text-muted">
              <Package size={26} />
            </span>
            <div>
              <p className="text-sm font-bold text-text">No orders found</p>
              <p className="text-xs text-sub mt-1">Try adjusting your search or filters.</p>
            </div>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border">
                  <th className="th px-5">ID</th>
                  <th className="th px-5">Type</th>
                  <th className="th px-5">Status</th>
                  <th className="th px-5">Restaurant</th>
                  <th className="th px-5">Customer</th>
                  <th className="th px-5 text-right">Amount</th>
                  <th className="th px-5 text-right">Created</th>
                  <th className="th px-5">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {orders.map(order => (
                  <tr key={order.id} className="hover:bg-card/60 transition-colors">
                    <td className="px-5 py-3.5">
                      <span className="font-mono text-xs text-info font-bold">#{shortId(order.id)}</span>
                    </td>
                    <td className="px-5 py-3.5">
                      <span className={TYPE_BADGE[order.order_type] ?? 'badge-neutral'}>
                        {order.order_type === 'quick_dine_in' ? 'Quick Dine-In' : (order.order_type ?? '—').replace(/_/g, ' ')}
                      </span>
                    </td>
                    <td className="px-5 py-3.5">
                      <span className={STATUS_BADGE[order.status] ?? 'badge-neutral'}>
                        {order.status.replace(/_/g, ' ')}
                      </span>
                    </td>
                    <td className="px-5 py-3.5 text-sub max-w-[140px] truncate">{order.restaurant_name}</td>
                    <td className="px-5 py-3.5">
                      <div className="leading-tight">
                        {order.customer_name && (
                          <p className="text-text font-medium text-xs">{order.customer_name}</p>
                        )}
                        {order.customer_phone && (
                          <p className="text-muted text-xs">{order.customer_phone}</p>
                        )}
                        {!order.customer_name && !order.customer_phone && (
                          <span className="text-muted text-xs">—</span>
                        )}
                      </div>
                    </td>
                    <td className="px-5 py-3.5 text-right font-bold text-text tabular-nums">{fmt(order.total_paise)}</td>
                    <td className="px-5 py-3.5 text-right text-xs text-muted">{timeAgo(order.created_at)}</td>
                    <td className="px-5 py-3.5">
                      <button
                        onClick={() => setModalId(order.id)}
                        className="px-3 py-1.5 rounded-lg text-xs font-bold bg-info/15 text-info hover:bg-info/25 transition-all"
                      >
                        View
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* ── Pagination ─────────────────────────────────────────────────────── */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between">
          <button
            disabled={page <= 1}
            onClick={() => setPage(p => p - 1)}
            className="btn-secondary btn-sm"
          >
            <ChevronLeft size={14} />
            Previous
          </button>
          <span className="text-sm text-muted tabular-nums">
            Page <span className="text-text font-bold">{page}</span> of <span className="text-text font-bold">{totalPages}</span>
          </span>
          <button
            disabled={page >= totalPages}
            onClick={() => setPage(p => p + 1)}
            className="btn-secondary btn-sm"
          >
            Next
            <ChevronRight size={14} />
          </button>
        </div>
      )}

      {/* ── Payout Management ──────────────────────────────────────────────── */}
      <div className="card overflow-hidden">
        {/* Section header */}
        <div className="px-5 py-4 border-b border-border flex items-center justify-between">
          <p className="text-sm font-bold text-text">Payout Management</p>
          <button onClick={loadPayouts} className="btn-ghost btn-sm">
            <RefreshCw size={14} />
            Refresh
          </button>
        </div>

        {/* Status tabs */}
        <div className="flex border-b border-border">
          {PAYOUT_STATUSES.map(s => (
            <button
              key={s}
              onClick={() => setPayoutStatusTab(s)}
              className={`flex-1 py-2.5 text-xs font-bold capitalize transition-colors ${
                payoutStatusTab === s
                  ? 'text-info border-b-2 border-info bg-info/5'
                  : 'text-muted hover:text-sub'
              }`}
            >
              {s}
              <span className="ml-1.5 text-[10px] bg-card px-1.5 py-0.5 rounded-full tabular-nums">
                {payouts.filter(p => p.status === s).length}
              </span>
            </button>
          ))}
        </div>

        {/* Payouts table */}
        {payoutsLoading ? (
          <div className="p-5">
            <TableSkeleton rows={4} cols={5} />
          </div>
        ) : filteredPayouts.length === 0 ? (
          <div className="px-5 py-12 flex flex-col items-center gap-3 text-center">
            <span className="icon-chip w-12 h-12 bg-card text-muted">
              <Wallet size={22} />
            </span>
            <p className="text-sm text-sub">No {payoutStatusTab} payouts.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border">
                  <th className="th px-5">Driver</th>
                  <th className="th px-5 text-right">Amount</th>
                  <th className="th px-5">Method</th>
                  <th className="th px-5">Status</th>
                  <th className="th px-5 text-right">Date</th>
                  <th className="th px-5">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {filteredPayouts.map(payout => (
                  <tr key={payout.id} className="hover:bg-card/60 transition-colors">
                    <td className="px-5 py-3.5">
                      <div className="leading-tight">
                        <p className="text-text font-medium text-xs">{payout.phone ?? '—'}</p>
                        <p className="text-muted text-xs capitalize">{payout.role}</p>
                      </div>
                    </td>
                    <td className="px-5 py-3.5 text-right font-bold text-text tabular-nums">{fmt(payout.amount_paise)}</td>
                    <td className="px-5 py-3.5 text-sub capitalize text-xs">{payout.method}</td>
                    <td className="px-5 py-3.5">
                      <span className={PAYOUT_STATUS_BADGE[payout.status] ?? 'badge-neutral'}>
                        {payout.status}
                      </span>
                    </td>
                    <td className="px-5 py-3.5 text-right text-xs text-muted">{timeAgo(payout.created_at)}</td>
                    <td className="px-5 py-3.5">
                      <div className="flex items-center gap-2">
                        {payout.status === 'pending' && (
                          <>
                            <button
                              disabled={payoutActing[payout.id]}
                              onClick={() => handlePayoutAction(payout.id, 'approved')}
                              className="px-3 py-1.5 rounded-lg text-xs font-bold bg-success/15 text-success hover:bg-success/25 transition-all disabled:opacity-50"
                            >
                              {payoutActing[payout.id] ? '…' : 'Approve'}
                            </button>
                            <button
                              disabled={payoutActing[payout.id]}
                              onClick={() => handlePayoutAction(payout.id, 'rejected')}
                              className="px-3 py-1.5 rounded-lg text-xs font-bold bg-primary/15 text-primary hover:bg-primary/25 transition-all disabled:opacity-50"
                            >
                              Reject
                            </button>
                          </>
                        )}
                        {payout.status === 'approved' && (
                          <>
                            <button
                              disabled={payoutActing[payout.id]}
                              onClick={() => handlePayoutAction(payout.id, 'paid')}
                              className="px-3 py-1.5 rounded-lg text-xs font-bold bg-success/15 text-success hover:bg-success/25 transition-all disabled:opacity-50"
                            >
                              {payoutActing[payout.id] ? '…' : 'Mark Paid'}
                            </button>
                            <button
                              disabled={payoutActing[payout.id]}
                              onClick={() => handlePayoutAction(payout.id, 'rejected')}
                              className="px-3 py-1.5 rounded-lg text-xs font-bold bg-primary/15 text-primary hover:bg-primary/25 transition-all disabled:opacity-50"
                            >
                              Reject
                            </button>
                          </>
                        )}
                        {(payout.status === 'paid' || payout.status === 'rejected') && (
                          <span className="text-xs text-muted italic">—</span>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* ── Order detail modal ─────────────────────────────────────────────── */}
      {modalId && (
        <OrderDetailModal orderId={modalId} onClose={() => setModalId(null)} />
      )}
    </div>
  );
}
