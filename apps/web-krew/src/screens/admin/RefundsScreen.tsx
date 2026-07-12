import { useCallback, useEffect, useState } from 'react';
import { api } from '../../api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../components/Toast';
import { TableSkeleton } from '../../components/Skeleton';
import { RefreshCw } from '../../components/icons';
import type { Refund } from '../../types';

// Refunds resolve instantly via an in-app wallet credit (see
// backend/src/services/payment.service.ts) — no gateway account or KYC
// needed, and there's nothing to "process" here. This screen is read-only
// visibility into the ledger: every cancellation-with-a-completed-payment
// shows up the moment it's credited to the customer's OG wallet.

const rupees = (paise: number) => `₹${(paise / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const STATUS_BADGE: Record<Refund['status'], string> = {
  completed: 'badge-success',
  processing: 'badge-info',
  requested: 'badge-warning',
  failed: 'badge-danger',
};

const PROVIDER_LABEL: Record<string, string> = {
  razorpay: 'Razorpay', paytm: 'Paytm', phonepe: 'PhonePe',
};

export default function RefundsScreen() {
  const { token } = useAuth();
  const { show } = useToast();
  const [refunds, setRefunds] = useState<Refund[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async (quiet = false) => {
    if (!token) return;
    if (!quiet) setLoading(true);
    try {
      const rows = await api.refunds(token);
      setRefunds(rows);
    } catch (e) {
      show(e instanceof Error ? e.message : 'Failed to load refunds', 'error');
    } finally {
      setLoading(false);
    }
  }, [token, show]);

  useEffect(() => { void load(); }, [load]);

  const totalRefundedPaise = refunds.filter(r => r.status === 'completed').reduce((s, r) => s + r.amount_paise, 0);

  return (
    <div className="px-4 py-6 space-y-5">
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div>
          <h1 className="text-2xl font-black text-text tracking-tight">Refunds</h1>
          <p className="text-sm text-sub mt-0.5">
            Instant OG-wallet credits on cancellation — {rupees(totalRefundedPaise)} refunded to date.
          </p>
        </div>
        <button onClick={() => load(true)} className="btn-secondary btn-sm inline-flex items-center gap-1.5">
          <RefreshCw size={15} /> Refresh
        </button>
      </div>

      {loading ? (
        <TableSkeleton />
      ) : refunds.length === 0 ? (
        <div className="text-sm text-muted py-10 text-center border border-border rounded-xl">No refunds yet.</div>
      ) : (
        <div className="overflow-x-auto border border-border rounded-xl">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-surface border-b border-border">
                <th className="px-3 py-2 font-bold text-sub text-left whitespace-nowrap">Date</th>
                <th className="px-3 py-2 font-bold text-sub text-left whitespace-nowrap">Customer</th>
                <th className="px-3 py-2 font-bold text-sub text-left whitespace-nowrap">Restaurant</th>
                <th className="px-3 py-2 font-bold text-sub text-left whitespace-nowrap">Order type</th>
                <th className="px-3 py-2 font-bold text-sub text-left whitespace-nowrap">Method</th>
                <th className="px-3 py-2 font-bold text-sub text-right whitespace-nowrap">Amount</th>
                <th className="px-3 py-2 font-bold text-sub text-left whitespace-nowrap">Status</th>
                <th className="px-3 py-2 font-bold text-sub text-left whitespace-nowrap">Reason</th>
              </tr>
            </thead>
            <tbody>
              {refunds.map(r => (
                <tr key={r.id} className="border-b border-border/60">
                  <td className="px-3 py-2 whitespace-nowrap text-text">
                    {new Date(r.created_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'short', timeStyle: 'short' })}
                  </td>
                  <td className="px-3 py-2 whitespace-nowrap text-text">
                    {r.customer_name || r.customer_phone || '—'}
                  </td>
                  <td className="px-3 py-2 whitespace-nowrap text-text">{r.restaurant_name ?? '—'}</td>
                  <td className="px-3 py-2 whitespace-nowrap text-sub capitalize">{r.order_type?.replace(/_/g, ' ') ?? '—'}</td>
                  <td className="px-3 py-2 whitespace-nowrap text-sub">{PROVIDER_LABEL[r.provider] ?? r.provider}</td>
                  <td className="px-3 py-2 whitespace-nowrap text-right tabular-nums font-semibold text-text">{rupees(r.amount_paise)}</td>
                  <td className="px-3 py-2 whitespace-nowrap">
                    <span className={STATUS_BADGE[r.status]}>{r.status}</span>
                  </td>
                  <td className="px-3 py-2 max-w-[240px] truncate text-sub" title={r.reason ?? ''}>{r.reason ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
