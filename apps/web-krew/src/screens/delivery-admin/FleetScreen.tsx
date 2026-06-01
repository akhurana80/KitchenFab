import { useState, useEffect, useCallback } from 'react';
import { api } from '../../api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../components/Toast';
import { TableSkeleton } from '../../components/Skeleton';
import { shortId } from '../../utils/format';
import type { DriverOnboardingApplication } from '../../types';

// ── Types ─────────────────────────────────────────────────────────────────────

type DeliveryOrder = {
  id: string;
  status: string;
  restaurant_name: string;
  customer_name: string | null;
  customer_phone: string | null;
  delivery_address: string;
  assigned_driver?: { id: string; name: string | null; phone: string | null } | null;
};

type Driver = {
  id: string;
  phone: string | null;
  name: string | null;
};

type LoadDriver = {
  id: string;
  phone: string | null;
  active_orders: number;
  capacity_score: number;
};

type Tab = 'orders' | 'drivers' | 'kyc';

// ── Status Badge ──────────────────────────────────────────────────────────────

function StatusBadge({ status }: { status: string }) {
  const map: Record<string, string> = {
    pending:    'bg-warning/15 text-warning',
    approved:   'bg-success/15 text-success',
    rejected:   'bg-primary/15 text-primary',
    completed:  'bg-info/15 text-info',
    in_progress:'bg-info/15 text-info',
    failed:     'bg-primary/15 text-primary',
  };
  const cls = map[status] ?? 'bg-border/50 text-sub';
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold capitalize ${cls}`}>
      {status.replace(/_/g, ' ')}
    </span>
  );
}

function OrderStatusBadge({ status }: { status: string }) {
  const map: Record<string, string> = {
    pending:     'bg-warning/15 text-warning',
    accepted:    'bg-info/15 text-info',
    preparing:   'bg-info/15 text-info',
    ready:       'bg-success/15 text-success',
    picked_up:   'bg-success/15 text-success',
    on_the_way:  'bg-success/15 text-success',
    delivered:   'bg-success/15 text-success',
    cancelled:   'bg-primary/15 text-primary',
  };
  const cls = map[status] ?? 'bg-border/50 text-sub';
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold capitalize ${cls}`}>
      {status.replace(/_/g, ' ')}
    </span>
  );
}

// ── Assign Driver Modal ───────────────────────────────────────────────────────

function AssignDriverModal({
  orderId,
  drivers,
  onAssign,
  onClose,
}: {
  orderId: string;
  drivers: Driver[];
  onAssign: (orderId: string, driverId: string) => Promise<void>;
  onClose: () => void;
}) {
  const [assigning, setAssigning] = useState<string | null>(null);

  async function handleAssign(driverId: string) {
    setAssigning(driverId);
    try {
      await onAssign(orderId, driverId);
      onClose();
    } finally {
      setAssigning(null);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} />
      <div className="relative bg-surface border border-border rounded-2xl w-full max-w-md shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-border">
          <div>
            <h3 className="text-base font-black text-text">Assign Driver</h3>
            <p className="text-xs text-sub mt-0.5">Order #{shortId(orderId)}</p>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 flex items-center justify-center rounded-lg text-muted hover:text-text hover:bg-card transition-all"
          >
            ✕
          </button>
        </div>

        {/* Driver List */}
        <div className="p-4 space-y-2 max-h-80 overflow-y-auto">
          {drivers.length === 0 ? (
            <p className="text-sm text-muted text-center py-6">No available drivers</p>
          ) : (
            drivers.map((driver) => (
              <button
                key={driver.id}
                onClick={() => void handleAssign(driver.id)}
                disabled={assigning === driver.id}
                className="w-full flex items-center justify-between px-4 py-3 rounded-xl border border-border hover:border-primary hover:bg-card text-left transition-all disabled:opacity-50"
              >
                <div>
                  <p className="text-sm font-bold text-text">{driver.name ?? 'Unknown Driver'}</p>
                  <p className="text-xs text-sub mt-0.5">{driver.phone ?? '—'}</p>
                </div>
                {assigning === driver.id ? (
                  <span className="text-xs text-muted">Assigning…</span>
                ) : (
                  <span className="text-xs font-semibold text-primary">Assign</span>
                )}
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

// ── Orders Tab ────────────────────────────────────────────────────────────────

function OrdersTab() {
  const { token } = useAuth();
  const { show } = useToast();

  const [orders, setOrders] = useState<DeliveryOrder[]>([]);
  const [drivers, setDrivers] = useState<Driver[]>([]);
  const [loadDrivers, setLoadDrivers] = useState<LoadDriver[]>([]);
  const [loading, setLoading] = useState(true);
  const [autoAssigning, setAutoAssigning] = useState<string | null>(null);
  const [assignModal, setAssignModal] = useState<string | null>(null);

  const fetchAll = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    try {
      const [ordersData, driversData, loadData] = await Promise.all([
        api.deliveryAdminOrders(token),
        api.deliveryDrivers(token),
        api.driverLoadBalancing(token),
      ]);
      setOrders((ordersData ?? []) as DeliveryOrder[]);
      setDrivers(driversData ?? []);
      setLoadDrivers(loadData ?? []);
    } catch (e) {
      show(e instanceof Error ? e.message : 'Failed to load fleet data', 'error');
    } finally {
      setLoading(false);
    }
  }, [token, show]);

  useEffect(() => { void fetchAll(); }, [fetchAll]);

  async function handleAssignDriver(orderId: string, driverId: string) {
    if (!token) return;
    try {
      await api.assignDriver(token, orderId, driverId);
      show('Driver assigned successfully', 'success');
      void fetchAll();
    } catch (e) {
      show(e instanceof Error ? e.message : 'Failed to assign driver', 'error');
      throw e;
    }
  }

  async function handleAutoAssign(orderId: string) {
    if (!token) return;
    const confirmed = window.confirm(`Auto-assign the best available driver to order #${shortId(orderId)}?`);
    if (!confirmed) return;
    setAutoAssigning(orderId);
    try {
      await api.assignBestDriver(token, orderId);
      show('Best driver assigned automatically', 'success');
      void fetchAll();
    } catch (e) {
      show(e instanceof Error ? e.message : 'Auto-assign failed', 'error');
    } finally {
      setAutoAssigning(null);
    }
  }

  if (loading) {
    return (
      <div className="space-y-6">
        <TableSkeleton rows={5} cols={6} />
      </div>
    );
  }

  return (
    <div className="space-y-8">
      {/* Active Delivery Orders */}
      <section>
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-base font-black text-text">Active Delivery Orders</h2>
          <button
            onClick={() => void fetchAll()}
            className="px-3 py-1.5 rounded-lg text-xs font-semibold text-sub border border-border hover:border-muted hover:text-text transition-all"
          >
            Refresh
          </button>
        </div>

        {orders.length === 0 ? (
          <div className="bg-surface border border-border rounded-xl p-10 text-center">
            <p className="text-sm text-muted">No active delivery orders.</p>
          </div>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-border">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border bg-card">
                  <th className="text-left px-4 py-3 text-xs font-semibold text-muted uppercase tracking-wider">ID</th>
                  <th className="text-left px-4 py-3 text-xs font-semibold text-muted uppercase tracking-wider">Status</th>
                  <th className="text-left px-4 py-3 text-xs font-semibold text-muted uppercase tracking-wider">Restaurant</th>
                  <th className="text-left px-4 py-3 text-xs font-semibold text-muted uppercase tracking-wider">Customer</th>
                  <th className="text-left px-4 py-3 text-xs font-semibold text-muted uppercase tracking-wider">Delivery Address</th>
                  <th className="text-left px-4 py-3 text-xs font-semibold text-muted uppercase tracking-wider">Driver</th>
                  <th className="text-left px-4 py-3 text-xs font-semibold text-muted uppercase tracking-wider">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {orders.map((order) => (
                  <tr key={order.id} className="bg-surface hover:bg-card transition-colors">
                    <td className="px-4 py-3 font-mono text-xs text-muted font-semibold">
                      #{shortId(order.id)}
                    </td>
                    <td className="px-4 py-3">
                      <OrderStatusBadge status={order.status} />
                    </td>
                    <td className="px-4 py-3">
                      <span className="text-sm font-semibold text-text">{order.restaurant_name}</span>
                    </td>
                    <td className="px-4 py-3">
                      <p className="text-sm text-text">{order.customer_name ?? '—'}</p>
                      <p className="text-xs text-muted">{order.customer_phone ?? ''}</p>
                    </td>
                    <td className="px-4 py-3">
                      <p className="text-xs text-sub max-w-[160px] truncate" title={order.delivery_address}>
                        {order.delivery_address}
                      </p>
                    </td>
                    <td className="px-4 py-3">
                      {order.assigned_driver ? (
                        <div>
                          <p className="text-sm font-semibold text-text">{order.assigned_driver.name ?? 'Driver'}</p>
                          <p className="text-xs text-muted">{order.assigned_driver.phone ?? ''}</p>
                        </div>
                      ) : (
                        <span className="text-xs text-muted italic">Unassigned</span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => setAssignModal(order.id)}
                          className="px-3 py-1.5 rounded-lg text-xs font-bold border border-border text-sub hover:border-primary hover:text-primary transition-all"
                        >
                          Assign Driver
                        </button>
                        <button
                          onClick={() => void handleAutoAssign(order.id)}
                          disabled={autoAssigning === order.id}
                          className="px-3 py-1.5 rounded-lg text-xs font-bold bg-primary/10 text-primary hover:bg-primary/20 disabled:opacity-50 transition-all"
                        >
                          {autoAssigning === order.id ? 'Assigning…' : 'Auto-Assign Best'}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Driver Load Balancing */}
      <section>
        <h2 className="text-base font-black text-text mb-4">Driver Load Balancing</h2>

        {loadDrivers.length === 0 ? (
          <div className="bg-surface border border-border rounded-xl p-8 text-center">
            <p className="text-sm text-muted">No driver load data available.</p>
          </div>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-border">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border bg-card">
                  <th className="text-left px-4 py-3 text-xs font-semibold text-muted uppercase tracking-wider">Driver</th>
                  <th className="text-left px-4 py-3 text-xs font-semibold text-muted uppercase tracking-wider">Phone</th>
                  <th className="text-left px-4 py-3 text-xs font-semibold text-muted uppercase tracking-wider">Active Orders</th>
                  <th className="text-left px-4 py-3 text-xs font-semibold text-muted uppercase tracking-wider">Capacity Score</th>
                  <th className="text-left px-4 py-3 text-xs font-semibold text-muted uppercase tracking-wider">Load</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {loadDrivers.map((d) => {
                  const score = d.capacity_score ?? 0;
                  const barColor =
                    score >= 0.75 ? 'bg-primary' :
                    score >= 0.4  ? 'bg-warning' :
                    'bg-success';
                  return (
                    <tr key={d.id} className="bg-surface hover:bg-card transition-colors">
                      <td className="px-4 py-3 font-mono text-xs text-muted">#{shortId(d.id)}</td>
                      <td className="px-4 py-3 text-sm text-text">{d.phone ?? '—'}</td>
                      <td className="px-4 py-3">
                        <span className="text-sm font-bold text-text">{d.active_orders}</span>
                      </td>
                      <td className="px-4 py-3">
                        <span className="text-sm font-semibold text-sub">{score.toFixed(2)}</span>
                      </td>
                      <td className="px-4 py-3 min-w-[120px]">
                        <div className="flex items-center gap-2">
                          <div className="flex-1 h-1.5 bg-card rounded-full overflow-hidden">
                            <div
                              className={`h-full rounded-full transition-all ${barColor}`}
                              style={{ width: `${Math.min(score * 100, 100)}%` }}
                            />
                          </div>
                          <span className="text-xs text-muted w-8">{Math.round(score * 100)}%</span>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Assign Modal */}
      {assignModal && (
        <AssignDriverModal
          orderId={assignModal}
          drivers={drivers}
          onAssign={handleAssignDriver}
          onClose={() => setAssignModal(null)}
        />
      )}
    </div>
  );
}

// ── Drivers Tab ───────────────────────────────────────────────────────────────

function DriversTab() {
  const { token } = useAuth();
  const { show } = useToast();

  const [drivers, setDrivers] = useState<Driver[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!token) return;
    setLoading(true);
    api.deliveryDrivers(token)
      .then((data) => setDrivers(data ?? []))
      .catch((e) => show(e instanceof Error ? e.message : 'Failed to load drivers', 'error'))
      .finally(() => setLoading(false));
  }, [token, show]);

  if (loading) {
    return <TableSkeleton rows={6} cols={3} />;
  }

  return (
    <div>
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-base font-black text-text">All Drivers</h2>
        <span className="text-xs text-muted">{drivers.length} total</span>
      </div>

      {drivers.length === 0 ? (
        <div className="bg-surface border border-border rounded-xl p-10 text-center">
          <p className="text-sm text-muted">No drivers found.</p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-border">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border bg-card">
                <th className="text-left px-4 py-3 text-xs font-semibold text-muted uppercase tracking-wider">#</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-muted uppercase tracking-wider">Driver ID</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-muted uppercase tracking-wider">Name</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-muted uppercase tracking-wider">Phone</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {drivers.map((driver, idx) => (
                <tr key={driver.id} className="bg-surface hover:bg-card transition-colors">
                  <td className="px-4 py-3 text-xs text-muted">{idx + 1}</td>
                  <td className="px-4 py-3 font-mono text-xs text-muted">#{shortId(driver.id)}</td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-3">
                      <div className="w-8 h-8 rounded-full bg-primary/15 flex items-center justify-center text-xs font-bold text-primary flex-shrink-0">
                        {(driver.name ?? 'D').charAt(0).toUpperCase()}
                      </div>
                      <span className="text-sm font-semibold text-text">{driver.name ?? 'Unknown'}</span>
                    </div>
                  </td>
                  <td className="px-4 py-3 text-sm text-sub">{driver.phone ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

// ── Driver KYC Tab ────────────────────────────────────────────────────────────

function KycTab() {
  const { token } = useAuth();
  const { show } = useToast();

  const [apps, setApps] = useState<DriverOnboardingApplication[]>([]);
  const [loading, setLoading] = useState(true);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [updating, setUpdating] = useState<string | null>(null);

  const fetchApps = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    try {
      const data = await api.driverOnboardingApplications(token);
      setApps(data ?? []);
      const initNotes: Record<string, string> = {};
      (data ?? []).forEach((a) => { initNotes[a.id] = a.admin_note ?? ''; });
      setNotes(initNotes);
    } catch (e) {
      show(e instanceof Error ? e.message : 'Failed to load applications', 'error');
    } finally {
      setLoading(false);
    }
  }, [token, show]);

  useEffect(() => { void fetchApps(); }, [fetchApps]);

  async function handleApproval(
    id: string,
    status: 'approved' | 'rejected' | 'pending',
  ) {
    if (!token) return;
    setUpdating(id);
    try {
      await api.updateDriverApplicationApproval(token, id, status, notes[id] || undefined);
      show(
        status === 'approved' ? 'Application approved' :
        status === 'rejected' ? 'Application rejected' :
        'Status reset to pending',
        status === 'approved' ? 'success' : 'info',
      );
      void fetchApps();
    } catch (e) {
      show(e instanceof Error ? e.message : 'Action failed', 'error');
    } finally {
      setUpdating(null);
    }
  }

  if (loading) {
    return <TableSkeleton rows={5} cols={7} />;
  }

  return (
    <div>
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-base font-black text-text">Driver KYC Applications</h2>
        <span className="text-xs text-muted">{apps.length} applications</span>
      </div>

      {apps.length === 0 ? (
        <div className="bg-surface border border-border rounded-xl p-10 text-center">
          <p className="text-sm text-muted">No KYC applications found.</p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-border">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border bg-card">
                <th className="text-left px-4 py-3 text-xs font-semibold text-muted uppercase tracking-wider">Name</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-muted uppercase tracking-wider">Phone</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-muted uppercase tracking-wider">Aadhaar</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-muted uppercase tracking-wider">OCR</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-muted uppercase tracking-wider">Selfie</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-muted uppercase tracking-wider">Background</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-muted uppercase tracking-wider">Approval</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-muted uppercase tracking-wider min-w-[280px]">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {apps.map((app) => (
                <tr key={app.id} className="bg-surface hover:bg-card transition-colors align-top">
                  <td className="px-4 py-3">
                    <span className="text-sm font-semibold text-text">{app.full_name}</span>
                  </td>
                  <td className="px-4 py-3 text-sm text-sub">{app.phone ?? '—'}</td>
                  <td className="px-4 py-3">
                    <span className="font-mono text-xs text-sub">
                      {app.aadhaar_last4 ? `••••${app.aadhaar_last4}` : '—'}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge status={app.ocr_status} />
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge status={app.selfie_status} />
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge status={app.background_check_status} />
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge status={app.approval_status} />
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex flex-col gap-2">
                      <input
                        type="text"
                        placeholder="Admin note…"
                        value={notes[app.id] ?? ''}
                        onChange={(e) => setNotes((prev) => ({ ...prev, [app.id]: e.target.value }))}
                        className="w-full px-3 py-1.5 rounded-lg text-xs bg-card border border-border text-text placeholder-muted focus:outline-none focus:border-muted transition-colors"
                      />
                      <div className="flex gap-2">
                        <button
                          onClick={() => void handleApproval(app.id, 'approved')}
                          disabled={updating === app.id}
                          className="flex-1 py-1.5 rounded-lg text-xs font-bold text-white bg-success hover:bg-success/90 disabled:opacity-50 transition-all"
                        >
                          {updating === app.id ? '…' : 'Approve'}
                        </button>
                        <button
                          onClick={() => void handleApproval(app.id, 'rejected')}
                          disabled={updating === app.id}
                          className="flex-1 py-1.5 rounded-lg text-xs font-bold text-white bg-primary hover:bg-primary/90 disabled:opacity-50 transition-all"
                        >
                          {updating === app.id ? '…' : 'Reject'}
                        </button>
                      </div>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

// ── Main Screen ───────────────────────────────────────────────────────────────

const TABS: { key: Tab; label: string }[] = [
  { key: 'orders',  label: 'Orders'     },
  { key: 'drivers', label: 'Drivers'    },
  { key: 'kyc',     label: 'Driver KYC' },
];

export default function FleetScreen() {
  const [activeTab, setActiveTab] = useState<Tab>('orders');

  return (
    <div className="min-h-screen bg-[#0A0A0A] text-text">
      <div className="max-w-screen-xl mx-auto px-6 py-8 space-y-6">

        {/* Header */}
        <div className="flex items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-black text-text tracking-tight">Fleet Management</h1>
            <p className="text-sm text-sub mt-1">Manage delivery orders, drivers, and KYC applications.</p>
          </div>
        </div>

        {/* Tabs */}
        <div className="flex items-center gap-1 p-1 bg-[#141414] border border-[#2A2A2A] rounded-xl w-fit">
          {TABS.map((tab) => (
            <button
              key={tab.key}
              onClick={() => setActiveTab(tab.key)}
              className={`px-5 py-2 rounded-lg text-sm font-bold transition-all ${
                activeTab === tab.key
                  ? 'bg-[#1E1E1E] text-text shadow-sm'
                  : 'text-muted hover:text-sub'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Tab Content */}
        <div>
          {activeTab === 'orders'  && <OrdersTab  />}
          {activeTab === 'drivers' && <DriversTab />}
          {activeTab === 'kyc'     && <KycTab     />}
        </div>
      </div>
    </div>
  );
}
