import { useState, useEffect, useCallback } from 'react';
import { api } from '../../api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../components/Toast';
import { Skeleton, TableSkeleton } from '../../components/Skeleton';
import OrderDetailModal from '../../components/OrderDetailModal';
import { fmt, timeAgo, shortId } from '../../utils/format';
import type { AdminDashboard } from '../../types';

// ─── Constants ────────────────────────────────────────────────────────────────

const ACTIVE_STATUSES = new Set([
  'pending', 'created', 'accepted', 'preparing', 'ready', 'picked_up', 'on_the_way',
]);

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

const PIPELINE_DOT: Record<string, string> = {
  pending:    'bg-yellow-400',
  created:    'bg-yellow-400',
  accepted:   'bg-blue-400',
  preparing:  'bg-orange-400',
  ready:      'bg-green-400',
  picked_up:  'bg-purple-400',
  on_the_way: 'bg-purple-400',
  delivered:  'bg-success',
  completed:  'bg-success',
  cancelled:  'bg-primary',
};

// ─── Sub-components ───────────────────────────────────────────────────────────

function MetricCard({
  label,
  value,
  color = 'text-text',
  icon,
}: {
  label: string;
  value: string | number;
  color?: string;
  icon: string;
}) {
  return (
    <div className="bg-surface border border-border rounded-2xl p-5 flex flex-col gap-2">
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold text-muted uppercase tracking-wider">{label}</span>
        <span className="text-xl">{icon}</span>
      </div>
      <p className={`text-2xl font-black leading-none ${color}`}>{value}</p>
    </div>
  );
}

function StatusBadge({ status }: { status: string }) {
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-bold uppercase ${STATUS_COLOR[status] ?? 'bg-card text-sub'}`}>
      {status.replace(/_/g, ' ')}
    </span>
  );
}

// ─── Loading Skeleton ─────────────────────────────────────────────────────────

function DashboardSkeleton() {
  return (
    <div className="p-6 space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <Skeleton className="h-8 w-36" />
        <Skeleton className="h-5 w-24" />
      </div>
      {/* Metric cards */}
      <div className="grid grid-cols-4 gap-4">
        {[1, 2, 3, 4].map(i => <Skeleton key={i} className="h-28 rounded-2xl" />)}
      </div>
      {/* Pipeline */}
      <Skeleton className="h-24 rounded-2xl" />
      {/* Payments table */}
      <Skeleton className="h-48 rounded-2xl" />
      {/* Recent orders */}
      <TableSkeleton rows={5} cols={6} />
    </div>
  );
}

// ─── DashboardScreen ──────────────────────────────────────────────────────────

export default function DashboardScreen() {
  const { token } = useAuth();
  const { show }  = useToast();

  const [data,        setData]        = useState<AdminDashboard | null>(null);
  const [loading,     setLoading]     = useState(true);
  const [lastRefresh, setLastRefresh] = useState<Date>(new Date());
  const [countdown,   setCountdown]   = useState(30);
  const [modalId,     setModalId]     = useState<string | null>(null);

  // ── Fetch ─────────────────────────────────────────────────────────────────

  const load = useCallback(async () => {
    if (!token) return;
    try {
      const d = await api.adminDashboard(token);
      setData(d);
      setLastRefresh(new Date());
      setCountdown(30);
    } catch (err) {
      show(err instanceof Error ? err.message : 'Failed to load dashboard', 'error');
    } finally {
      setLoading(false);
    }
  }, [token, show]);

  useEffect(() => { load(); }, [load]);

  // Auto-refresh every 30s
  useEffect(() => {
    const interval = setInterval(() => {
      setCountdown(c => {
        if (c <= 1) { load(); return 30; }
        return c - 1;
      });
    }, 1000);
    return () => clearInterval(interval);
  }, [load]);

  // ── Derived metrics ───────────────────────────────────────────────────────

  const totalOrders  = data?.ordersByStatus.reduce((s, r) => s + r.count, 0) ?? 0;
  const activeOrders = data?.ordersByStatus
    .filter(r => ACTIVE_STATUSES.has(r.status))
    .reduce((s, r) => s + r.count, 0) ?? 0;

  // ── Loading ───────────────────────────────────────────────────────────────

  if (loading) return <DashboardSkeleton />;

  // ── Render ────────────────────────────────────────────────────────────────

  return (
    <div className="p-6 space-y-6 max-w-7xl mx-auto">

      {/* ── Header ─────────────────────────────────────────────────────────── */}
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-black text-text tracking-tight">Dashboard</h1>
        <div className="flex items-center gap-2 text-xs text-muted">
          <span className="inline-block w-2 h-2 rounded-full bg-success animate-pulse" />
          <span>Auto-refresh in {countdown}s</span>
          <span className="text-border">·</span>
          <span>Updated {timeAgo(lastRefresh.toISOString())}</span>
        </div>
      </div>

      {/* ── Metric cards ───────────────────────────────────────────────────── */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <MetricCard
          label="Total Users"
          value={(data?.users ?? 0).toLocaleString()}
          icon="👥"
        />
        <MetricCard
          label="GMV Today"
          value={fmt(data?.revenuePaise ?? 0)}
          color="text-success"
          icon="💰"
        />
        <MetricCard
          label="Total Orders"
          value={totalOrders.toLocaleString()}
          icon="📋"
        />
        <MetricCard
          label="Active Orders"
          value={activeOrders.toLocaleString()}
          color="text-warning"
          icon="🔥"
        />
      </div>

      {/* ── Order pipeline ─────────────────────────────────────────────────── */}
      <div className="bg-surface border border-border rounded-2xl p-5">
        <p className="text-xs font-bold text-muted uppercase tracking-wider mb-4">Order Pipeline</p>
        <div className="flex flex-wrap gap-3">
          {(data?.ordersByStatus ?? []).map(({ status, count }) => (
            <div
              key={status}
              className="bg-card border border-border rounded-xl px-4 py-3 flex items-center gap-2.5 min-w-[100px]"
            >
              <span className={`w-2 h-2 rounded-full flex-shrink-0 ${PIPELINE_DOT[status] ?? 'bg-muted'}`} />
              <div>
                <p className="text-xs text-muted capitalize leading-none mb-1">{status.replace(/_/g, ' ')}</p>
                <p className="text-lg font-black text-text leading-none">{count}</p>
              </div>
            </div>
          ))}
          {(!data?.ordersByStatus || data.ordersByStatus.length === 0) && (
            <p className="text-sm text-muted">No order data.</p>
          )}
        </div>
      </div>

      {/* ── Payment provider stats ─────────────────────────────────────────── */}
      <div className="bg-surface border border-border rounded-2xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-border">
          <p className="text-xs font-bold text-muted uppercase tracking-wider">Payment Provider Stats</p>
        </div>
        {(!data?.payments || data.payments.length === 0) ? (
          <div className="px-5 py-6 text-sm text-muted">No payment data.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border">
                  <th className="text-left px-5 py-3 text-xs font-semibold text-muted uppercase tracking-wider">Provider</th>
                  <th className="text-left px-5 py-3 text-xs font-semibold text-muted uppercase tracking-wider">Status</th>
                  <th className="text-right px-5 py-3 text-xs font-semibold text-muted uppercase tracking-wider">Count</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {data.payments.map((p, i) => (
                  <tr key={i} className="hover:bg-card/50 transition-colors">
                    <td className="px-5 py-3.5 font-semibold text-text capitalize">{p.provider}</td>
                    <td className="px-5 py-3.5">
                      <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold capitalize ${
                        p.status === 'success' || p.status === 'captured'
                          ? 'bg-success/15 text-success'
                          : p.status === 'failed' || p.status === 'failure'
                          ? 'bg-primary/15 text-primary'
                          : 'bg-warning/15 text-warning'
                      }`}>
                        {p.status}
                      </span>
                    </td>
                    <td className="px-5 py-3.5 text-right font-bold text-text">{p.count.toLocaleString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* ── Recent orders ──────────────────────────────────────────────────── */}
      <div className="bg-surface border border-border rounded-2xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-border">
          <p className="text-xs font-bold text-muted uppercase tracking-wider">Recent Orders</p>
        </div>
        {(!data?.recentOrders || data.recentOrders.length === 0) ? (
          <div className="px-5 py-6 text-sm text-muted">No recent orders.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border">
                  <th className="text-left px-5 py-3 text-xs font-semibold text-muted uppercase tracking-wider">ID</th>
                  <th className="text-left px-5 py-3 text-xs font-semibold text-muted uppercase tracking-wider">Status</th>
                  <th className="text-left px-5 py-3 text-xs font-semibold text-muted uppercase tracking-wider">Restaurant</th>
                  <th className="text-left px-5 py-3 text-xs font-semibold text-muted uppercase tracking-wider">Customer</th>
                  <th className="text-right px-5 py-3 text-xs font-semibold text-muted uppercase tracking-wider">Amount</th>
                  <th className="text-right px-5 py-3 text-xs font-semibold text-muted uppercase tracking-wider">Time</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {data.recentOrders.map(order => (
                  <tr
                    key={order.id}
                    onClick={() => setModalId(order.id)}
                    className="hover:bg-card/50 transition-colors cursor-pointer"
                  >
                    <td className="px-5 py-3.5">
                      <span className="font-mono text-xs text-info font-bold">#{shortId(order.id)}</span>
                    </td>
                    <td className="px-5 py-3.5">
                      <StatusBadge status={order.status} />
                    </td>
                    <td className="px-5 py-3.5 text-sub max-w-[160px] truncate">{order.restaurant_name}</td>
                    <td className="px-5 py-3.5">
                      <div className="leading-tight">
                        {order.customer_name && (
                          <p className="text-text font-medium text-xs">{order.customer_name}</p>
                        )}
                        {order.customer_phone && (
                          <p className="text-muted text-xs">{order.customer_phone}</p>
                        )}
                        {!order.customer_name && !order.customer_phone && (
                          <span className="text-muted">—</span>
                        )}
                      </div>
                    </td>
                    <td className="px-5 py-3.5 text-right font-bold text-text">{fmt(order.total_paise)}</td>
                    <td className="px-5 py-3.5 text-right text-muted text-xs">{timeAgo(order.created_at)}</td>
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
