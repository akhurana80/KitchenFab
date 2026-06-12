import { useState, useEffect, useCallback } from 'react';
import { api } from '../../api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../components/Toast';
import { Skeleton } from '../../components/Skeleton';
import { fmt, shortId, timeAgo } from '../../utils/format';
import {
  Wallet, TrendingUp, Banknote, Clock, Phone, Receipt, CreditCard, Spinner,
} from '../../components/icons';
import type { IconProps } from '../../components/icons';
import type { WalletSummary } from '../../types';

// ─── Types ────────────────────────────────────────────────────────────────────

type Earning = {
  id: string;
  order_id: string;
  amount_paise: number;
  status: string;
  created_at: string;
};

type Transaction = {
  id: string;
  type: string;
  amount_paise: number;
  status: string;
  created_at: string;
};

type PayoutMethod = 'upi' | 'bank';

// ─── Helpers ──────────────────────────────────────────────────────────────────

function statusBadge(status: string): string {
  switch (status.toLowerCase()) {
    case 'paid':
    case 'completed':
    case 'approved':
      return 'badge-success';
    case 'pending':
    case 'requested':
      return 'badge-warning';
    case 'rejected':
    case 'failed':
      return 'badge-danger';
    default:
      return 'badge-neutral';
  }
}

function txSign(type: string): string {
  const credits = ['credit', 'earning', 'payout_reversal', 'bonus'];
  return credits.includes(type.toLowerCase()) ? '+' : '-';
}

function txColor(type: string): string {
  const credits = ['credit', 'earning', 'payout_reversal', 'bonus'];
  return credits.includes(type.toLowerCase()) ? 'text-success' : 'text-primary';
}

// ─── Summary Card ─────────────────────────────────────────────────────────────

function SummaryCard({
  label,
  value,
  accent,
  loading,
  icon: Icon,
  tint,
}: {
  label: string;
  value: string;
  accent?: boolean;
  loading: boolean;
  icon: React.ComponentType<IconProps>;
  tint: string;
}) {
  return (
    <div className={`card card-hover p-4 flex items-start justify-between gap-3 ${accent ? 'border-success/30' : ''}`}>
      <div className="flex flex-col gap-1.5 min-w-0">
        <p className="text-xs font-semibold text-sub uppercase tracking-wider">{label}</p>
        {loading ? (
          <Skeleton className="h-8 w-24" />
        ) : (
          <p className={`text-2xl font-black leading-none tabular-nums ${accent ? 'text-success' : 'text-text'}`}>
            {value}
          </p>
        )}
      </div>
      <span className={`icon-chip ${tint}`}>
        <Icon size={18} />
      </span>
    </div>
  );
}

// ─── Field ────────────────────────────────────────────────────────────────────

function Field({
  label,
  value,
  placeholder,
  onChange,
  type = 'text',
  optional,
}: {
  label: string;
  value: string;
  placeholder?: string;
  onChange: (v: string) => void;
  type?: string;
  optional?: boolean;
}) {
  return (
    <div>
      <label className="block text-xs font-semibold text-sub uppercase tracking-wider mb-1.5">
        {label}
        {optional && (
          <span className="ml-1 text-muted normal-case tracking-normal font-normal">(optional)</span>
        )}
      </label>
      <input
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="input"
      />
    </div>
  );
}

// ─── Main ─────────────────────────────────────────────────────────────────────

export default function EarningsScreen() {
  const { token } = useAuth();
  const { show } = useToast();

  const [walletData, setWalletData] = useState<WalletSummary | null>(null);
  const [earnings, setEarnings] = useState<Earning[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [loading, setLoading] = useState(true);

  // Payout form state
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<PayoutMethod>('upi');
  const [upiId, setUpiId] = useState('');
  const [bankLast4, setBankLast4] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    try {
      const [wallet, earns, txns, onboarding] = await Promise.all([
        api.walletSummary(token),
        api.driverEarnings(token),
        api.walletTransactions(token),
        api.myDriverOnboarding(token).catch(() => null),
      ]);
      setWalletData(wallet);
      setEarnings(earns ?? []);
      setTransactions(txns ?? []);
      if (onboarding?.upi_id)            setUpiId(prev => prev || onboarding.upi_id!);
      if (onboarding?.bank_account_last4) setBankLast4(prev => prev || onboarding.bank_account_last4!);
      if (wallet?.wallet?.balance_paise)  setAmount(prev => prev || String(Math.floor(wallet.wallet.balance_paise / 100)));
    } catch (e) {
      show(e instanceof Error ? e.message : 'Failed to load earnings', 'error');
    } finally {
      setLoading(false);
    }
  }, [token, show]);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleRequestPayout(e: React.FormEvent) {
    e.preventDefault();
    if (!token) return;

    const amountRupees = parseFloat(amount);
    if (isNaN(amountRupees) || amountRupees <= 0) {
      show('Enter a valid amount', 'error');
      return;
    }
    if (method === 'upi' && !upiId.trim()) {
      show('Enter your UPI ID', 'error');
      return;
    }
    if (method === 'bank' && !bankLast4.trim()) {
      show('Enter bank account last 4 digits', 'error');
      return;
    }

    const amountPaise = Math.round(amountRupees * 100);

    setSubmitting(true);
    try {
      await api.requestPayout(
        token,
        amountPaise,
        method,
        method === 'upi' ? upiId.trim() : undefined,
        method === 'bank' ? bankLast4.trim() : undefined,
      );
      show('Payout requested!', 'success');
      setAmount('');
      setUpiId('');
      setBankLast4('');
      await load();
    } catch (e) {
      show(e instanceof Error ? e.message : 'Failed to request payout', 'error');
    } finally {
      setSubmitting(false);
    }
  }

  const wallet = walletData?.wallet;
  const pending = walletData?.pendingPayouts;
  const hasPending =
    pending && parseInt(pending.requests, 10) > 0;

  return (
    <div className="p-6 space-y-8 max-w-2xl animate-page-in">

      {/* ── Wallet Summary ──────────────────────────────────────────────────── */}
      <section className="space-y-4">
        <h2 className="text-lg font-black text-text tracking-tight">Wallet</h2>
        <div className="grid grid-cols-3 gap-3">
          <SummaryCard
            label="Available Balance"
            value={wallet ? fmt(wallet.balance_paise) : '—'}
            accent
            loading={loading}
            icon={Wallet}
            tint="bg-success/15 text-success"
          />
          <SummaryCard
            label="Total Earned"
            value={wallet ? fmt(wallet.total_earnings_paise) : '—'}
            loading={loading}
            icon={TrendingUp}
            tint="bg-info/15 text-info"
          />
          <SummaryCard
            label="Total Payouts"
            value={wallet ? fmt(wallet.total_payouts_paise) : '—'}
            loading={loading}
            icon={Banknote}
            tint="bg-purple/15 text-purple"
          />
        </div>

        {/* Pending payouts info */}
        {!loading && hasPending && (
          <div className="bg-warning/10 border border-warning/30 rounded-xl px-4 py-3 flex items-center gap-3">
            <span className="icon-chip w-9 h-9 bg-warning/15 text-warning">
              <Clock size={18} />
            </span>
            <div>
              <p className="text-sm font-bold text-warning tabular-nums">
                {pending!.requests} payout request{parseInt(pending!.requests, 10) !== 1 ? 's' : ''} pending
              </p>
              <p className="text-xs text-sub mt-0.5 tabular-nums">
                {fmt(parseInt(pending!.requested_paise, 10))} awaiting approval
              </p>
            </div>
          </div>
        )}
      </section>

      {/* ── Request Payout ──────────────────────────────────────────────────── */}
      <section className="space-y-4">
        <h2 className="text-lg font-black text-text tracking-tight">Request Payout</h2>
        <div className="card p-5">
          <form onSubmit={handleRequestPayout} className="space-y-4">

            {/* Amount */}
            <Field
              label="Amount (₹)"
              value={amount}
              placeholder="e.g. 500"
              onChange={setAmount}
              type="number"
            />

            {/* Method */}
            <div>
              <p className="text-xs font-semibold text-sub uppercase tracking-wider mb-2">
                Payout Method
              </p>
              <div className="flex gap-3">
                {(['upi', 'bank'] as PayoutMethod[]).map((m) => (
                  <label
                    key={m}
                    className={`flex items-center gap-2 flex-1 cursor-pointer px-4 py-2.5 rounded-xl border text-sm font-semibold transition-all ${
                      method === m
                        ? 'border-success bg-success/10 text-success'
                        : 'border-border bg-card text-sub hover:border-muted hover:text-text'
                    }`}
                  >
                    <input
                      type="radio"
                      name="method"
                      value={m}
                      checked={method === m}
                      onChange={() => setMethod(m)}
                      className="sr-only"
                    />
                    {m === 'upi' ? <Phone size={16} /> : <Banknote size={16} />}
                    <span>{m === 'upi' ? 'UPI' : 'Bank'}</span>
                  </label>
                ))}
              </div>
            </div>

            {/* UPI ID */}
            {method === 'upi' && (
              <Field
                label="UPI ID"
                value={upiId}
                placeholder="e.g. name@upi"
                onChange={setUpiId}
              />
            )}

            {/* Bank last 4 */}
            {method === 'bank' && (
              <Field
                label="Bank Account Last 4 Digits"
                value={bankLast4}
                placeholder="e.g. 4321"
                onChange={setBankLast4}
              />
            )}

            <button
              type="submit"
              disabled={submitting}
              className="btn-success w-full"
            >
              {submitting ? (
                <>
                  <Spinner size={16} />
                  <span>Requesting…</span>
                </>
              ) : (
                'Request Payout'
              )}
            </button>
          </form>
        </div>
      </section>

      {/* ── Earnings by Order ───────────────────────────────────────────────── */}
      <section className="space-y-4">
        <h2 className="text-lg font-black text-text tracking-tight">Earnings by Order</h2>

        {loading ? (
          <div className="space-y-2">
            {[1, 2, 3].map((i) => (
              <div key={i} className="bg-surface border border-border rounded-xl p-4 flex justify-between gap-4">
                <Skeleton className="h-4 w-24" />
                <Skeleton className="h-4 w-16" />
              </div>
            ))}
          </div>
        ) : earnings.length === 0 ? (
          <div className="card p-8 flex flex-col items-center gap-3 text-center">
            <span className="icon-chip w-12 h-12 bg-card text-muted">
              <Receipt size={22} />
            </span>
            <p className="text-sm text-sub">No earnings yet.</p>
          </div>
        ) : (
          <div className="card overflow-hidden">
            {/* Header */}
            <div className="grid grid-cols-4 gap-2 px-4 py-2.5 border-b border-border">
              <p className="text-xs font-bold text-sub uppercase tracking-wider">Order</p>
              <p className="text-xs font-bold text-sub uppercase tracking-wider">Amount</p>
              <p className="text-xs font-bold text-sub uppercase tracking-wider">Status</p>
              <p className="text-xs font-bold text-sub uppercase tracking-wider text-right">Date</p>
            </div>
            <div className="divide-y divide-border/60">
              {earnings.map((e) => (
                <div key={e.id} className="grid grid-cols-4 gap-2 px-4 py-3 items-center hover:bg-card/60 transition-colors">
                  <p className="text-xs font-mono font-semibold text-sub">
                    #{shortId(e.order_id)}
                  </p>
                  <p className="text-sm font-bold text-success tabular-nums">{fmt(e.amount_paise)}</p>
                  <span className={`w-fit ${statusBadge(e.status)}`}>
                    {e.status}
                  </span>
                  <p className="text-xs text-muted text-right">{timeAgo(e.created_at)}</p>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* ── Wallet Transactions ─────────────────────────────────────────────── */}
      <section className="space-y-4">
        <h2 className="text-lg font-black text-text tracking-tight">Wallet Transactions</h2>

        {loading ? (
          <div className="space-y-2">
            {[1, 2, 3].map((i) => (
              <div key={i} className="bg-surface border border-border rounded-xl p-4 flex justify-between gap-4">
                <Skeleton className="h-4 w-28" />
                <Skeleton className="h-4 w-16" />
              </div>
            ))}
          </div>
        ) : transactions.length === 0 ? (
          <div className="card p-8 flex flex-col items-center gap-3 text-center">
            <span className="icon-chip w-12 h-12 bg-card text-muted">
              <CreditCard size={22} />
            </span>
            <p className="text-sm text-sub">No transactions yet.</p>
          </div>
        ) : (
          <div className="card overflow-hidden">
            {/* Header */}
            <div className="grid grid-cols-4 gap-2 px-4 py-2.5 border-b border-border">
              <p className="text-xs font-bold text-sub uppercase tracking-wider">Type</p>
              <p className="text-xs font-bold text-sub uppercase tracking-wider">Amount</p>
              <p className="text-xs font-bold text-sub uppercase tracking-wider">Status</p>
              <p className="text-xs font-bold text-sub uppercase tracking-wider text-right">Date</p>
            </div>
            <div className="divide-y divide-border/60">
              {transactions.map((t) => (
                <div key={t.id} className="grid grid-cols-4 gap-2 px-4 py-3 items-center hover:bg-card/60 transition-colors">
                  <p className="text-sm font-semibold text-text capitalize truncate">{t.type.replace(/_/g, ' ')}</p>
                  <p className={`text-sm font-bold tabular-nums ${txColor(t.type)}`}>
                    {txSign(t.type)}{fmt(Math.abs(t.amount_paise))}
                  </p>
                  <span className={`w-fit ${statusBadge(t.status)}`}>
                    {t.status}
                  </span>
                  <p className="text-xs text-muted text-right">{timeAgo(t.created_at)}</p>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      <div className="h-4" />
    </div>
  );
}
