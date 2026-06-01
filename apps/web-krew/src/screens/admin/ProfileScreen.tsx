import { useState, useEffect, useCallback } from 'react';
import { api } from '../../api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../components/Toast';
import { Skeleton, TableSkeleton } from '../../components/Skeleton';
import Avatar from '../../components/Avatar';
import { timeAgo } from '../../utils/format';

// ─── Types ────────────────────────────────────────────────────────────────────

type Profile = {
  id: string;
  phone: string | null;
  email: string | null;
  name: string | null;
  first_name: string | null;
  last_name: string | null;
  avatar_url: string | null;
};

type SupportTicket = {
  id: string;
  category: string;
  subject: string;
  status: string;
  created_at: string;
};

type AuditLog = {
  id: string;
  method: string;
  path: string;
  status_code: number;
  created_at: string;
};

// ─── Constants ────────────────────────────────────────────────────────────────

const AUDIT_PAGE_SIZE = 20;

const ROLE_BADGE: Record<string, string> = {
  customer:       'bg-primary/15 text-primary',
  driver:         'bg-success/15 text-success',
  restaurant:     'bg-warning/15 text-warning',
  admin:          'bg-info/15 text-info',
  super_admin:    'bg-purple/15 text-purple',
  delivery_admin: 'bg-orange/15 text-orange',
};

const TICKET_STATUS_COLOR: Record<string, string> = {
  open:        'bg-info/15 text-info',
  in_progress: 'bg-warning/15 text-warning',
  resolved:    'bg-success/15 text-success',
  closed:      'bg-card text-muted',
};

const HTTP_STATUS_COLOR = (code: number): string => {
  if (code >= 500) return 'text-primary';
  if (code >= 400) return 'text-warning';
  if (code >= 300) return 'text-info';
  if (code >= 200) return 'text-success';
  return 'text-sub';
};

const METHOD_COLOR: Record<string, string> = {
  GET:    'text-info',
  POST:   'text-success',
  PATCH:  'text-warning',
  PUT:    'text-warning',
  DELETE: 'text-primary',
};

// ─── Helpers ──────────────────────────────────────────────────────────────────

function displayName(profile: Profile): string {
  if (profile.name) return profile.name;
  const parts = [profile.first_name, profile.last_name].filter(Boolean);
  if (parts.length) return parts.join(' ');
  return profile.phone ?? profile.email ?? 'Admin';
}

function roleLabel(role: string): string {
  return role.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
}

// ─── Loading Skeleton ─────────────────────────────────────────────────────────

function ProfileSkeleton() {
  return (
    <div className="max-w-4xl mx-auto px-6 py-8 space-y-6">
      <div className="flex flex-col items-center gap-4">
        <div className="w-20 h-20 rounded-full animate-pulse bg-card" />
        <Skeleton className="h-7 w-40" />
        <Skeleton className="h-5 w-24 rounded-full" />
      </div>
      <Skeleton className="h-48 rounded-2xl" />
      <Skeleton className="h-64 rounded-2xl" />
    </div>
  );
}

// ─── ProfileScreen ────────────────────────────────────────────────────────────

export default function ProfileScreen() {
  const { token, role, logout } = useAuth();
  const { show }                = useToast();

  const [profile,         setProfile]         = useState<Profile | null>(null);
  const [tickets,         setTickets]         = useState<SupportTicket[]>([]);
  const [auditLogs,       setAuditLogs]       = useState<AuditLog[]>([]);
  const [loading,         setLoading]         = useState(true);
  const [ticketsLoading,  setTicketsLoading]  = useState(true);
  const [logsLoading,     setLogsLoading]     = useState(true);
  const [auditPage,       setAuditPage]       = useState(1);

  // ── Fetch data ────────────────────────────────────────────────────────────

  const loadProfile = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    try {
      const p = await api.getProfile(token);
      setProfile(p);
    } catch (err) {
      show(err instanceof Error ? err.message : 'Failed to load profile', 'error');
    } finally {
      setLoading(false);
    }
  }, [token, show]);

  const loadTickets = useCallback(async () => {
    if (!token) return;
    setTicketsLoading(true);
    try {
      const data = await api.supportTickets(token);
      setTickets(data);
    } catch {
      // non-critical
    } finally {
      setTicketsLoading(false);
    }
  }, [token]);

  const loadAuditLogs = useCallback(async () => {
    if (!token) return;
    setLogsLoading(true);
    try {
      const data = await api.auditLogs(token);
      setAuditLogs(data);
    } catch {
      // non-critical
    } finally {
      setLogsLoading(false);
    }
  }, [token]);

  useEffect(() => {
    loadProfile();
    loadTickets();
    loadAuditLogs();
  }, [loadProfile, loadTickets, loadAuditLogs]);

  // ── Audit log pagination ──────────────────────────────────────────────────

  const auditTotalPages = Math.max(1, Math.ceil(auditLogs.length / AUDIT_PAGE_SIZE));
  const pagedAuditLogs  = auditLogs.slice(
    (auditPage - 1) * AUDIT_PAGE_SIZE,
    auditPage * AUDIT_PAGE_SIZE,
  );

  // ── Loading ───────────────────────────────────────────────────────────────

  if (loading) return <ProfileSkeleton />;

  // ── Render ────────────────────────────────────────────────────────────────

  return (
    <div className="max-w-4xl mx-auto px-6 py-8 space-y-6">

      {/* ── Profile header ─────────────────────────────────────────────────── */}
      <div className="flex flex-col items-center gap-4 pb-2">
        <Avatar
          name={profile ? displayName(profile) : 'Admin'}
          url={profile?.avatar_url}
          size={80}
          className="ring-4 ring-border"
        />
        <div className="text-center">
          <h1 className="text-xl font-black text-text tracking-tight">
            {profile ? displayName(profile) : 'Admin'}
          </h1>
          {profile?.phone && (
            <p className="text-sm text-muted mt-1">{profile.phone}</p>
          )}
        </div>
        <span className={`inline-flex items-center px-3 py-1 rounded-full text-xs font-bold capitalize ${ROLE_BADGE[role] ?? 'bg-card text-sub'}`}>
          {roleLabel(role)}
        </span>
      </div>

      {/* ── Account details ────────────────────────────────────────────────── */}
      <div className="bg-surface border border-border rounded-2xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-border">
          <p className="text-xs font-bold text-muted uppercase tracking-wider">Account Details</p>
        </div>
        <div className="divide-y divide-border">
          {[
            { label: 'Name',  value: profile ? displayName(profile) : '—' },
            { label: 'Phone', value: profile?.phone   ?? '—' },
            { label: 'Email', value: profile?.email   ?? '—' },
            { label: 'Role',  value: roleLabel(role)          },
          ].map(({ label, value }) => (
            <div key={label} className="flex items-center justify-between px-5 py-3.5 gap-4">
              <span className="text-sm text-sub font-medium flex-shrink-0">{label}</span>
              <span className="text-sm text-text font-semibold text-right break-words min-w-0">{value}</span>
            </div>
          ))}
        </div>
      </div>

      {/* ── Logout ─────────────────────────────────────────────────────────── */}
      <button
        onClick={logout}
        className="w-full py-3.5 rounded-2xl text-sm font-bold text-white bg-primary hover:bg-primary/90 active:scale-[0.98] transition-all"
      >
        Log Out
      </button>

      {/* ── Support Tickets ────────────────────────────────────────────────── */}
      <div className="bg-surface border border-border rounded-2xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-border flex items-center justify-between">
          <p className="text-xs font-bold text-muted uppercase tracking-wider">Support Tickets</p>
          <span className="text-xs text-muted">{tickets.length} total</span>
        </div>

        {ticketsLoading ? (
          <div className="p-5">
            <TableSkeleton rows={3} cols={4} />
          </div>
        ) : tickets.length === 0 ? (
          <div className="px-5 py-8 text-center text-muted text-sm">No support tickets.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border">
                  <th className="text-left px-5 py-3 text-xs font-semibold text-muted uppercase tracking-wider">Category</th>
                  <th className="text-left px-5 py-3 text-xs font-semibold text-muted uppercase tracking-wider">Subject</th>
                  <th className="text-left px-5 py-3 text-xs font-semibold text-muted uppercase tracking-wider">Status</th>
                  <th className="text-right px-5 py-3 text-xs font-semibold text-muted uppercase tracking-wider">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {tickets.map(ticket => (
                  <tr key={ticket.id} className="hover:bg-card/30 transition-colors">
                    <td className="px-5 py-3.5 text-sub capitalize text-xs">{ticket.category}</td>
                    <td className="px-5 py-3.5 text-text font-medium max-w-[220px] truncate">{ticket.subject}</td>
                    <td className="px-5 py-3.5">
                      <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold capitalize ${TICKET_STATUS_COLOR[ticket.status] ?? 'bg-card text-muted'}`}>
                        {ticket.status.replace(/_/g, ' ')}
                      </span>
                    </td>
                    <td className="px-5 py-3.5 text-right text-xs text-muted">{timeAgo(ticket.created_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* ── Audit Logs ─────────────────────────────────────────────────────── */}
      <div className="bg-surface border border-border rounded-2xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-border flex items-center justify-between">
          <p className="text-xs font-bold text-muted uppercase tracking-wider">Audit Logs</p>
          <span className="text-xs text-muted">{auditLogs.length} entries</span>
        </div>

        {logsLoading ? (
          <div className="p-5">
            <TableSkeleton rows={5} cols={4} />
          </div>
        ) : auditLogs.length === 0 ? (
          <div className="px-5 py-8 text-center text-muted text-sm">No audit logs.</div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border">
                    <th className="text-left px-5 py-3 text-xs font-semibold text-muted uppercase tracking-wider">Method</th>
                    <th className="text-left px-5 py-3 text-xs font-semibold text-muted uppercase tracking-wider">Path</th>
                    <th className="text-left px-5 py-3 text-xs font-semibold text-muted uppercase tracking-wider">Status</th>
                    <th className="text-right px-5 py-3 text-xs font-semibold text-muted uppercase tracking-wider">Date</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {pagedAuditLogs.map(log => (
                    <tr key={log.id} className="hover:bg-card/30 transition-colors">
                      <td className="px-5 py-3">
                        <span className={`font-mono text-xs font-bold ${METHOD_COLOR[log.method] ?? 'text-sub'}`}>
                          {log.method}
                        </span>
                      </td>
                      <td className="px-5 py-3 font-mono text-xs text-sub max-w-[280px] truncate" title={log.path}>
                        {log.path}
                      </td>
                      <td className="px-5 py-3">
                        <span className={`font-mono text-xs font-bold ${HTTP_STATUS_COLOR(log.status_code)}`}>
                          {log.status_code}
                        </span>
                      </td>
                      <td className="px-5 py-3 text-right text-xs text-muted">{timeAgo(log.created_at)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Audit pagination */}
            {auditTotalPages > 1 && (
              <div className="flex items-center justify-between px-5 py-3.5 border-t border-border">
                <button
                  disabled={auditPage <= 1}
                  onClick={() => setAuditPage(p => p - 1)}
                  className="px-4 py-2 rounded-xl text-sm font-semibold bg-card border border-border text-sub hover:text-text hover:bg-card/80 disabled:opacity-40 disabled:cursor-not-allowed transition-all"
                >
                  Previous
                </button>
                <span className="text-xs text-muted">
                  Page <span className="text-text font-bold">{auditPage}</span> of <span className="text-text font-bold">{auditTotalPages}</span>
                </span>
                <button
                  disabled={auditPage >= auditTotalPages}
                  onClick={() => setAuditPage(p => p + 1)}
                  className="px-4 py-2 rounded-xl text-sm font-semibold bg-card border border-border text-sub hover:text-text hover:bg-card/80 disabled:opacity-40 disabled:cursor-not-allowed transition-all"
                >
                  Next
                </button>
              </div>
            )}
          </>
        )}
      </div>

      {/* Bottom padding */}
      <div className="h-4" />
    </div>
  );
}
