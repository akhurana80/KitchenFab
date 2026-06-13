import { useState, useEffect, useCallback } from 'react';
import { api } from '../../api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../components/Toast';
import { Skeleton, TableSkeleton } from '../../components/Skeleton';
import OrderDetailModal from '../../components/OrderDetailModal';
import { BarChart, DonutChart, type BarDatum, type DonutDatum } from '../../components/charts';
import { Users, IndianRupee, Receipt, Zap, TrendingUp, CreditCard, Truck } from '../../components/icons';
import { ModeChip } from '../../utils/modeMeta';
import { fmt, timeAgo, shortId } from '../../utils/format';
import type { AdminDashboard } from '../../types';

// ─── Constants ────────────────────────────────────────────────────────────────

const ACTIVE_STATUSES = new Set([
  'pending', 'created', 'accepted', 'preparing', 'ready', 'picked_up', 'on_the_way',
]);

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

const STATUS_CHART_COLOR: Record<string, string> = {
  pending:    '#FF9F0A',
  created:    '#FF9F0A',
  accepted:   '#0A84FF',
  preparing:  '#FF6B35',
  ready:      '#34C759',
  picked_up:  '#BF5AF2',
  on_the_way: '#BF5AF2',
  delivered:  '#34C759',
  completed:  '#34C759',
  cancelled:  '#E23744',
};

const PROVIDER_COLORS = ['#0A84FF', '#BF5AF2', '#FF9F0A', '#34C759', '#FF6B35', '#E23744'];

// ─── Sub-components ───────────────────────────────────────────────────────────

function MetricCard({
  label,
  value,
  color = 'text-text',
  icon,
  chip,
}: {
  label: string;
  value: string | number;
  color?: string;
  icon: React.ReactNode;
  chip: string;
}) {
  return (
    <div className="card card-hover p-5 flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold text-muted uppercase tracking-wider">{label}</span>
        <span className={`icon-chip ${chip}`}>{icon}</span>
      </div>
      <p className={`text-2xl font-black leading-none tabular-nums ${color}`}>{value}</p>
    </div>
  );
}

function StatusBadge({ status }: { status: string }) {
  return (
    <span className={STATUS_BADGE[status] ?? 'badge-neutral'}>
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
      <Skeleton className="h-56 rounded-2xl" />
      {/* Charts */}
      <div className="grid grid-cols-2 gap-4">
        <Skeleton className="h-56 rounded-2xl" />
        <Skeleton className="h-56 rounded-2xl" />
      </div>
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

  // Pipeline → BarChart
  const pipelineData: BarDatum[] = (data?.ordersByStatus ?? []).map(({ status, count }) => ({
    label: status.replace(/_/g, ' '),
    value: count,
    color: STATUS_CHART_COLOR[status] ?? '#6B6B76',
  }));

  // Payments → provider breakdown DonutChart
  const providerTotals = new Map<string, number>();
  for (const p of data?.payments ?? []) {
    providerTotals.set(p.provider, (providerTotals.get(p.provider) ?? 0) + p.count);
  }
  const providerData: DonutDatum[] = [...providerTotals.entries()].map(([provider, count], i) => ({
    label: provider,
    value: count,
    color: PROVIDER_COLORS[i % PROVIDER_COLORS.length],
  }));

  // Delivery outcomes (completed / cancelled / in-flight) → DonutChart
  const deliveredCount = (data?.ordersByStatus ?? [])
    .filter(r => r.status === 'delivered' || r.status === 'completed')
    .reduce((s, r) => s + r.count, 0);
  const cancelledCount = (data?.ordersByStatus ?? [])
    .filter(r => r.status === 'cancelled')
    .reduce((s, r) => s + r.count, 0);
  const outcomeData: DonutDatum[] = [
    { label: 'Delivered / completed', value: deliveredCount, color: '#34C759' },
    { label: 'In progress',           value: activeOrders,   color: '#0A84FF' },
    { label: 'Cancelled',             value: cancelledCount, color: '#E23744' },
  ];

  // ── Loading ───────────────────────────────────────────────────────────────

  if (loading) return <DashboardSkeleton />;

  // ── Render ────────────────────────────────────────────────────────────────

  return (
    <div className="p-6 space-y-6 max-w-7xl mx-auto animate-page-in">

      {/* ── Header ─────────────────────────────────────────────────────────── */}
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-black text-text tracking-tight">Dashboard</h1>
        <div className="flex items-center gap-2 text-xs text-muted tabular-nums">
          <span className="inline-block w-2 h-2 rounded-full bg-success pulse-dot" />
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
          icon={<Users size={20} />}
          chip="bg-info/15 text-info"
        />
        <MetricCard
          label="GMV Today"
          value={fmt(data?.revenuePaise ?? 0)}
          color="text-success"
          icon={<IndianRupee size={20} />}
          chip="bg-success/15 text-success"
        />
        <MetricCard
          label="Total Orders"
          value={totalOrders.toLocaleString()}
          icon={<Receipt size={20} />}
          chip="bg-purple/15 text-purple"
        />
        <MetricCard
          label="Active Orders"
          value={activeOrders.toLocaleString()}
          color="text-warning"
          icon={<Zap size={20} />}
          chip="bg-warning/15 text-warning"
        />
      </div>

      {/* ── Order pipeline (bar chart) ─────────────────────────────────────── */}
      <div className="card p-5">
        <div className="flex items-center gap-2.5 mb-5">
          <span className="icon-chip w-8 h-8 rounded-lg bg-info/15 text-info">
            <TrendingUp size={16} />
          </span>
          <p className="text-xs font-bold text-muted uppercase tracking-wider">Order Pipeline</p>
        </div>
        {pipelineData.length > 0 ? (
          <BarChart data={pipelineData} height={150} />
        ) : (
          <p className="text-sm text-muted">No order data.</p>
        )}
      </div>

      {/* ── Charts row: payments + delivery outcomes ───────────────────────── */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="card p-5">
          <div className="flex items-center gap-2.5 mb-5">
            <span className="icon-chip w-8 h-8 rounded-lg bg-purple/15 text-purple">
              <CreditCard size={16} />
            </span>
            <p className="text-xs font-bold text-muted uppercase tracking-wider">Payments by Provider</p>
          </div>
          {providerData.length > 0 ? (
            <DonutChart data={providerData} centerSub="payments" />
          ) : (
            <p className="text-sm text-muted">No payment data.</p>
          )}
        </div>

        <div className="card p-5">
          <div className="flex items-center gap-2.5 mb-5">
            <span className="icon-chip w-8 h-8 rounded-lg bg-success/15 text-success">
              <Truck size={16} />
            </span>
            <p className="text-xs font-bold text-muted uppercase tracking-wider">Delivery Outcomes</p>
          </div>
          {totalOrders > 0 ? (
            <DonutChart data={outcomeData} centerSub="orders" />
          ) : (
            <p className="text-sm text-muted">No order data.</p>
          )}
        </div>
      </div>

      {/* ── Payment provider stats table ───────────────────────────────────── */}
      <div className="card overflow-hidden">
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
                  <th className="th px-5">Provider</th>
                  <th className="th px-5">Status</th>
                  <th className="th px-5 text-right">Count</th>
                </tr>
              </thead>
              <tbody>
                {data.payments.map((p, i) => (
                  <tr key={i} className="tr-hover">
                    <td className="px-5 py-3.5 font-semibold text-text capitalize">{p.provider}</td>
                    <td className="px-5 py-3.5">
                      <span className={`${
                        p.status === 'success' || p.status === 'captured'
                          ? 'badge-success'
                          : p.status === 'failed' || p.status === 'failure'
                          ? 'badge-danger'
                          : 'badge-warning'
                      } capitalize`}>
                        {p.status}
                      </span>
                    </td>
                    <td className="px-5 py-3.5 text-right font-bold text-text tabular-nums">{p.count.toLocaleString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* ── Recent orders ──────────────────────────────────────────────────── */}
      <div className="card overflow-hidden">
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
                  <th className="th px-5">ID</th>
                  <th className="th px-5">Status</th>
                  <th className="th px-5">Restaurant</th>
                  <th className="th px-5">Customer</th>
                  <th className="th px-5 text-right">Amount</th>
                  <th className="th px-5 text-right">Time</th>
                </tr>
              </thead>
              <tbody>
                {data.recentOrders.map(order => (
                  <tr
                    key={order.id}
                    onClick={() => setModalId(order.id)}
                    className="tr-hover cursor-pointer"
                  >
                    <td className="px-5 py-3.5">
                      <span className="font-mono text-xs text-info font-bold">#{shortId(order.id)}</span>
                    </td>
                    <td className="px-5 py-3.5">
                      <StatusBadge status={order.status} />
                    </td>
                    <td className="px-5 py-3.5 text-sub max-w-[200px]">
                      <div className="flex items-center gap-2">
                        {order.order_type ? <ModeChip orderType={order.order_type} /> : null}
                        <span className="truncate">{order.restaurant_name}</span>
                      </div>
                    </td>
                    <td className="px-5 py-3.5">
                      <div className="leading-tight">
                        {order.customer_name && (
                          <p className="text-text font-medium text-xs">{order.customer_name}</p>
                        )}
                        {order.customer_phone && (
                          <p className="text-muted text-xs tabular-nums">{order.customer_phone}</p>
                        )}
                        {!order.customer_name && !order.customer_phone && (
                          <span className="text-muted">—</span>
                        )}
                      </div>
                    </td>
                    <td className="px-5 py-3.5 text-right font-bold text-text tabular-nums">{fmt(order.total_paise)}</td>
                    <td className="px-5 py-3.5 text-right text-muted text-xs tabular-nums">{timeAgo(order.created_at)}</td>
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
