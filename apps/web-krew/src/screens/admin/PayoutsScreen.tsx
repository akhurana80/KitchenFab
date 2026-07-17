import { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '../../api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../components/Toast';
import { Banknote, RefreshCw, Check, X, AlertTriangle } from '../../components/icons';
import type { DuePayout, PayoutRow, PayoutStatus } from '../../types';

// Admin Payouts console (under Financials). Shows the weekly cycles OG owes
// restaurants ("Due"), lets an admin run the batch (OG bank → restaurant bank),
// and — in sandbox — resolve each processing payout to paid/failed, mirroring
// the order-payment simulator. History carries the UTR of every payout.

const rupees = (paise: number) =>
  `₹${(paise / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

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
  const [running, setRunning] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());

  const keyOf = (d: DuePayout) => `${d.restaurantId}|${d.cycle.cycleStart}`;

  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    try {
      const [d, h] = await Promise.all([api.duePayouts(token), api.payoutHistory(token)]);
      setDue(d.due);
      setHistory(h.payouts);
      // Default-select every runnable (non-blocked) due row.
      setSelected(new Set(d.due.filter(x => !x.blocked).map(keyOf)));
    } catch (err) {
      show(err instanceof Error ? err.message : 'Failed to load payouts', 'error');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => { void load(); }, [load]);

  const runnable = useMemo(() => due.filter(d => !d.blocked), [due]);
  const selectedRows = useMemo(() => runnable.filter(d => selected.has(keyOf(d))), [runnable, selected]);
  const selectedTotal = useMemo(() => selectedRows.reduce((s, d) => s + d.cycle.netPayoutPaise, 0), [selectedRows]);

  const toggle = (d: DuePayout) => {
    setSelected(prev => {
      const next = new Set(prev);
      const k = keyOf(d);
      next.has(k) ? next.delete(k) : next.add(k);
      return next;
    });
  };
  const toggleAll = () => {
    setSelected(prev => (prev.size === runnable.length ? new Set() : new Set(runnable.map(keyOf))));
  };

  const runBatch = async () => {
    if (!token || selectedRows.length === 0) return;
    setRunning(true);
    try {
      const cycles = selectedRows.map(d => ({ restaurantId: d.restaurantId, cycleStart: d.cycle.cycleStart }));
      const r = await api.runPayouts(token, cycles);
      show(`Ran ${r.ran} payout${r.ran === 1 ? '' : 's'} · ${r.paid} paid · ${r.processing} processing · ${r.failed} failed${r.skipped ? ` · ${r.skipped} skipped` : ''}`, r.failed ? 'error' : 'success');
      await load();
      setTab('history');
    } catch (err) {
      show(err instanceof Error ? err.message : 'Payout run failed', 'error');
    } finally {
      setRunning(false);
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

  const blocked = due.filter(d => d.blocked);

  return (
    <div className="px-4 py-5 space-y-4">
      {/* Sub-tab switch */}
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
              {t === 'due' ? `Due this week${runnable.length ? ` (${runnable.length})` : ''}` : 'History'}
            </button>
          ))}
        </div>
        <button onClick={() => void load()} className="inline-flex items-center gap-1.5 text-sm text-sub hover:text-text" disabled={loading}>
          <RefreshCw size={15} className={loading ? 'animate-spin' : ''} /> Refresh
        </button>
      </div>

      {tab === 'due' ? (
        <>
          {/* Run bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 p-4 bg-surface border border-border rounded-xl">
            <div>
              <div className="text-sm font-semibold text-text">
                {selectedRows.length} restaurant{selectedRows.length === 1 ? '' : 's'} selected · {rupees(selectedTotal)}
              </div>
              <div className="text-xs text-sub mt-0.5">Paid from OG's bank account to each restaurant's account for the cycle shown.</div>
            </div>
            <button
              onClick={() => void runBatch()}
              disabled={running || selectedRows.length === 0}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-purple text-white text-sm font-semibold disabled:opacity-40"
            >
              <Banknote size={16} /> {running ? 'Running…' : 'Run payouts'}
            </button>
          </div>

          {loading && due.length === 0 ? (
            <p className="text-sm text-sub py-8 text-center">Loading…</p>
          ) : runnable.length === 0 && blocked.length === 0 ? (
            <p className="text-sm text-sub py-8 text-center">No payouts due — all settled cycles have been paid.</p>
          ) : (
            <div className="overflow-x-auto border border-border rounded-xl">
              <table className="w-full text-sm">
                <thead className="bg-surface text-sub">
                  <tr>
                    <th className="p-3 text-left w-8">
                      <input type="checkbox" checked={runnable.length > 0 && selected.size === runnable.length} onChange={toggleAll} />
                    </th>
                    <th className="p-3 text-left font-semibold">Restaurant</th>
                    <th className="p-3 text-left font-semibold">Cycle</th>
                    <th className="p-3 text-left font-semibold">Account</th>
                    <th className="p-3 text-right font-semibold">Net payout</th>
                  </tr>
                </thead>
                <tbody>
                  {runnable.map(d => (
                    <tr key={keyOf(d)} className="border-t border-border">
                      <td className="p-3"><input type="checkbox" checked={selected.has(keyOf(d))} onChange={() => toggle(d)} /></td>
                      <td className="p-3 font-medium text-text">
                        {d.restaurantName}
                        {d.existingStatus === 'failed' && <span className="ml-2 text-xs text-red-600">(retry)</span>}
                      </td>
                      <td className="p-3 text-sub">{d.cycle.label}</td>
                      <td className="p-3 text-sub">{d.accountLast4 ? `••••${d.accountLast4}` : '—'}</td>
                      <td className="p-3 text-right font-semibold text-text">{rupees(d.cycle.netPayoutPaise)}</td>
                    </tr>
                  ))}
                  {blocked.map(d => (
                    <tr key={keyOf(d)} className="border-t border-border opacity-60">
                      <td className="p-3"><AlertTriangle size={15} className="text-amber-500" /></td>
                      <td className="p-3 font-medium text-text">{d.restaurantName}</td>
                      <td className="p-3 text-sub">{d.cycle.label}</td>
                      <td className="p-3 text-amber-600 text-xs">No bank details — add to pay</td>
                      <td className="p-3 text-right font-semibold text-text">{rupees(d.cycle.netPayoutPaise)}</td>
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
