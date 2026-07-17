import { useState, useEffect, useCallback, useRef } from 'react';
import { api } from '../../api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../components/Toast';
import { TableSkeleton } from '../../components/Skeleton';
import { useFocusTrap } from '../../hooks/useFocusTrap';
import { Search, X, Store, Spinner, ChevronLeft, ChevronRight, Settings, Check, RefreshCw } from '../../components/icons';

// ─── Types ────────────────────────────────────────────────────────────────────

type Restaurant = {
  id: string;
  name: string;
  address: string;
  approval_status: string;
  rejection_reason: string | null;
  is_active: boolean;
  cuisine_type?: string | null;
  owner_phone?: string | null;
  owner_email?: string | null;
  supports_delivery?: boolean;
  supports_pickup?: boolean;
  supports_dine_in?: boolean;
  supports_quick_dine_in?: boolean;
};

// ─── Constants ────────────────────────────────────────────────────────────────

const PAGE_SIZE = 10;

const APPROVAL_TABS = ['all', 'pending', 'approved', 'rejected'] as const;

const APPROVAL_BADGE: Record<string, string> = {
  approved: 'badge-success',
  pending:  'badge-warning',
  rejected: 'badge-danger',
};

// ─── Rejection Modal ──────────────────────────────────────────────────────────

function RejectionModal({
  restaurant,
  onConfirm,
  onClose,
}: {
  restaurant: Restaurant;
  onConfirm: (reason: string) => Promise<void>;
  onClose: () => void;
}) {
  const [reason,     setReason]     = useState('');
  const [submitting, setSubmitting] = useState(false);
  const panelRef = useFocusTrap<HTMLDivElement>();

  useEffect(() => {
    const handler = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [onClose]);

  async function handleConfirm() {
    if (!reason.trim()) return;
    setSubmitting(true);
    try { await onConfirm(reason.trim()); }
    finally { setSubmitting(false); }
  }

  return (
    <div
      className="modal-overlay flex items-center justify-center p-4"
      onClick={e => e.target === e.currentTarget && onClose()}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label="Reject restaurant"
        className="modal-panel w-full max-w-md"
      >
        {/* Header */}
        <div className="flex items-center justify-between p-5 border-b border-border">
          <h2 className="text-base font-bold text-text">Reject Restaurant</h2>
          <button onClick={onClose} aria-label="Close" className="btn-ghost btn-sm !px-2">
            <X size={18} />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4">
          <div className="bg-card rounded-xl px-4 py-3">
            <p className="text-xs text-muted font-semibold uppercase tracking-wider mb-0.5">Restaurant</p>
            <p className="text-sm text-text font-semibold">{restaurant.name}</p>
            <p className="text-xs text-sub truncate">{restaurant.address}</p>
          </div>

          <div>
            <label className="block text-xs font-semibold text-sub uppercase tracking-wider mb-2">
              Rejection Reason <span className="text-primary">*</span>
            </label>
            <textarea
              rows={3}
              value={reason}
              onChange={e => setReason(e.target.value)}
              placeholder="Explain why this restaurant is being rejected…"
              className="input resize-none"
            />
          </div>
        </div>

        {/* Footer */}
        <div className="flex gap-3 px-5 pb-5">
          <button onClick={onClose} className="btn-secondary flex-1">
            Cancel
          </button>
          <button
            onClick={handleConfirm}
            disabled={!reason.trim() || submitting}
            className="btn-primary flex-1"
          >
            {submitting ? (
              <>
                <Spinner size={16} />
                <span>Rejecting…</span>
              </>
            ) : (
              'Confirm Reject'
            )}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Action menu (row-click popup, mirrors the mobile menu) ─────────────────────

const titleCase = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

function ActionMenu({
  restaurant, busy, onManage, onApprove, onSetPending, onReject, onOffboard, onClose,
}: {
  restaurant: Restaurant;
  busy: boolean;
  onManage: () => void;
  onApprove: () => void;
  onSetPending: () => void;
  onReject: () => void;
  onOffboard: () => void;
  onClose: () => void;
}) {
  const panelRef = useFocusTrap<HTMLDivElement>();
  useEffect(() => {
    const handler = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [onClose]);

  const item = 'w-full flex items-center justify-center gap-2 px-4 py-3 rounded-xl text-sm font-semibold transition-colors disabled:opacity-40';

  return (
    <div className="modal-overlay flex items-center justify-center p-4" onClick={e => e.target === e.currentTarget && onClose()}>
      <div ref={panelRef} role="dialog" aria-modal="true" aria-label={`Manage ${restaurant.name}`} className="modal-panel w-full max-w-sm p-5">
        <div className="text-center mb-4">
          <p className="text-base font-bold text-text">{restaurant.name}</p>
          <p className="text-xs text-sub mt-0.5">Status: {titleCase(restaurant.approval_status)}</p>
        </div>
        <div className="space-y-2">
          <button onClick={onManage} disabled={busy} className={`${item} bg-info/15 text-info hover:bg-info/25`}>
            <Settings size={16} /> Manage
          </button>
          {restaurant.approval_status !== 'approved' && (
            <button onClick={onApprove} disabled={busy} className={`${item} bg-success/15 text-success hover:bg-success/25`}>
              <Check size={16} /> Approve
            </button>
          )}
          {restaurant.approval_status !== 'pending' && (
            <button onClick={onSetPending} disabled={busy} className={`${item} bg-warning/15 text-warning hover:bg-warning/25`}>
              <RefreshCw size={16} /> Set Pending
            </button>
          )}
          {restaurant.approval_status !== 'rejected' && (
            <button onClick={onReject} disabled={busy} className={`${item} bg-primary/15 text-primary hover:bg-primary/25`}>
              <X size={16} /> Reject
            </button>
          )}
          {restaurant.approval_status === 'approved' && (
            <button onClick={onOffboard} disabled={busy} className={`${item} bg-card border border-border text-primary hover:bg-card/80`}>
              Offboard
            </button>
          )}
          <button onClick={onClose} className={`${item} bg-card border border-border text-sub hover:text-text`}>
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Manage panel (details + order-type toggles + Menu link) ────────────────────

const ORDER_TYPES = [
  { key: 'supports_delivery',       param: 'supportsDelivery',    icon: '🛵', label: 'Delivery' },
  { key: 'supports_pickup',         param: 'supportsPickup',      icon: '🥡', label: 'Pickup' },
  { key: 'supports_dine_in',        param: 'supportsDineIn',      icon: '🍽️', label: 'Dine-In' },
  { key: 'supports_quick_dine_in',  param: 'supportsQuickDineIn', icon: '⚡', label: 'Instant Table' },
] as const;

function ManagePanel({
  restaurant, onOrderTypesChange, onClose,
}: {
  restaurant: Restaurant;
  onOrderTypesChange: (ot: { supports_delivery: boolean; supports_pickup: boolean; supports_dine_in: boolean; supports_quick_dine_in: boolean }) => void;
  onClose: () => void;
}) {
  const { token } = useAuth();
  const { show } = useToast();
  const panelRef = useFocusTrap<HTMLDivElement>();
  const [saving, setSaving] = useState<string | null>(null);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [onClose]);

  async function toggle(key: string, param: string, next: boolean) {
    if (!token) return;
    setSaving(key);
    try {
      const res = await api.adminUpdateRestaurantOrderTypes(token, restaurant.id, { [param]: next });
      onOrderTypesChange({
        supports_delivery: res.supports_delivery, supports_pickup: res.supports_pickup,
        supports_dine_in: res.supports_dine_in, supports_quick_dine_in: res.supports_quick_dine_in,
      });
    } catch (err) {
      show(err instanceof Error ? err.message : 'Failed to update order types', 'error');
    } finally {
      setSaving(null);
    }
  }

  return (
    <div className="modal-overlay flex items-center justify-center p-4" onClick={e => e.target === e.currentTarget && onClose()}>
      <div ref={panelRef} role="dialog" aria-modal="true" aria-label={`Manage ${restaurant.name}`} className="modal-panel w-full max-w-lg">
        {/* Header */}
        <div className="flex items-center justify-between p-5 border-b border-border">
          <h2 className="text-base font-bold text-text truncate pr-3">{restaurant.name}</h2>
          <button onClick={onClose} aria-label="Close" className="btn-ghost btn-sm !px-2"><X size={18} /></button>
        </div>

        <div className="p-5 space-y-5 max-h-[70vh] overflow-y-auto">
          {/* Details */}
          <div className="space-y-2">
            <p className="text-xs font-bold text-muted uppercase tracking-wider">Details</p>
            <div className="bg-card rounded-xl px-4 py-3 text-sm space-y-1.5">
              <div className="flex justify-between gap-4"><span className="text-sub">Address</span><span className="text-text text-right">{restaurant.address}</span></div>
              <div className="flex justify-between gap-4"><span className="text-sub">Approval</span><span className={APPROVAL_BADGE[restaurant.approval_status] ?? 'badge-neutral'}>{restaurant.approval_status}</span></div>
              <div className="flex justify-between gap-4"><span className="text-sub">Active</span><span className={restaurant.is_active ? 'text-success font-semibold' : 'text-muted font-semibold'}>{restaurant.is_active ? 'Active' : 'Inactive'}</span></div>
              {restaurant.cuisine_type && <div className="flex justify-between gap-4"><span className="text-sub">Cuisine</span><span className="text-text">{restaurant.cuisine_type}</span></div>}
              {restaurant.owner_phone && <div className="flex justify-between gap-4"><span className="text-sub">Owner</span><span className="text-text">{restaurant.owner_phone}</span></div>}
            </div>
          </div>

          {/* Order types */}
          <div className="space-y-2">
            <p className="text-xs font-bold text-muted uppercase tracking-wider">Order Types</p>
            <p className="text-xs text-sub">At least one must stay enabled.</p>
            <div className="space-y-2">
              {ORDER_TYPES.map(ot => {
                const on = restaurant[ot.key as keyof Restaurant] !== false;
                return (
                  <div key={ot.key} className="flex items-center justify-between bg-card rounded-xl px-4 py-3">
                    <span className="text-sm text-text font-medium">{ot.icon} {ot.label}</span>
                    <button
                      onClick={() => toggle(ot.key, ot.param, !on)}
                      disabled={saving === ot.key}
                      aria-label={`Toggle ${ot.label}`}
                      className={`relative inline-flex h-6 w-11 flex-shrink-0 items-center rounded-full transition-colors disabled:opacity-50 ${on ? 'bg-success' : 'bg-muted'}`}
                    >
                      <span className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${on ? 'translate-x-6' : 'translate-x-1'}`} />
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        <div className="px-5 pb-5">
          <button onClick={onClose} className="btn-secondary w-full">Done</button>
        </div>
      </div>
    </div>
  );
}

// ─── RestaurantsScreen ────────────────────────────────────────────────────────

export default function RestaurantsScreen() {
  const { token }  = useAuth();
  const { show }   = useToast();

  const [restaurants,  setRestaurants]  = useState<Restaurant[]>([]);
  const [total,        setTotal]        = useState(0);
  const [page,         setPage]         = useState(1);
  const [totalPages,   setTotalPages]   = useState(1);
  const [loading,      setLoading]      = useState(true);
  const [search,       setSearch]       = useState('');
  const [approvalTab,  setApprovalTab]  = useState<string>('all');

  // Action state
  const [approving,    setApproving]    = useState<Record<string, boolean>>({});
  const [offboarding,  setOffboarding]  = useState<Record<string, boolean>>({});
  const [toggling,     setToggling]     = useState<Record<string, boolean>>({});

  // Rejection modal
  const [rejectTarget, setRejectTarget] = useState<Restaurant | null>(null);
  // Row-click action menu + Manage panel (mirrors the mobile popup)
  const [menuTarget,   setMenuTarget]   = useState<Restaurant | null>(null);
  const [manageTarget, setManageTarget] = useState<Restaurant | null>(null);

  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // ── Fetch ─────────────────────────────────────────────────────────────────

  const loadRestaurants = useCallback(async (pg: number, q: string) => {
    if (!token) return;
    setLoading(true);
    try {
      const res = await api.adminRestaurants(token, {
        page: pg, limit: PAGE_SIZE,
        search: q.trim() || undefined,
      });
      setRestaurants(res.items);
      setTotal(res.total);
      setTotalPages(res.totalPages);
    } catch (err) {
      show(err instanceof Error ? err.message : 'Failed to load restaurants', 'error');
    } finally {
      setLoading(false);
    }
  }, [token, show]);

  useEffect(() => {
    loadRestaurants(page, search);
  }, [page, loadRestaurants]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Debounced search ──────────────────────────────────────────────────────

  function handleSearchChange(val: string) {
    setSearch(val);
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      setPage(1);
      loadRestaurants(1, val);
    }, 300);
  }

  // ── Approve ───────────────────────────────────────────────────────────────

  async function handleApprove(r: Restaurant) {
    if (!token) return;
    setApproving(prev => ({ ...prev, [r.id]: true }));
    try {
      await api.updateRestaurantApproval(token, r.id, 'approved');
      setRestaurants(prev => prev.map(x => x.id === r.id ? { ...x, approval_status: 'approved', rejection_reason: null } : x));
      show('Restaurant approved', 'success');
    } catch (err) {
      show(err instanceof Error ? err.message : 'Failed to approve', 'error');
    } finally {
      setApproving(prev => ({ ...prev, [r.id]: false }));
    }
  }

  // ── Set Pending ───────────────────────────────────────────────────────────

  async function handleSetPending(r: Restaurant) {
    if (!token) return;
    setApproving(prev => ({ ...prev, [r.id]: true }));
    try {
      await api.updateRestaurantApproval(token, r.id, 'pending');
      setRestaurants(prev => prev.map(x => x.id === r.id ? { ...x, approval_status: 'pending', rejection_reason: null } : x));
      show('Set to pending', 'success');
    } catch (err) {
      show(err instanceof Error ? err.message : 'Failed to update', 'error');
    } finally {
      setApproving(prev => ({ ...prev, [r.id]: false }));
    }
  }

  // Apply an order-type change coming back from the Manage panel to the list row.
  function applyOrderTypes(id: string, ot: { supports_delivery: boolean; supports_pickup: boolean; supports_dine_in: boolean; supports_quick_dine_in: boolean }) {
    setRestaurants(prev => prev.map(x => x.id === id ? { ...x, ...ot } : x));
    setManageTarget(prev => prev && prev.id === id ? { ...prev, ...ot } : prev);
  }

  // ── Reject (after reason) ─────────────────────────────────────────────────

  async function handleRejectConfirm(reason: string) {
    if (!token || !rejectTarget) return;
    const id = rejectTarget.id;
    setApproving(prev => ({ ...prev, [id]: true }));
    try {
      await api.updateRestaurantApproval(token, id, 'rejected', reason);
      setRestaurants(prev => prev.map(x => x.id === id ? { ...x, approval_status: 'rejected', rejection_reason: reason } : x));
      show('Restaurant rejected', 'success');
      setRejectTarget(null);
    } catch (err) {
      show(err instanceof Error ? err.message : 'Failed to reject', 'error');
    } finally {
      setApproving(prev => ({ ...prev, [id]: false }));
    }
  }

  // ── Offboard ──────────────────────────────────────────────────────────────

  async function handleOffboard(r: Restaurant) {
    if (!token) return;
    const confirmed = window.confirm(
      `Are you sure you want to offboard "${r.name}"? This action cannot be undone.`
    );
    if (!confirmed) return;
    setOffboarding(prev => ({ ...prev, [r.id]: true }));
    try {
      await api.offboardRestaurant(token, r.id);
      setRestaurants(prev => prev.map(x => x.id === r.id ? { ...x, approval_status: 'rejected', is_active: false } : x));
      show('Restaurant offboarded', 'success');
    } catch (err) {
      show(err instanceof Error ? err.message : 'Failed to offboard', 'error');
    } finally {
      setOffboarding(prev => ({ ...prev, [r.id]: false }));
    }
  }

  // ── Active toggle ─────────────────────────────────────────────────────────

  async function handleActiveToggle(r: Restaurant) {
    if (!token) return;
    const newActive = !r.is_active;
    setToggling(prev => ({ ...prev, [r.id]: true }));
    // Optimistic
    setRestaurants(prev => prev.map(x => x.id === r.id ? { ...x, is_active: newActive } : x));
    try {
      await api.updateRestaurantApproval(token, r.id, r.approval_status as 'approved' | 'rejected' | 'pending');
      show(newActive ? 'Restaurant activated' : 'Restaurant deactivated', 'success');
    } catch (err) {
      // Revert
      setRestaurants(prev => prev.map(x => x.id === r.id ? { ...x, is_active: !newActive } : x));
      show(err instanceof Error ? err.message : 'Failed to toggle active', 'error');
    } finally {
      setToggling(prev => ({ ...prev, [r.id]: false }));
    }
  }

  // ── Filtered list for tabs ────────────────────────────────────────────────

  const displayList = approvalTab === 'all'
    ? restaurants
    : restaurants.filter(r => r.approval_status === approvalTab);

  // ── Render ────────────────────────────────────────────────────────────────

  return (
    <div className="p-6 space-y-5 max-w-7xl mx-auto animate-page-in">

      {/* ── Header ─────────────────────────────────────────────────────────── */}
      <div className="flex items-center gap-3">
        <h1 className="text-2xl font-black text-text tracking-tight">Restaurants</h1>
        <span className="bg-card border border-border text-sub text-xs font-bold px-2.5 py-1 rounded-full tabular-nums">
          {total.toLocaleString()}
        </span>
      </div>

      {/* ── Search + approval tabs ─────────────────────────────────────────── */}
      <div className="space-y-3">
        <div className="relative">
          <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted pointer-events-none" />
          <input
            type="text"
            placeholder="Search restaurants…"
            value={search}
            onChange={e => handleSearchChange(e.target.value)}
            className="input pl-10"
          />
        </div>

        {/* Approval filter tabs */}
        <div className="flex bg-surface border border-border rounded-xl overflow-hidden">
          {APPROVAL_TABS.map(tab => (
            <button
              key={tab}
              onClick={() => setApprovalTab(tab)}
              className={`flex-1 py-2.5 text-xs font-bold capitalize transition-colors ${
                approvalTab === tab
                  ? 'bg-info/15 text-info'
                  : 'text-muted hover:text-sub hover:bg-card/50'
              }`}
            >
              {tab}
              {tab !== 'all' && (
                <span className="ml-1.5 text-[10px] bg-card/60 px-1.5 py-0.5 rounded-full tabular-nums">
                  {restaurants.filter(r => r.approval_status === tab).length}
                </span>
              )}
            </button>
          ))}
        </div>
      </div>

      {/* ── Table ──────────────────────────────────────────────────────────── */}
      <div className="card overflow-hidden">
        {loading ? (
          <div className="p-5">
            <TableSkeleton rows={8} cols={5} />
          </div>
        ) : displayList.length === 0 ? (
          <div className="px-5 py-14 flex flex-col items-center gap-3 text-center">
            <span className="icon-chip w-14 h-14 rounded-2xl bg-card text-muted">
              <Store size={26} />
            </span>
            <div>
              <p className="text-sm font-bold text-text">No restaurants found</p>
              <p className="text-xs text-sub mt-1">Try adjusting your search or approval filter.</p>
            </div>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border">
                  <th className="th px-5">Name</th>
                  <th className="th px-5">Address</th>
                  <th className="th px-5">Status</th>
                  <th className="th px-5">Active</th>
                  <th className="th px-5">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {displayList.map(r => (
                  <tr
                    key={r.id}
                    onClick={() => setMenuTarget(r)}
                    className="hover:bg-card/60 transition-colors cursor-pointer"
                  >
                    {/* Name */}
                    <td className="px-5 py-3.5">
                      <div>
                        <p className="font-semibold text-text">{r.name}</p>
                        {r.rejection_reason && (
                          <p className="text-xs text-primary mt-0.5 truncate max-w-[180px]" title={r.rejection_reason}>
                            Reason: {r.rejection_reason}
                          </p>
                        )}
                      </div>
                    </td>

                    {/* Address */}
                    <td className="px-5 py-3.5 text-sub text-xs max-w-[160px] truncate">{r.address}</td>

                    {/* Approval status badge */}
                    <td className="px-5 py-3.5">
                      <span className={APPROVAL_BADGE[r.approval_status] ?? 'badge-neutral'}>
                        {r.approval_status}
                      </span>
                    </td>

                    {/* Active toggle (own control — don't open the row menu) */}
                    <td className="px-5 py-3.5" onClick={e => e.stopPropagation()}>
                      <button
                        onClick={() => handleActiveToggle(r)}
                        disabled={toggling[r.id]}
                        aria-label={r.is_active ? 'Deactivate' : 'Activate'}
                        className={`relative inline-flex h-6 w-11 flex-shrink-0 items-center rounded-full transition-colors disabled:opacity-50 ${
                          r.is_active ? 'bg-success' : 'bg-muted'
                        }`}
                      >
                        <span className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                          r.is_active ? 'translate-x-6' : 'translate-x-1'
                        }`} />
                      </button>
                    </td>

                    {/* Manage — opens the action menu (same as clicking the row) */}
                    <td className="px-5 py-3.5" onClick={e => e.stopPropagation()}>
                      <button
                        onClick={() => setMenuTarget(r)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold bg-info/15 text-info hover:bg-info/25 transition-all"
                      >
                        <Settings size={14} /> Manage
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

      {/* ── Row-click action menu (mirrors the mobile popup) ───────────────── */}
      {menuTarget && (
        <ActionMenu
          restaurant={menuTarget}
          busy={!!approving[menuTarget.id] || !!offboarding[menuTarget.id]}
          onManage={() => { const r = menuTarget; setMenuTarget(null); setManageTarget(r); }}
          onApprove={() => { const r = menuTarget; setMenuTarget(null); void handleApprove(r); }}
          onSetPending={() => { const r = menuTarget; setMenuTarget(null); void handleSetPending(r); }}
          onReject={() => { const r = menuTarget; setMenuTarget(null); setRejectTarget(r); }}
          onOffboard={() => { const r = menuTarget; setMenuTarget(null); void handleOffboard(r); }}
          onClose={() => setMenuTarget(null)}
        />
      )}

      {/* ── Manage panel ───────────────────────────────────────────────────── */}
      {manageTarget && (
        <ManagePanel
          restaurant={manageTarget}
          onOrderTypesChange={ot => applyOrderTypes(manageTarget.id, ot)}
          onClose={() => setManageTarget(null)}
        />
      )}

      {/* ── Rejection modal ────────────────────────────────────────────────── */}
      {rejectTarget && (
        <RejectionModal
          restaurant={rejectTarget}
          onConfirm={handleRejectConfirm}
          onClose={() => setRejectTarget(null)}
        />
      )}
    </div>
  );
}
