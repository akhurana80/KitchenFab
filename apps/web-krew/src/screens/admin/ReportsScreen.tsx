import { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '../../api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../components/Toast';
import { TableSkeleton } from '../../components/Skeleton';
import { Download, FileText } from '../../components/icons';

// ─── Column + report metadata ────────────────────────────────────────────────

type Col = { key: string; label: string; money?: boolean; num?: boolean };
type PeriodKind = 'range' | 'month';
type ReportDef = {
  id: string;
  label: string;
  endpoint: string;
  period: PeriodKind;
  cols: Col[];
  note?: string;
};

const M = (label: string, key: string): Col => ({ key, label, money: true, num: true });

const REPORTS: ReportDef[] = [
  {
    id: 'gst-output', label: 'GST Output Liability', endpoint: 'gst-output', period: 'range',
    note: 'Monthly output GST for GSTR-1 / 3B — 5% on food (remitted u/s 9(5)) + 18% on platform services.',
    cols: [
      { key: 'month', label: 'Month' }, { key: 'orders', label: 'Orders', num: true },
      M('Taxable food+pkg', 'taxableFoodPaise'), M('GST 5% (9(5))', 'foodGstPaise'),
      M('Taxable services', 'taxableServicesPaise'), M('GST 18%', 'servicesGstPaise'),
      M('CGST', 'cgstPaise'), M('SGST', 'sgstPaise'), M('Total GST', 'totalGstPaise'),
    ],
  },
  {
    id: 'restaurant-invoices', label: 'Restaurant Invoices', endpoint: 'restaurant-invoices', period: 'month',
    note: 'Platform tax invoices raised to each restaurant (commission + convenience + GST), for the month.',
    cols: [
      { key: 'invoiceNo', label: 'Invoice No' }, { key: 'restaurantName', label: 'Restaurant' },
      { key: 'gstin', label: 'GSTIN' }, { key: 'orders', label: 'Orders', num: true },
      M('Commission', 'commissionPaise'), M('Convenience', 'convenienceFeePaise'),
      M('Taxable', 'taxablePaise'), M('SGST 9%', 'sgstPaise'), M('CGST 9%', 'cgstPaise'),
      M('Round off', 'roundOffPaise'), M('Total', 'totalPaise'),
    ],
  },
  {
    id: 'order-statement', label: 'Order-wise Statement', endpoint: 'order-statement', period: 'range',
    note: 'Every realized order with its full tax bifurcation. The audit trail behind the summaries.',
    cols: [
      { key: 'created_at', label: 'Date' }, { key: 'restaurant', label: 'Restaurant' },
      { key: 'order_type', label: 'Type' }, { key: 'method', label: 'Pay' },
      M('Items', 'subtotal_paise'), M('Pkg', 'packaging_paise'), M('GST 5%', 'gst_food_paise'),
      M('Delivery', 'delivery_fee_paise'), M('Platform', 'platform_fee_paise'), M('GST 18%', 'gst_services_paise'),
      M('Discount', 'discount_paise'), M('Total', 'total_paise'),
    ],
  },
  {
    id: 'nine-five-register', label: '9(5) Register', endpoint: 'nine-five-register', period: 'range',
    note: 'The 5% restaurant-service GST the platform collects and deposits on behalf of restaurants.',
    cols: [
      { key: 'month', label: 'Month' }, { key: 'restaurantName', label: 'Restaurant' },
      { key: 'gstin', label: 'GSTIN' }, { key: 'orders', label: 'Orders', num: true },
      M('Taxable supply', 'supplyPaise'), M('GST 5% remitted', 'foodGstPaise'),
    ],
  },
  {
    id: 'tds', label: 'TDS 194-O', endpoint: 'tds', period: 'range',
    note: 'Income-tax TDS (0.1%) on restaurant gross sales through the platform.',
    cols: [
      { key: 'month', label: 'Month' }, { key: 'restaurantName', label: 'Restaurant' },
      { key: 'gstin', label: 'GSTIN' }, { key: 'orders', label: 'Orders', num: true },
      M('Gross sales', 'grossPaise'), M('TDS 0.1%', 'tdsPaise'),
    ],
  },
  {
    id: 'settlements', label: 'Settlements', endpoint: 'settlements', period: 'range',
    note: 'Weekly payout per restaurant: gross minus commission, convenience and 18% GST on charges.',
    cols: [
      { key: 'cycleStart', label: 'Cycle' }, { key: 'restaurantName', label: 'Restaurant' },
      { key: 'orders', label: 'Orders', num: true }, M('Gross', 'grossPaise'),
      M('Commission', 'commissionPaise'), M('Convenience', 'convenienceFeePaise'),
      M('GST on charges', 'gstOnChargesPaise'), M('Net payout', 'netPayoutPaise'),
    ],
  },
  {
    id: 'refund-statement', label: 'Refund Statement', endpoint: 'refund-statement', period: 'range',
    note: 'Every refund with its order context. Refunds are credited instantly to the customer\'s OG wallet; "Original payment" is the gateway the order was paid through.',
    cols: [
      { key: 'created_at', label: 'Date' }, { key: 'customer', label: 'Customer' },
      { key: 'restaurant', label: 'Restaurant' }, { key: 'order_type', label: 'Type' },
      { key: 'provider', label: 'Original payment' }, { key: 'credited_to', label: 'Credited to' },
      M('Order total', 'order_total_paise'), M('Refund', 'amount_paise'),
      { key: 'status', label: 'Status' }, { key: 'reason', label: 'Reason' },
    ],
  },
  {
    id: 'cash-reconciliation', label: 'Cash Reconciliation', endpoint: 'cash-reconciliation', period: 'range',
    note: 'Cash collected by each driver on COD orders vs cash deposited. Variance = cash still with the driver.',
    cols: [
      { key: 'driverName', label: 'Driver' }, { key: 'phone', label: 'Phone' },
      { key: 'cashOrders', label: 'Orders', num: true }, M('Collected', 'cashCollectedPaise'),
      M('Deposited', 'depositedPaise'), M('Variance', 'variancePaise'),
    ],
  },
];

// ─── Helpers ─────────────────────────────────────────────────────────────────

function todayIso() { return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }); }
function monthStartIso() { return todayIso().slice(0, 7) + '-01'; }
const rupees = (paise: unknown) => `₹${(Number(paise ?? 0) / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

function fmtCell(row: Record<string, unknown>, c: Col): string {
  const v = row[c.key];
  if (v == null || v === '') return c.money ? rupees(0) : '—';
  if (c.money) return rupees(v);
  if (c.key === 'created_at') return new Date(String(v)).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'short', timeStyle: 'short' });
  return String(v);
}

// ─── Screen ──────────────────────────────────────────────────────────────────

export default function ReportsScreen() {
  const { token } = useAuth();
  const { show } = useToast();
  const [activeId, setActiveId] = useState(REPORTS[0].id);
  const [from, setFrom] = useState(monthStartIso());
  const [to, setTo] = useState(todayIso());
  const [month, setMonth] = useState(todayIso().slice(0, 7));
  const [rows, setRows] = useState<Record<string, unknown>[]>([]);
  const [loading, setLoading] = useState(true);
  const [downloading, setDownloading] = useState(false);

  const def = useMemo(() => REPORTS.find(r => r.id === activeId)!, [activeId]);
  const params = useMemo(
    () => (def.period === 'month' ? { month } : { from, to }),
    [def.period, month, from, to]
  );

  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    try {
      const res = await api.report<{ rows: Record<string, unknown>[] }>(token, def.endpoint, params);
      setRows(res.rows ?? []);
    } catch (e) {
      show(e instanceof Error ? e.message : 'Failed to load report', 'error');
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, [token, def.endpoint, params, show]);

  useEffect(() => { void load(); }, [load]);

  async function download() {
    if (!token) return;
    setDownloading(true);
    try {
      await api.downloadReportCsv(token, def.endpoint, params, `${def.id}-${def.period === 'month' ? month : `${from}_${to}`}`);
    } catch (e) {
      show(e instanceof Error ? e.message : 'Download failed', 'error');
    } finally {
      setDownloading(false);
    }
  }

  // Column totals for money columns.
  const totals = useMemo(() => {
    const t: Record<string, number> = {};
    for (const c of def.cols) if (c.money) t[c.key] = rows.reduce((s, r) => s + Number(r[c.key] ?? 0), 0);
    return t;
  }, [def.cols, rows]);
  const hasMoneyTotals = def.cols.some(c => c.money);

  return (
    <div className="max-w-full px-4 py-6 space-y-5">
      <div className="flex items-start justify-between gap-3 flex-wrap no-print">
        <div>
          <h1 className="text-2xl font-black text-text tracking-tight">GST &amp; Finance Reports</h1>
          <p className="text-sm text-sub mt-0.5">Filing-ready registers and operational statements. Figures are planning aids — confirm with your CA.</p>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={() => window.print()} className="btn-secondary btn-sm inline-flex items-center gap-1.5">
            <FileText size={15} /> Print
          </button>
          <button onClick={download} disabled={downloading || !rows.length} className="btn-primary btn-sm inline-flex items-center gap-1.5 disabled:opacity-50">
            <Download size={15} /> {downloading ? 'Preparing…' : 'CSV'}
          </button>
        </div>
      </div>

      {/* Report tabs */}
      <div className="flex flex-wrap gap-2 no-print">
        {REPORTS.map(r => (
          <button
            key={r.id}
            onClick={() => setActiveId(r.id)}
            className={`px-3 py-1.5 rounded-full text-sm font-semibold border transition-colors ${
              r.id === activeId ? 'bg-primary text-white border-primary' : 'bg-surface text-sub border-border hover:border-muted'
            }`}
          >
            {r.label}
          </button>
        ))}
      </div>

      {/* Period controls */}
      <div className="flex items-end gap-3 flex-wrap no-print">
        {def.period === 'month' ? (
          <label className="text-xs font-semibold text-sub">
            <span className="block mb-1 uppercase tracking-wider">Month</span>
            <input type="month" value={month} onChange={e => setMonth(e.target.value)} className="input" />
          </label>
        ) : (
          <>
            <label className="text-xs font-semibold text-sub">
              <span className="block mb-1 uppercase tracking-wider">From</span>
              <input type="date" value={from} max={to} onChange={e => setFrom(e.target.value)} className="input" />
            </label>
            <label className="text-xs font-semibold text-sub">
              <span className="block mb-1 uppercase tracking-wider">To</span>
              <input type="date" value={to} min={from} max={todayIso()} onChange={e => setTo(e.target.value)} className="input" />
            </label>
          </>
        )}
      </div>

      {def.note && <p className="text-xs text-muted -mt-2 max-w-3xl">{def.note}</p>}

      {/* Print header (only visible when printing) */}
      <div className="print-only mb-3">
        <div className="text-lg font-black">KitchenFab — {def.label}</div>
        <div className="text-xs">{def.period === 'month' ? month : `${from} to ${to}`}</div>
      </div>

      {/* Table */}
      {loading ? (
        <TableSkeleton />
      ) : rows.length === 0 ? (
        <div className="text-sm text-muted py-10 text-center border border-border rounded-xl">No data for this period.</div>
      ) : (
        <div className="overflow-x-auto border border-border rounded-xl">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-surface border-b border-border">
                {def.cols.map(c => (
                  <th key={c.key} className={`px-3 py-2 font-bold text-sub whitespace-nowrap ${c.money || c.num ? 'text-right' : 'text-left'}`}>{c.label}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={i} className="border-b border-border/60">
                  {def.cols.map(c => (
                    <td key={c.key} className={`px-3 py-2 whitespace-nowrap ${c.money || c.num ? 'text-right tabular-nums' : 'text-left'} ${c.key === 'variancePaise' && Number(r[c.key]) < 0 ? 'text-primary font-semibold' : 'text-text'}`}>
                      {fmtCell(r, c)}
                    </td>
                  ))}
                </tr>
              ))}
              {hasMoneyTotals && (
                <tr className="bg-surface font-black border-t-2 border-border">
                  {def.cols.map((c, idx) => (
                    <td key={c.key} className={`px-3 py-2 whitespace-nowrap ${c.money || c.num ? 'text-right tabular-nums' : 'text-left'}`}>
                      {idx === 0 ? `Total · ${rows.length}` : c.money ? rupees(totals[c.key]) : ''}
                    </td>
                  ))}
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
