import { useEffect, useState } from 'react';
import { api } from '../../api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../components/Toast';
import { Download, Calendar } from '../../components/icons';
import type { PayoutCycle, RestaurantInvoice } from '../../types';

// ─── Helpers ──────────────────────────────────────────────────────────────────

const fmtPaise = (paise: number) =>
  `₹${(paise / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

function fmtDate(iso: string) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-IN', {
    day: '2-digit', month: 'short', year: '2-digit', timeZone: 'UTC',
  });
}

function monthLabel(period: string) {
  const [y, m] = period.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString('en-IN', {
    month: 'long', year: 'numeric', timeZone: 'UTC',
  });
}

const STATUS_STYLE: Record<PayoutCycle['status'], string> = {
  paid: 'bg-success/15 text-success',
  processing: 'bg-warning/15 text-warning',
  current: 'bg-info/15 text-info',
};

function StatusChip({ status }: { status: PayoutCycle['status'] }) {
  return (
    <span className={`inline-block px-2.5 py-1 rounded-lg text-xs font-bold uppercase tracking-wider ${STATUS_STYLE[status]}`}>
      {status}
    </span>
  );
}

function BreakdownRow({ label, value, negative, bold }: { label: string; value: number; negative?: boolean; bold?: boolean }) {
  return (
    <div className="flex items-center justify-between py-1">
      <span className={`text-sm ${bold ? 'font-bold text-text' : 'text-sub'}`}>{label}</span>
      <span className={`text-sm tabular-nums ${negative ? 'text-primary' : bold ? 'font-bold text-text' : 'text-text'}`}>
        {negative ? `− ${fmtPaise(value)}` : fmtPaise(value)}
      </span>
    </div>
  );
}

function CycleBreakdown({ cycle }: { cycle: PayoutCycle }) {
  return (
    <div className="mt-3 bg-bg rounded-xl p-3">
      <BreakdownRow label={`Item sales (${cycle.orders} orders)`} value={cycle.itemsPaise} />
      {cycle.packagingPaise > 0 && <BreakdownRow label="Packaging charges" value={cycle.packagingPaise} />}
      <BreakdownRow label="Commission" value={cycle.commissionPaise} negative />
      <BreakdownRow label="Convenience fee" value={cycle.convenienceFeePaise} negative />
      <BreakdownRow label="GST on charges (18%)" value={cycle.gstOnChargesPaise} negative />
      <div className="border-t border-border my-1.5" />
      <BreakdownRow label="Net payout" value={cycle.netPayoutPaise} bold />
    </div>
  );
}

// ─── Screen ───────────────────────────────────────────────────────────────────

export default function RestaurantFinanceScreen() {
  const { token } = useAuth();
  const { show } = useToast();

  const [tab, setTab] = useState<'payouts' | 'invoices'>('payouts');
  const [loading, setLoading] = useState(true);
  const [restaurantId, setRestaurantId] = useState<string | null>(null);
  const [currentCycle, setCurrentCycle] = useState<PayoutCycle | null>(null);
  const [pastCycles, setPastCycles] = useState<PayoutCycle[]>([]);
  const [selectedStart, setSelectedStart] = useState<string>('');
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [invoices, setInvoices] = useState<RestaurantInvoice[]>([]);

  useEffect(() => {
    if (!token) return;
    api.myRestaurants(token)
      .then(async restaurants => {
        const r = restaurants?.[0];
        if (!r) { setLoading(false); return; }
        setRestaurantId(r.id);
        const [payouts, inv] = await Promise.all([
          api.restaurantFinancePayouts(token, r.id),
          api.restaurantFinanceInvoices(token, r.id),
        ]);
        setCurrentCycle(payouts.currentCycle);
        setPastCycles(payouts.pastCycles);
        setSelectedStart(payouts.pastCycles[0]?.cycleStart ?? '');
        setInvoices(inv.invoices);
        setLoading(false);
      })
      .catch(err => {
        show(err instanceof Error ? err.message : 'Failed to load finance data', 'error');
        setLoading(false);
      });
  }, [token]);

  const selectedPast = pastCycles.find(c => c.cycleStart === selectedStart) ?? null;

  if (loading) {
    return (
      <div className="p-6 space-y-4">
        <div className="h-8 w-40 animate-pulse bg-card rounded-lg" />
        <div className="h-48 animate-pulse bg-card rounded-xl" />
        <div className="h-48 animate-pulse bg-card rounded-xl" />
      </div>
    );
  }

  if (!restaurantId) {
    return <div className="p-6 text-sub">Complete restaurant onboarding to see payouts and invoices.</div>;
  }

  return (
    <div className="p-6 max-w-3xl">
      <h1 className="text-2xl font-black text-text tracking-tight mb-4">Finance</h1>

      {/* Pill tabs */}
      <div className="flex gap-2 mb-6">
        {([['payouts', 'Payouts'], ['invoices', 'Invoices & Taxes']] as const).map(([key, label]) => (
          <button
            key={key}
            onClick={() => setTab(key)}
            className={`px-4 py-2 rounded-full text-sm font-semibold transition-all ${
              tab === key ? 'bg-text text-bg' : 'bg-card text-text hover:bg-card/70'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 'payouts' ? (
        <div className="space-y-6">
          {/* Current cycle */}
          {currentCycle && (
            <section>
              <h2 className="text-lg font-bold text-text mb-3">Current cycle</h2>
              <div className="bg-card rounded-xl p-5">
                <p className="text-sm text-sub">
                  Est. payout ({fmtDate(currentCycle.cycleStart)} - {fmtDate(currentCycle.cycleEnd)})
                </p>
                <p className="text-3xl font-black text-text tabular-nums mt-1">{fmtPaise(currentCycle.netPayoutPaise)}</p>
                <p className="text-sm text-sub mt-0.5">{currentCycle.orders} order{currentCycle.orders === 1 ? '' : 's'}</p>
                <div className="border-t border-dashed border-border my-4" />
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <p className="text-xs text-muted font-semibold uppercase tracking-wider">Payout for</p>
                    <p className="text-sm font-bold text-text mt-1">{currentCycle.label}</p>
                  </div>
                  <div>
                    <p className="text-xs text-muted font-semibold uppercase tracking-wider">Payout date</p>
                    <p className="text-sm font-bold text-text mt-1">{fmtDate(currentCycle.payoutDate)}, by 9PM</p>
                  </div>
                </div>
                <button
                  onClick={() => setDetailsOpen(v => !v)}
                  className="mt-4 text-sm font-semibold text-info hover:underline"
                >
                  {detailsOpen ? 'Hide details' : 'View details →'}
                </button>
                {detailsOpen && <CycleBreakdown cycle={currentCycle} />}
              </div>
            </section>
          )}

          {/* Past cycles */}
          <section>
            <h2 className="text-lg font-bold text-text mb-3">Past cycles</h2>
            {pastCycles.length === 0 ? (
              <p className="text-sub text-sm">Completed weekly cycles will appear here.</p>
            ) : (
              <>
                <div className="flex items-center gap-3 mb-4">
                  <div className="flex items-center gap-2 bg-card rounded-xl px-3 py-2 flex-1 max-w-xs">
                    <Calendar className="w-4 h-4 text-sub" />
                    <select
                      value={selectedStart}
                      onChange={e => setSelectedStart(e.target.value)}
                      className="bg-transparent text-sm font-semibold text-text outline-none flex-1"
                    >
                      {pastCycles.map(c => (
                        <option key={c.cycleStart} value={c.cycleStart}>{c.label}</option>
                      ))}
                    </select>
                  </div>
                  {selectedPast && (
                    <a
                      href={api.financeReportUrl(token!, restaurantId, selectedPast.cycleStart)}
                      target="_blank" rel="noreferrer"
                      className="flex items-center gap-2 px-4 py-2 bg-text text-bg rounded-xl text-sm font-bold hover:opacity-90 transition-all"
                    >
                      <Download className="w-4 h-4" /> Get report
                    </a>
                  )}
                </div>

                {selectedPast && (
                  <div className="bg-card rounded-xl p-5">
                    <div className="grid grid-cols-2 gap-4">
                      <div>
                        <p className="text-xs text-muted font-semibold uppercase tracking-wider">Net payout</p>
                        <p className="text-2xl font-black text-text tabular-nums mt-1">{fmtPaise(selectedPast.netPayoutPaise)}</p>
                        <p className="text-sm text-sub mt-0.5">{selectedPast.orders} order{selectedPast.orders === 1 ? '' : 's'}</p>
                      </div>
                      <div>
                        <p className="text-xs text-muted font-semibold uppercase tracking-wider">Status</p>
                        <div className="mt-1.5"><StatusChip status={selectedPast.status} /></div>
                      </div>
                      <div>
                        <p className="text-xs text-muted font-semibold uppercase tracking-wider">Payout for</p>
                        <p className="text-sm font-bold text-text mt-1">{selectedPast.label}</p>
                      </div>
                      <div>
                        <p className="text-xs text-muted font-semibold uppercase tracking-wider">Payout date</p>
                        <p className="text-sm font-bold text-text mt-1">{fmtDate(selectedPast.payoutDate)}</p>
                      </div>
                      {selectedPast.payoutStatus === 'paid' && selectedPast.payoutRef && (
                        <div className="col-span-2">
                          <p className="text-xs text-muted font-semibold uppercase tracking-wider">UTR / Reference</p>
                          <p className="text-sm font-bold text-text mt-1 font-mono">{selectedPast.payoutRef}</p>
                        </div>
                      )}
                    </div>
                    <CycleBreakdown cycle={selectedPast} />
                  </div>
                )}
              </>
            )}
          </section>
        </div>
      ) : (
        <section className="space-y-4">
          {invoices.length === 0 ? (
            <p className="text-sub text-sm">Monthly tax invoices are issued after each completed month.</p>
          ) : (
            invoices.map(inv => (
              <div key={inv.invoiceNo} className="bg-card rounded-xl p-5">
                <div className="flex items-start justify-between mb-2">
                  <div>
                    <p className="text-base font-bold text-text">{monthLabel(inv.period)}</p>
                    <p className="text-xs text-sub mt-0.5">{inv.invoiceNo} · {inv.orders} orders</p>
                  </div>
                  <p className="text-lg font-black text-text tabular-nums">{fmtPaise(inv.totalPaise)}</p>
                </div>
                <div className="bg-bg rounded-xl p-3 mb-3">
                  <BreakdownRow label="Commission" value={inv.commissionPaise} />
                  <BreakdownRow label="Convenience fee" value={inv.convenienceFeePaise} />
                  <BreakdownRow label="SGST @ 9%" value={inv.sgstPaise} />
                  <BreakdownRow label="CGST @ 9%" value={inv.cgstPaise} />
                  <div className="border-t border-border my-1.5" />
                  <BreakdownRow label="Total (deducted from payouts)" value={inv.totalPaise} bold />
                </div>
                <a
                  href={api.financeInvoiceUrl(token!, restaurantId, inv.period)}
                  target="_blank" rel="noreferrer"
                  className="inline-flex items-center gap-2 px-4 py-2 bg-text text-bg rounded-xl text-sm font-bold hover:opacity-90 transition-all"
                >
                  <Download className="w-4 h-4" /> Download invoice
                </a>
              </div>
            ))
          )}
        </section>
      )}
    </div>
  );
}
