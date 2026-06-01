import { useState, useEffect, useCallback, useRef } from 'react';
import { api } from '../../api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../components/Toast';
import { TableSkeleton } from '../../components/Skeleton';
import Avatar from '../../components/Avatar';
import OrderDetailModal from '../../components/OrderDetailModal';
import { shortId, timeAgo, fmt } from '../../utils/format';

// ─── Types ────────────────────────────────────────────────────────────────────

type User = {
  id: string;
  phone: string | null;
  email: string | null;
  name: string | null;
  role: string;
  is_banned: boolean;
};

type UserOrder = {
  id: string;
  status: string;
  total_paise: number;
  restaurant_name: string;
  created_at: string;
};

// ─── Constants ────────────────────────────────────────────────────────────────

const PAGE_SIZE = 10;

const ROLES = ['customer', 'driver', 'restaurant', 'admin', 'super_admin', 'delivery_admin'] as const;

const ROLE_BADGE: Record<string, string> = {
  customer:       'bg-primary/15 text-primary',
  driver:         'bg-success/15 text-success',
  restaurant:     'bg-warning/15 text-warning',
  admin:          'bg-info/15 text-info',
  super_admin:    'bg-purple/15 text-purple',
  delivery_admin: 'bg-orange/15 text-orange',
};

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

// ─── Helpers ──────────────────────────────────────────────────────────────────

function RoleBadge({ role }: { role: string }) {
  return (
    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold capitalize ${ROLE_BADGE[role] ?? 'bg-card text-sub'}`}>
      {role.replace(/_/g, ' ')}
    </span>
  );
}

// ─── User Orders Modal ────────────────────────────────────────────────────────

function UserOrdersModal({
  user,
  orders,
  loading,
  onClose,
  onSelectOrder,
}: {
  user: User;
  orders: UserOrder[];
  loading: boolean;
  onClose: () => void;
  onSelectOrder: (id: string) => void;
}) {
  useEffect(() => {
    const handler = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={onClose} />
      <div className="relative bg-surface border border-border rounded-2xl w-full max-w-2xl max-h-[85vh] overflow-hidden flex flex-col shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between p-5 border-b border-border">
          <div className="flex items-center gap-3">
            <Avatar name={user.name ?? user.phone ?? '?'} size={36} />
            <div>
              <p className="font-bold text-text text-sm">{user.name ?? 'Unknown'}</p>
              <p className="text-xs text-muted">{user.phone ?? user.email ?? user.id}</p>
            </div>
          </div>
          <button onClick={onClose} className="text-muted hover:text-text text-2xl leading-none">×</button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto">
          {loading ? (
            <div className="p-5">
              <TableSkeleton rows={4} cols={4} />
            </div>
          ) : orders.length === 0 ? (
            <div className="p-8 text-center text-muted text-sm">No orders found for this user.</div>
          ) : (
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-surface border-b border-border">
                <tr>
                  <th className="text-left px-5 py-3 text-xs font-semibold text-muted uppercase tracking-wider">ID</th>
                  <th className="text-left px-5 py-3 text-xs font-semibold text-muted uppercase tracking-wider">Status</th>
                  <th className="text-left px-5 py-3 text-xs font-semibold text-muted uppercase tracking-wider">Restaurant</th>
                  <th className="text-right px-5 py-3 text-xs font-semibold text-muted uppercase tracking-wider">Amount</th>
                  <th className="text-right px-5 py-3 text-xs font-semibold text-muted uppercase tracking-wider">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {orders.map(o => (
                  <tr
                    key={o.id}
                    onClick={() => onSelectOrder(o.id)}
                    className="hover:bg-card/50 cursor-pointer transition-colors"
                  >
                    <td className="px-5 py-3.5">
                      <span className="font-mono text-xs text-info font-bold">#{shortId(o.id)}</span>
                    </td>
                    <td className="px-5 py-3.5">
                      <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-bold uppercase ${STATUS_COLOR[o.status] ?? 'bg-card text-sub'}`}>
                        {o.status.replace(/_/g, ' ')}
                      </span>
                    </td>
                    <td className="px-5 py-3.5 text-sub max-w-[160px] truncate">{o.restaurant_name}</td>
                    <td className="px-5 py-3.5 text-right font-bold text-text">{fmt(o.total_paise)}</td>
                    <td className="px-5 py-3.5 text-right text-xs text-muted">{timeAgo(o.created_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}

// ─── UsersScreen ──────────────────────────────────────────────────────────────

export default function UsersScreen() {
  const { token }  = useAuth();
  const { show }   = useToast();

  const [users,       setUsers]       = useState<User[]>([]);
  const [total,       setTotal]       = useState(0);
  const [page,        setPage]        = useState(1);
  const [totalPages,  setTotalPages]  = useState(1);
  const [loading,     setLoading]     = useState(true);
  const [search,      setSearch]      = useState('');
  const [roleFilter,  setRoleFilter]  = useState('all');

  // Modal state
  const [selectedUser,   setSelectedUser]   = useState<User | null>(null);
  const [userOrders,     setUserOrders]     = useState<UserOrder[]>([]);
  const [ordersLoading,  setOrdersLoading]  = useState(false);
  const [detailOrderId,  setDetailOrderId]  = useState<string | null>(null);

  // Per-row action state
  const [roleChanging, setRoleChanging] = useState<Record<string, boolean>>({});
  const [banToggling,  setBanToggling]  = useState<Record<string, boolean>>({});

  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // ── Fetch users ───────────────────────────────────────────────────────────

  const loadUsers = useCallback(async (pg: number, q: string, role: string) => {
    if (!token) return;
    setLoading(true);
    try {
      const opts: { page: number; limit: number; search?: string; role?: string } = {
        page: pg, limit: PAGE_SIZE,
      };
      if (q.trim())        opts.search = q.trim();
      // role filter handled client-side via query (API supports search only; filter client-side if needed)
      const res = await api.adminUsers(token, opts);
      // Apply role filter client-side if API doesn't support it
      const items = role === 'all' ? res.items : res.items.filter(u => u.role === role);
      setUsers(items);
      setTotal(res.total);
      setTotalPages(res.totalPages);
    } catch (err) {
      show(err instanceof Error ? err.message : 'Failed to load users', 'error');
    } finally {
      setLoading(false);
    }
  }, [token, show]);

  useEffect(() => {
    loadUsers(page, search, roleFilter);
  }, [page, loadUsers]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Debounced search ──────────────────────────────────────────────────────

  function handleSearchChange(val: string) {
    setSearch(val);
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      setPage(1);
      loadUsers(1, val, roleFilter);
    }, 300);
  }

  function handleRoleFilterChange(val: string) {
    setRoleFilter(val);
    setPage(1);
    loadUsers(1, search, val);
  }

  // ── Role change ───────────────────────────────────────────────────────────

  async function handleRoleChange(user: User, newRole: string) {
    if (!token || newRole === user.role) return;
    setRoleChanging(prev => ({ ...prev, [user.id]: true }));
    try {
      await api.changeUserRole(token, user.id, newRole);
      setUsers(prev => prev.map(u => u.id === user.id ? { ...u, role: newRole } : u));
      show(`Role updated to ${newRole}`, 'success');
    } catch (err) {
      show(err instanceof Error ? err.message : 'Failed to change role', 'error');
    } finally {
      setRoleChanging(prev => ({ ...prev, [user.id]: false }));
    }
  }

  // ── Ban / Unban ───────────────────────────────────────────────────────────

  async function handleBanToggle(user: User) {
    if (!token) return;
    const newBanned = !user.is_banned;
    setBanToggling(prev => ({ ...prev, [user.id]: true }));
    // Optimistic
    setUsers(prev => prev.map(u => u.id === user.id ? { ...u, is_banned: newBanned } : u));
    try {
      await api.banUser(token, user.id, newBanned);
      show(newBanned ? 'User banned' : 'User unbanned', 'success');
    } catch (err) {
      // Revert
      setUsers(prev => prev.map(u => u.id === user.id ? { ...u, is_banned: !newBanned } : u));
      show(err instanceof Error ? err.message : 'Failed to update ban status', 'error');
    } finally {
      setBanToggling(prev => ({ ...prev, [user.id]: false }));
    }
  }

  // ── View orders ───────────────────────────────────────────────────────────

  async function handleViewOrders(user: User) {
    if (!token) return;
    setSelectedUser(user);
    setUserOrders([]);
    setOrdersLoading(true);
    try {
      const res = await api.adminUserOrders(token, user.id);
      setUserOrders(res.items);
    } catch (err) {
      show(err instanceof Error ? err.message : 'Failed to load user orders', 'error');
    } finally {
      setOrdersLoading(false);
    }
  }

  // ── Render ────────────────────────────────────────────────────────────────

  return (
    <div className="p-6 space-y-5 max-w-7xl mx-auto">

      {/* ── Header ─────────────────────────────────────────────────────────── */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <h1 className="text-2xl font-black text-text tracking-tight">Users</h1>
          <span className="bg-card border border-border text-sub text-xs font-bold px-2.5 py-1 rounded-full">
            {total.toLocaleString()}
          </span>
        </div>
      </div>

      {/* ── Filters ────────────────────────────────────────────────────────── */}
      <div className="flex flex-wrap gap-3">
        <input
          type="text"
          placeholder="Search by name, phone, or email…"
          value={search}
          onChange={e => handleSearchChange(e.target.value)}
          className="flex-1 min-w-[200px] bg-surface border border-border rounded-xl px-4 py-2.5 text-sm text-text placeholder-muted focus:border-info focus:outline-none transition-colors"
        />
        <select
          value={roleFilter}
          onChange={e => handleRoleFilterChange(e.target.value)}
          className="bg-surface border border-border rounded-xl px-4 py-2.5 text-sm text-text focus:border-info focus:outline-none transition-colors"
        >
          <option value="all">All Roles</option>
          {ROLES.map(r => (
            <option key={r} value={r}>{r.replace(/_/g, ' ')}</option>
          ))}
        </select>
      </div>

      {/* ── Table ──────────────────────────────────────────────────────────── */}
      <div className="bg-surface border border-border rounded-2xl overflow-hidden">
        {loading ? (
          <div className="p-5">
            <TableSkeleton rows={8} cols={5} />
          </div>
        ) : users.length === 0 ? (
          <div className="px-5 py-10 text-center text-muted text-sm">No users found.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border">
                  <th className="text-left px-5 py-3 text-xs font-semibold text-muted uppercase tracking-wider">User</th>
                  <th className="text-left px-5 py-3 text-xs font-semibold text-muted uppercase tracking-wider">Role</th>
                  <th className="text-left px-5 py-3 text-xs font-semibold text-muted uppercase tracking-wider">Email</th>
                  <th className="text-left px-5 py-3 text-xs font-semibold text-muted uppercase tracking-wider">Status</th>
                  <th className="text-left px-5 py-3 text-xs font-semibold text-muted uppercase tracking-wider">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {users.map(user => (
                  <tr key={user.id} className="hover:bg-card/30 transition-colors">
                    {/* Avatar + Name/Phone */}
                    <td className="px-5 py-3.5">
                      <div className="flex items-center gap-3">
                        <Avatar name={user.name ?? user.phone ?? '?'} size={32} />
                        <div className="leading-tight">
                          <p className="text-text font-semibold text-sm">
                            {user.name ?? <span className="text-muted italic">No name</span>}
                          </p>
                          {user.phone && (
                            <p className="text-xs text-muted">{user.phone}</p>
                          )}
                        </div>
                      </div>
                    </td>

                    {/* Role badge */}
                    <td className="px-5 py-3.5">
                      <RoleBadge role={user.role} />
                    </td>

                    {/* Email */}
                    <td className="px-5 py-3.5 text-sub text-xs max-w-[160px] truncate">
                      {user.email ?? <span className="text-muted">—</span>}
                    </td>

                    {/* Status */}
                    <td className="px-5 py-3.5">
                      {user.is_banned ? (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-bold bg-primary/15 text-primary">
                          <span className="w-1.5 h-1.5 rounded-full bg-primary" />
                          Banned
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-bold bg-success/15 text-success">
                          <span className="w-1.5 h-1.5 rounded-full bg-success" />
                          Active
                        </span>
                      )}
                    </td>

                    {/* Actions */}
                    <td className="px-5 py-3.5">
                      <div className="flex items-center gap-2 flex-wrap">
                        {/* Role change */}
                        <select
                          value={user.role}
                          disabled={roleChanging[user.id]}
                          onChange={e => handleRoleChange(user, e.target.value)}
                          className="bg-card border border-border rounded-lg px-2 py-1.5 text-xs text-text focus:border-info focus:outline-none transition-colors disabled:opacity-50 cursor-pointer"
                        >
                          {ROLES.map(r => (
                            <option key={r} value={r}>{r.replace(/_/g, ' ')}</option>
                          ))}
                        </select>

                        {/* Ban/Unban */}
                        <button
                          onClick={() => handleBanToggle(user)}
                          disabled={banToggling[user.id]}
                          className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all disabled:opacity-50 ${
                            user.is_banned
                              ? 'bg-success/15 text-success hover:bg-success/25'
                              : 'bg-primary/15 text-primary hover:bg-primary/25'
                          }`}
                        >
                          {banToggling[user.id] ? '…' : user.is_banned ? 'Unban' : 'Ban'}
                        </button>

                        {/* View Orders */}
                        <button
                          onClick={() => handleViewOrders(user)}
                          className="px-3 py-1.5 rounded-lg text-xs font-bold bg-info/15 text-info hover:bg-info/25 transition-all"
                        >
                          Orders
                        </button>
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
        <div className="flex items-center justify-between pt-1">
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

      {/* ── User orders modal ───────────────────────────────────────────────── */}
      {selectedUser && (
        <UserOrdersModal
          user={selectedUser}
          orders={userOrders}
          loading={ordersLoading}
          onClose={() => setSelectedUser(null)}
          onSelectOrder={id => {
            setSelectedUser(null);
            setDetailOrderId(id);
          }}
        />
      )}

      {/* ── Order detail modal ─────────────────────────────────────────────── */}
      {detailOrderId && (
        <OrderDetailModal
          orderId={detailOrderId}
          onClose={() => setDetailOrderId(null)}
        />
      )}
    </div>
  );
}
