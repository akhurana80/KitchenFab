import { useState, useEffect, useCallback, useRef } from 'react';
import { api } from '../../api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../components/Toast';
import { TableSkeleton } from '../../components/Skeleton';

// ─── Types ────────────────────────────────────────────────────────────────────

type Restaurant = {
  id: string;
  name: string;
  address: string;
  approval_status: string;
  rejection_reason: string | null;
  is_active: boolean;
};

// ─── Constants ────────────────────────────────────────────────────────────────

const PAGE_SIZE = 10;

const APPROVAL_TABS = ['all', 'pending', 'approved', 'rejected'] as const;

const APPROVAL_BADGE: Record<string, string> = {
  approved: 'bg-success/15 text-success',
  pending:  'bg-yellow-500/20 text-yellow-400',
  rejected: 'bg-primary/15 text-primary',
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
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={onClose} />
      <div className="relative bg-surface border border-border rounded-2xl w-full max-w-md shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between p-5 border-b border-border">
          <h2 className="text-base font-bold text-text">Reject Restaurant</h2>
          <button onClick={onClose} className="text-muted hover:text-text text-2xl leading-none">×</button>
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
              className="w-full bg-card border border-border rounded-xl px-4 py-2.5 text-sm text-text placeholder-muted focus:border-primary focus:outline-none transition-colors resize-none"
            />
          </div>
        </div>

        {/* Footer */}
        <div className="flex gap-3 px-5 pb-5">
          <button
            onClick={onClose}
            className="flex-1 py-2.5 rounded-xl text-sm font-semibold bg-card border border-border text-sub hover:text-text transition-all"
          >
            Cancel
          </button>
          <button
            onClick={handleConfirm}
            disabled={!reason.trim() || submitting}
            className="flex-1 py-2.5 rounded-xl text-sm font-bold bg-primary hover:bg-primary/90 text-white transition-all disabled:opacity-40"
          >
            {submitting ? 'Rejecting…' : 'Confirm Reject'}
          </button>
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
    <div className="p-6 space-y-5 max-w-7xl mx-auto">

      {/* ── Header ─────────────────────────────────────────────────────────── */}
      <div className="flex items-center gap-3">
        <h1 className="text-2xl font-black text-text tracking-tight">Restaurants</h1>
        <span className="bg-card border border-border text-sub text-xs font-bold px-2.5 py-1 rounded-full">
          {total.toLocaleString()}
        </span>
      </div>

      {/* ── Search + approval tabs ─────────────────────────────────────────── */}
      <div className="space-y-3">
        <input
          type="text"
          placeholder="Search restaurants…"
          value={search}
          onChange={e => handleSearchChange(e.target.value)}
          className="w-full bg-surface border border-border rounded-xl px-4 py-2.5 text-sm text-text placeholder-muted focus:border-info focus:outline-none transition-colors"
        />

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
                <span className="ml-1.5 text-[10px] bg-card/60 px-1.5 py-0.5 rounded-full">
                  {restaurants.filter(r => r.approval_status === tab).length}
                </span>
              )}
            </button>
          ))}
        </div>
      </div>

      {/* ── Table ──────────────────────────────────────────────────────────── */}
      <div className="bg-surface border border-border rounded-2xl overflow-hidden">
        {loading ? (
          <div className="p-5">
            <TableSkeleton rows={8} cols={5} />
          </div>
        ) : displayList.length === 0 ? (
          <div className="px-5 py-10 text-center text-muted text-sm">No restaurants found.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border">
                  <th className="text-left px-5 py-3 text-xs font-semibold text-muted uppercase tracking-wider">Name</th>
                  <th className="text-left px-5 py-3 text-xs font-semibold text-muted uppercase tracking-wider">Address</th>
                  <th className="text-left px-5 py-3 text-xs font-semibold text-muted uppercase tracking-wider">Status</th>
                  <th className="text-left px-5 py-3 text-xs font-semibold text-muted uppercase tracking-wider">Active</th>
                  <th className="text-left px-5 py-3 text-xs font-semibold text-muted uppercase tracking-wider">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {displayList.map(r => (
                  <tr key={r.id} className="hover:bg-card/30 transition-colors">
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
                      <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold capitalize ${APPROVAL_BADGE[r.approval_status] ?? 'bg-card text-sub'}`}>
                        {r.approval_status}
                      </span>
                    </td>

                    {/* Active toggle */}
                    <td className="px-5 py-3.5">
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

                    {/* Actions */}
                    <td className="px-5 py-3.5">
                      <div className="flex items-center gap-2 flex-wrap">
                        {/* Approve button: show if pending or rejected */}
                        {(r.approval_status === 'pending' || r.approval_status === 'rejected') && (
                          <button
                            disabled={approving[r.id]}
                            onClick={() => handleApprove(r)}
                            className="px-3 py-1.5 rounded-lg text-xs font-bold bg-success/15 text-success hover:bg-success/25 transition-all disabled:opacity-50"
                          >
                            {approving[r.id] ? '…' : 'Approve'}
                          </button>
                        )}

                        {/* Reject button: show if pending or approved */}
                        {(r.approval_status === 'pending' || r.approval_status === 'approved') && (
                          <button
                            disabled={approving[r.id]}
                            onClick={() => setRejectTarget(r)}
                            className="px-3 py-1.5 rounded-lg text-xs font-bold bg-primary/15 text-primary hover:bg-primary/25 transition-all disabled:opacity-50"
                          >
                            Reject
                          </button>
                        )}

                        {/* Offboard: show if approved */}
                        {r.approval_status === 'approved' && (
                          <button
                            disabled={offboarding[r.id]}
                            onClick={() => handleOffboard(r)}
                            className="px-3 py-1.5 rounded-lg text-xs font-bold bg-card border border-border text-muted hover:text-sub hover:bg-card/80 transition-all disabled:opacity-50"
                          >
                            {offboarding[r.id] ? '…' : 'Offboard'}
                          </button>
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
