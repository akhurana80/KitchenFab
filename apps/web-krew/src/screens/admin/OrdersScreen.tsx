import { useState, useEffect, useCallback, useRef } from 'react';
import { api } from '../../api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../components/Toast';
import { TableSkeleton } from '../../components/Skeleton';
import OrderDetailModal from '../../components/OrderDetailModal';
import { fmt, timeAgo, shortId } from '../../utils/format';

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

const STATUS_COLOR: Record<string, string> = {
  pending:    'bg-yellow-500/20 text-yellow-400',
  created:    'bg-yellow-500/20 text-yellow-400',
  accepted:   'bg-blue-500/20 text-blue-400',
  preparing:  'bg-orange-500/20 text-orange-400',
  ready:      'bg-green-500/20 text-green-400',
  picked_up:  'bg-purple-500/20 text-purple-400',
  on_the_way: 'bg-purple-500/20 text-purple-400',
  delivered:  'bg-success/20 text-success',
  completed:  'bg-success/20 text-success',
  cancelled:  'bg-primary/20 text-primary',
};

const TYPE_BADGE: Record<string, string> = {
  delivery:      'bg-info/15 text-info',
  pickup:        'bg-warning/15 text-warning',
  dine_in:       'bg-purple/15 text-purple',
  quick_dine_in: 'bg-amber/15 text-amber',
};

const PAYOUT_STATUS_COLOR: Record<string, string> = {
  pending:  'bg-yellow-500/20 text-yellow-400',
  approved: 'bg-info/15 text-info',
  paid:     'bg-success/15 text-success',
  rejected: 'bg-primary/15 text-primary',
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
    <div className="p-6 space-y-6 max-w-7xl mx-auto">

      {/* ── Header ─────────────────────────────────────────────────────────── */}
      <div className="flex items-center gap-3">
        <h1 className="text-2xl font-black text-text tracking-tight">Orders</h1>
        <span className="bg-card border border-border text-sub text-xs font-bold px-2.5 py-1 rounded-full">
          {total.toLocaleString()}
        </span>
      </div>

      {/* ── Filters ────────────────────────────────────────────────────────── */}
      <div className="flex flex-wrap gap-3">
        <input
          type="text"
          placeholder="Search by ID, restaurant, customer…"
          value={search}
          onChange={e => handleSearchChange(e.target.value)}
          className="flex-1 min-w-[200px] bg-surface border border-border rounded-xl px-4 py-2.5 text-sm text-text placeholder-muted focus:border-info focus:outline-none transition-colors"
        />
        <select
          value={statusFilter}
          onChange={e => handleStatusFilterChange(e.target.value)}
          className="bg-surface border border-border rounded-xl px-4 py-2.5 text-sm text-text focus:border-info focus:outline-none transition-colors"
        >
          {ORDER_STATUSES.map(s => (
            <option key={s} value={s}>{s === 'all' ? 'All Statuses' : s.replace(/_/g, ' ')}</option>
          ))}
        </select>
        <select
          value={typeFilter}
          onChange={e => handleTypeFilterChange(e.target.value)}
          className="bg-surface border border-border rounded-xl px-4 py-2.5 text-sm text-text focus:border-info focus:outline-none transition-colors"
        >
          {ORDER_TYPES.map(t => (
            <option key={t} value={t}>{t === 'all' ? 'All Types' : t.replace(/_/g, ' ')}</option>
          ))}
        </select>
      </div>

      {/* ── Orders table ───────────────────────────────────────────────────── */}
      <div className="bg-surface border border-border rounded-2xl overflow-hidden">
        {loading ? (
          <div className="p-5">
            <TableSkeleton rows={8} cols={7} />
          </div>
        ) : orders.length === 0 ? (
          <div className="px-5 py-10 text-center text-muted text-sm">No orders found.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border">
                  <th className="text-left px-5 py-3 text-xs font-semibold text-muted uppercase tracking-wider">ID</th>
                  <th className="text-left px-5 py-3 text-xs font-semibold text-muted uppercase tracking-wider">Type</th>
                  <th className="text-left px-5 py-3 text-xs font-semibold text-muted uppercase tracking-wider">Status</th>
                  <th className="text-left px-5 py-3 text-xs font-semibold text-muted uppercase tracking-wider">Restaurant</th>
                  <th className="text-left px-5 py-3 text-xs font-semibold text-muted uppercase tracking-wider">Customer</th>
                  <th className="text-right px-5 py-3 text-xs font-semibold text-muted uppercase tracking-wider">Amount</th>
                  <th className="text-right px-5 py-3 text-xs font-semibold text-muted uppercase tracking-wider">Created</th>
                  <th className="text-left px-5 py-3 text-xs font-semibold text-muted uppercase tracking-wider">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {orders.map(order => (
                  <tr key={order.id} className="hover:bg-card/30 transition-colors">
                    <td className="px-5 py-3.5">
                      <span className="font-mono text-xs text-info font-bold">#{shortId(order.id)}</span>
                    </td>
                    <td className="px-5 py-3.5">
                      <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold capitalize ${TYPE_BADGE[order.order_type] ?? 'bg-card text-sub'}`}>
                        {order.order_type === 'quick_dine_in' ? 'Quick Dine-In' : (order.order_type ?? '—').replace(/_/g, ' ')}
                      </span>
                    </td>
                    <td className="px-5 py-3.5">
                      <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-bold uppercase ${STATUS_COLOR[order.status] ?? 'bg-card text-sub'}`}>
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
                    <td className="px-5 py-3.5 text-right font-bold text-text">{fmt(order.total_paise)}</td>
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
            className="px-4 py-2 rounded-xl text-sm font-semibold bg-surface border border-border text-sub hover:text-text hover:bg-card disabled:opacity-40 disabled:cursor-not-allowed transition-all"
          >
            Previous
          </button>
          <span className="text-sm text-muted">
            Page <span className="text-text font-bold">{page}</span> of <span className="text-text font-bold">{totalPages}</span>
          </span>
          <button
            disabled={page >= totalPages}
            onClick={() => setPage(p => p + 1)}
            className="px-4 py-2 rounded-xl text-sm font-semibold bg-surface border border-border text-sub hover:text-text hover:bg-card disabled:opacity-40 disabled:cursor-not-allowed transition-all"
          >
            Next
          </button>
        </div>
      )}

      {/* ── Payout Management ──────────────────────────────────────────────── */}
      <div className="bg-surface border border-border rounded-2xl overflow-hidden">
        {/* Section header */}
        <div className="px-5 py-4 border-b border-border flex items-center justify-between">
          <p className="text-sm font-bold text-text">Payout Management</p>
          <button
            onClick={loadPayouts}
            className="text-xs text-info hover:underline"
          >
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
              <span className="ml-1.5 text-[10px] bg-card px-1.5 py-0.5 rounded-full">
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
          <div className="px-5 py-8 text-center text-muted text-sm">
            No {payoutStatusTab} payouts.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border">
                  <th className="text-left px-5 py-3 text-xs font-semibold text-muted uppercase tracking-wider">Driver</th>
                  <th className="text-right px-5 py-3 text-xs font-semibold text-muted uppercase tracking-wider">Amount</th>
                  <th className="text-left px-5 py-3 text-xs font-semibold text-muted uppercase tracking-wider">Method</th>
                  <th className="text-left px-5 py-3 text-xs font-semibold text-muted uppercase tracking-wider">Status</th>
                  <th className="text-right px-5 py-3 text-xs font-semibold text-muted uppercase tracking-wider">Date</th>
                  <th className="text-left px-5 py-3 text-xs font-semibold text-muted uppercase tracking-wider">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {filteredPayouts.map(payout => (
                  <tr key={payout.id} className="hover:bg-card/30 transition-colors">
                    <td className="px-5 py-3.5">
                      <div className="leading-tight">
                        <p className="text-text font-medium text-xs">{payout.phone ?? '—'}</p>
                        <p className="text-muted text-xs capitalize">{payout.role}</p>
                      </div>
                    </td>
                    <td className="px-5 py-3.5 text-right font-bold text-text">{fmt(payout.amount_paise)}</td>
                    <td className="px-5 py-3.5 text-sub capitalize text-xs">{payout.method}</td>
                    <td className="px-5 py-3.5">
                      <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold capitalize ${PAYOUT_STATUS_COLOR[payout.status] ?? 'bg-card text-sub'}`}>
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
