import { useCallback, useEffect, useState } from 'react';
import { api } from '../../api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../components/Toast';
import { Banknote, RefreshCw, Check, X, AlertTriangle, ArrowLeft, ChevronDown, ChevronUp } from '../../components/icons';
import type { DuePayout, PayoutCycleDetail, PayoutRow, PayoutStatus } from '../../types';

// Admin Payouts console (under Financials). Payouts are run PER RESTAURANT with
// a manual review step: pick a restaurant's due cycle → see every completed
// order + the verified total → click "Pay this restaurant". OG bank → the
// restaurant's bank. In sandbox each processing payout resolves to paid/failed.

const rupees = (paise: number) =>
  `₹${(paise / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const fmtDateTime = (iso: string) =>
  new Date(iso).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });

const STATUS_STYLE: Record<PayoutStatus, string> = {
  pending:    'bg-sub/10 text-sub',
  processing: 'bg-amber-500/10 text-amber-600',
  paid:       'bg-emerald-500/10 text-emerald-600',
  failed:     'bg-red-500/10 text-red-600',
};

function StatusPill({ status }: { status: PayoutStatus }) {
  return (
    <span className={`inline-block px-2 py-0.5 rounded-full text-xs font-semibold capitalize ${STATUS_STYLE[status]}`}>
      {status}
    </span>
  );
}

export default function PayoutsScreen() {
  const { token } = useAuth();
  const { show } = useToast();

  const [tab, setTab] = useState<'due' | 'history'>('due');
  const [due, setDue] = useState<DuePayout[]>([]);
  const [history, setHistory] = useState<PayoutRow[]>([]);
  const [loading, setLoading] = useState(false);

  // Per-restaurant review modal
  const [review, setReview] = useState<PayoutCycleDetail | null>(null);
  const [reviewLoading, setReviewLoading] = useState(false);
  const [paying, setPaying] = useState(false);
  const [ordersOpen, setOrdersOpen] = useState(false);   // order list collapsed by default

  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    try {
      const [d, h] = await Promise.all([api.duePayouts(token), api.payoutHistory(token)]);
      setDue(d.due);
      setHistory(h.payouts);
    } catch (err) {
      show(err instanceof Error ? err.message : 'Failed to load payouts', 'error');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => { void load(); }, [load]);

  const runnable = due.filter(d => !d.blocked);
  const blocked = due.filter(d => d.blocked);

  const openReview = async (d: DuePayout) => {
    if (!token) return;
    setReviewLoading(true);
    setReview(null);
    setOrdersOpen(false);
    try {
      setReview(await api.payoutCycleDetail(token, d.restaurantId, d.cycle.cycleStart));
    } catch (err) {
      show(err instanceof Error ? err.message : 'Failed to load cycle', 'error');
    } finally {
      setReviewLoading(false);
    }
  };

  const payReviewed = async () => {
    if (!token || !review) return;
    setPaying(true);
    try {
      const r = await api.runPayouts(token, [{ restaurantId: review.restaurantId, cycleStart: review.cycle.cycleStart }]);
      if (r.failed) show(`Payout failed for ${review.restaurantName}`, 'error');
      else show(`Payout ${r.paid ? 'sent' : 'processing'} for ${review.restaurantName}`, 'success');
      setReview(null);
      await load();
      setTab('history');
    } catch (err) {
      show(err instanceof Error ? err.message : 'Payout failed', 'error');
    } finally {
      setPaying(false);
    }
  };

  const simulate = async (id: string, outcome: 'success' | 'failure') => {
    if (!token) return;
    try {
      await api.simulatePayout(token, id, outcome);
      show(`Payout marked ${outcome === 'success' ? 'paid' : 'failed'}`, outcome === 'success' ? 'success' : 'error');
      await load();
    } catch (err) {
      show(err instanceof Error ? err.message : 'Simulation failed', 'error');
    }
  };

  const retry = async (id: string) => {
    if (!token) return;
    try {
      await api.retryPayout(token, id);
      show('Payout retried', 'success');
      await load();
    } catch (err) {
      show(err instanceof Error ? err.message : 'Retry failed', 'error');
    }
  };

  // ── Review view (per restaurant) ──
  if (review || reviewLoading) {
    return (
      <div className="px-4 py-5 space-y-4">
        <button onClick={() => setReview(null)} className="inline-flex items-center gap-1.5 text-sm text-sub hover:text-text">
          <ArrowLeft size={15} /> Back to due list
        </button>
        {reviewLoading || !review ? (
          <p className="text-sm text-sub py-8 text-center">Loading cycle…</p>
        ) : (
          <>
            <div className="p-4 bg-surface border border-border rounded-xl">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-lg font-bold text-text">{review.restaurantName}</h2>
                  <p className="text-sm text-sub mt-0.5">Cycle {review.cycle.label} · {review.orders.length} completed order{review.orders.length === 1 ? '' : 's'}</p>
                  <p className="text-xs text-sub mt-1">To {review.bankName ?? 'bank'} {review.accountLast4 ? `••••${review.accountLast4}` : ''} · {review.ifscCode ?? '—'}</p>
                </div>
                <div className="text-right">
                  <p className="text-xs text-muted font-semibold uppercase tracking-wider">Net payout</p>
                  <p className="text-2xl font-black text-text tabular-nums">{rupees(review.cycle.netPayoutPaise)}</p>
                </div>
              </div>
            </div>

            {/* Order verification — collapsible (can be many rows) */}
            <div className="border border-border rounded-xl overflow-hidden">
              <button
                onClick={() => setOrdersOpen(o => !o)}
                className="w-full flex items-center justify-between p-3.5 bg-surface hover:bg-surface/70 transition-colors"
              >
                <span className="text-sm font-semibold text-text">
                  Completed orders <span className="text-sub font-normal">({review.orders.length})</span>
                </span>
                <span className="flex items-center gap-2">
                  <span className="text-sm font-semibold text-text tabular-nums">{rupees(review.ordersGrossPaise)}</span>
                  {ordersOpen ? <ChevronUp size={16} className="text-sub" /> : <ChevronDown size={16} className="text-sub" />}
                </span>
              </button>
              {ordersOpen && (
                <div className="overflow-x-auto border-t border-border">
                  <table className="w-full text-sm">
                    <thead className="bg-surface/60 text-sub">
                      <tr>
                        <th className="p-3 text-left font-semibold">Order</th>
                        <th className="p-3 text-left font-semibold">When (IST)</th>
                        <th className="p-3 text-left font-semibold">Type</th>
                        <th className="p-3 text-right font-semibold">Items</th>
                        <th className="p-3 text-right font-semibold">Packaging</th>
                        <th className="p-3 text-right font-semibold">Gross</th>
                      </tr>
                    </thead>
                    <tbody>
                      {review.orders.map(o => (
                        <tr key={o.id} className="border-t border-border">
                          <td className="p-3 font-mono text-xs text-sub">{o.id.slice(0, 8).toUpperCase()}</td>
                          <td className="p-3 text-sub">{fmtDateTime(o.createdAt)}</td>
                          <td className="p-3 text-sub capitalize">{o.orderType.replace(/_/g, ' ')}</td>
                          <td className="p-3 text-right text-text">{rupees(o.itemsPaise)}</td>
                          <td className="p-3 text-right text-text">{rupees(o.packagingPaise)}</td>
                          <td className="p-3 text-right font-semibold text-text">{rupees(o.grossPaise)}</td>
                        </tr>
                      ))}
                      <tr className="border-t-2 border-border bg-surface/50 font-semibold">
                        <td className="p-3 text-text" colSpan={5}>Total gross ({review.orders.length} orders)</td>
                        <td className="p-3 text-right text-text">{rupees(review.ordersGrossPaise)}</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Deductions → net */}
            <div className="p-4 bg-surface border border-border rounded-xl text-sm space-y-1.5">
              <div className="flex justify-between"><span className="text-sub">Gross</span><span className="text-text">{rupees(review.cycle.grossPaise)}</span></div>
              <div className="flex justify-between"><span className="text-sub">Commission</span><span className="text-red-600">− {rupees(review.cycle.commissionPaise)}</span></div>
              <div className="flex justify-between"><span className="text-sub">Convenience fee</span><span className="text-red-600">− {rupees(review.cycle.convenienceFeePaise)}</span></div>
              <div className="flex justify-between"><span className="text-sub">GST on charges (18%)</span><span className="text-red-600">− {rupees(review.cycle.gstOnChargesPaise)}</span></div>
              <div className="flex justify-between pt-1.5 border-t border-border font-bold"><span className="text-text">Net payout</span><span className="text-text">{rupees(review.cycle.netPayoutPaise)}</span></div>
            </div>

            {review.existingStatus && review.existingStatus !== 'failed' ? (
              <p className="text-sm text-sub">This cycle is already <StatusPill status={review.existingStatus} /> — see History.</p>
            ) : !review.hasBankDetails ? (
              <p className="text-sm text-amber-600 flex items-center gap-1.5"><AlertTriangle size={15} /> No bank details on file — add them before paying.</p>
            ) : (
              <button
                onClick={() => void payReviewed()}
                disabled={paying}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-purple text-white text-sm font-semibold disabled:opacity-40"
              >
                <Banknote size={16} /> {paying ? 'Paying…' : `Pay ${review.restaurantName} · ${rupees(review.cycle.netPayoutPaise)}`}
              </button>
            )}
          </>
        )}
      </div>
    );
  }

  // ── Main (due list + history) ──
  return (
    <div className="px-4 py-5 space-y-4">
      <div className="flex items-center justify-between">
        <div className="inline-flex items-center gap-1 p-1 bg-surface border border-border rounded-xl">
          {(['due', 'history'] as const).map(t => (
            <button
              key={t}
              onClick={() => setTab(t)}
              className={`px-3.5 py-1.5 rounded-lg text-sm font-semibold capitalize transition-colors ${
                tab === t ? 'bg-purple/10 text-purple' : 'text-sub hover:text-text'
              }`}
            >
              {t === 'due' ? `Due${runnable.length ? ` (${runnable.length})` : ''}` : 'History'}
            </button>
          ))}
        </div>
        <button onClick={() => void load()} className="inline-flex items-center gap-1.5 text-sm text-sub hover:text-text" disabled={loading}>
          <RefreshCw size={15} className={loading ? 'animate-spin' : ''} /> Refresh
        </button>
      </div>

      {tab === 'due' ? (
        <>
          <p className="text-sm text-sub">Review each restaurant's completed orders, then pay it individually from OG's bank account.</p>
          {loading && due.length === 0 ? (
            <p className="text-sm text-sub py-8 text-center">Loading…</p>
          ) : runnable.length === 0 && blocked.length === 0 ? (
            <p className="text-sm text-sub py-8 text-center">No payouts due — all settled cycles have been paid.</p>
          ) : (
            <div className="overflow-x-auto border border-border rounded-xl">
              <table className="w-full text-sm">
                <thead className="bg-surface text-sub">
                  <tr>
                    <th className="p-3 text-left font-semibold">Restaurant</th>
                    <th className="p-3 text-left font-semibold">Cycle</th>
                    <th className="p-3 text-right font-semibold">Orders</th>
                    <th className="p-3 text-left font-semibold">Account</th>
                    <th className="p-3 text-right font-semibold">Net payout</th>
                    <th className="p-3 text-right font-semibold"></th>
                  </tr>
                </thead>
                <tbody>
                  {runnable.map(d => (
                    <tr key={`${d.restaurantId}|${d.cycle.cycleStart}`} className="border-t border-border">
                      <td className="p-3 font-medium text-text">
                        {d.restaurantName}
                        {d.existingStatus === 'failed' && <span className="ml-2 text-xs text-red-600">(retry)</span>}
                      </td>
                      <td className="p-3 text-sub">{d.cycle.label}</td>
                      <td className="p-3 text-right text-sub">{d.cycle.orders}</td>
                      <td className="p-3 text-sub">{d.accountLast4 ? `••••${d.accountLast4}` : '—'}</td>
                      <td className="p-3 text-right font-semibold text-text">{rupees(d.cycle.netPayoutPaise)}</td>
                      <td className="p-3 text-right">
                        <button onClick={() => void openReview(d)} className="px-3 py-1.5 rounded-lg bg-purple/10 text-purple text-xs font-semibold">
                          Review &amp; pay
                        </button>
                      </td>
                    </tr>
                  ))}
                  {blocked.map(d => (
                    <tr key={`${d.restaurantId}|${d.cycle.cycleStart}`} className="border-t border-border opacity-60">
                      <td className="p-3 font-medium text-text flex items-center gap-1.5"><AlertTriangle size={14} className="text-amber-500" /> {d.restaurantName}</td>
                      <td className="p-3 text-sub">{d.cycle.label}</td>
                      <td className="p-3 text-right text-sub">{d.cycle.orders}</td>
                      <td className="p-3 text-amber-600 text-xs">No bank details</td>
                      <td className="p-3 text-right font-semibold text-text">{rupees(d.cycle.netPayoutPaise)}</td>
                      <td className="p-3" />
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      ) : (
        <div className="overflow-x-auto border border-border rounded-xl">
          <table className="w-full text-sm">
            <thead className="bg-surface text-sub">
              <tr>
                <th className="p-3 text-left font-semibold">Restaurant</th>
                <th className="p-3 text-left font-semibold">Cycle</th>
                <th className="p-3 text-right font-semibold">Net</th>
                <th className="p-3 text-left font-semibold">Status</th>
                <th className="p-3 text-left font-semibold">UTR / Ref</th>
                <th className="p-3 text-left font-semibold">Actions</th>
              </tr>
            </thead>
            <tbody>
              {history.length === 0 ? (
                <tr><td colSpan={6} className="p-8 text-center text-sub">No payouts yet.</td></tr>
              ) : history.map(p => (
                <tr key={p.id} className="border-t border-border">
                  <td className="p-3 font-medium text-text">{p.restaurantName}</td>
                  <td className="p-3 text-sub">{p.cycleStart} → {p.cycleEnd}</td>
                  <td className="p-3 text-right font-semibold text-text">{rupees(p.netPaise)}</td>
                  <td className="p-3">
                    <StatusPill status={p.status} />
                    {p.status === 'failed' && p.failureReason && <div className="text-xs text-red-600 mt-1">{p.failureReason}</div>}
                  </td>
                  <td className="p-3 text-sub font-mono text-xs">{p.providerRef ?? '—'}</td>
                  <td className="p-3">
                    <div className="flex items-center gap-1.5">
                      {p.provider === 'sandbox' && p.status === 'processing' && (
                        <>
                          <button onClick={() => void simulate(p.id, 'success')} className="inline-flex items-center gap-1 px-2 py-1 rounded bg-emerald-500/10 text-emerald-600 text-xs font-semibold">
                            <Check size={13} /> Mark paid
                          </button>
                          <button onClick={() => void simulate(p.id, 'failure')} className="inline-flex items-center gap-1 px-2 py-1 rounded bg-red-500/10 text-red-600 text-xs font-semibold">
                            <X size={13} /> Fail
                          </button>
                        </>
                      )}
                      {p.status === 'failed' && (
                        <button onClick={() => void retry(p.id)} className="inline-flex items-center gap-1 px-2 py-1 rounded bg-purple/10 text-purple text-xs font-semibold">
                          <RefreshCw size={13} /> Retry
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
  );
}
