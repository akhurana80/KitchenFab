import { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '../../api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../components/Toast';
import { Trash, Plus } from '../../components/icons';
import type { AdminChargesResponse, ChargeType } from '../../types';

// ─── Charge-type metadata ─────────────────────────────────────────────────────

const CHARGE_META: Record<ChargeType, { label: string; unit: 'percent' | 'paise'; thresholdLabel?: string }> = {
  gst_food:     { label: 'GST — Food (items + packaging)', unit: 'percent' },
  gst_services: { label: 'GST — Platform services',        unit: 'percent' },
  packaging:    { label: 'Packaging charge',               unit: 'paise' },
  delivery_fee: { label: 'Delivery fee',                   unit: 'paise', thresholdLabel: 'Free at/above (₹)' },
  platform_fee: { label: 'Platform fee',                   unit: 'paise', thresholdLabel: 'Applies at/above (₹)' },
};
const CHARGE_TYPES = Object.keys(CHARGE_META) as ChargeType[];

const todayIso = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
const rupees = (paise: number | null | undefined) =>
  paise == null ? '—' : `₹${(paise / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

function fmtValue(type: ChargeType, value: number): string {
  return CHARGE_META[type].unit === 'percent' ? `${value}%` : rupees(value);
}

// ─── Screen ───────────────────────────────────────────────────────────────────

export default function ChargesScreen() {
  const { token } = useAuth();
  const { show } = useToast();

  const [restaurants, setRestaurants] = useState<Array<{ id: string; name: string }>>([]);
  const [restaurantId, setRestaurantId] = useState('');
  const [data, setData] = useState<AdminChargesResponse | null>(null);
  const [loading, setLoading] = useState(false);

  // Add-config form
  const [formOpen, setFormOpen] = useState(false);
  const [chargeType, setChargeType] = useState<ChargeType>('packaging');
  const [valueStr, setValueStr] = useState('');
  const [thresholdStr, setThresholdStr] = useState('');
  const [effectiveFrom, setEffectiveFrom] = useState(todayIso());
  const [effectiveTo, setEffectiveTo] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!token) return;
    api.adminRestaurants(token, { limit: 100 })
      .then(r => {
        setRestaurants(r.items.map(x => ({ id: x.id, name: x.name })));
        if (r.items[0]) setRestaurantId(prev => prev || r.items[0].id);
      })
      .catch(err => show(err instanceof Error ? err.message : 'Failed to load restaurants', 'error'));
  }, [token]);

  const load = useCallback(async () => {
    if (!token || !restaurantId) return;
    setLoading(true);
    try {
      setData(await api.adminCharges(token, restaurantId));
    } catch (err) {
      show(err instanceof Error ? err.message : 'Failed to load charges', 'error');
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [token, restaurantId]);

  useEffect(() => { void load(); }, [load]);

  const meta = CHARGE_META[chargeType];

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    if (!token || !restaurantId) return;
    const raw = Number(valueStr);
    if (!Number.isFinite(raw) || raw < 0) { show('Enter a valid value', 'error'); return; }
    if (meta.unit === 'percent' && raw > 100) { show('GST rate must be 0-100%', 'error'); return; }
    if (effectiveTo && effectiveTo < effectiveFrom) { show('Effective-to must be on or after effective-from', 'error'); return; }
    // Rupee inputs are converted to paise for the API.
    const value = meta.unit === 'percent' ? raw : Math.round(raw * 100);
    const threshold = meta.thresholdLabel && thresholdStr.trim() !== ''
      ? Math.round(Number(thresholdStr) * 100) : null;
    if (threshold != null && (!Number.isFinite(threshold) || threshold < 0)) {
      show('Enter a valid threshold', 'error'); return;
    }

    setSaving(true);
    try {
      await api.adminAddChargeConfig(token, {
        restaurantId, chargeType, value,
        thresholdPaise: threshold,
        effectiveFrom, effectiveTo: effectiveTo || null,
      });
      show('Charge config added', 'success');
      setFormOpen(false);
      setValueStr(''); setThresholdStr(''); setEffectiveTo(''); setEffectiveFrom(todayIso());
      await load();
    } catch (err) {
      show(err instanceof Error ? err.message : 'Failed to add config', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(id: string) {
    if (!token) return;
    if (!window.confirm('Delete this charge config? Pricing falls back to the next matching window or platform defaults.')) return;
    try {
      await api.adminDeleteChargeConfig(token, id);
      show('Config deleted', 'success');
      await load();
    } catch (err) {
      show(err instanceof Error ? err.message : 'Failed to delete', 'error');
    }
  }

  const effectiveRows = useMemo(() => {
    if (!data) return [];
    const e = data.effective;
    return [
      { label: CHARGE_META.gst_food.label,     value: `${e.gstFoodPercent}%` },
      { label: CHARGE_META.gst_services.label, value: `${e.gstServicesPercent}%` },
      { label: CHARGE_META.packaging.label,    value: rupees(e.packagingPaise) },
      { label: CHARGE_META.delivery_fee.label, value: `${rupees(e.deliveryFeePaise)}${e.deliveryFreeAbovePaise != null ? ` · free ≥ ${rupees(e.deliveryFreeAbovePaise)}` : ''}` },
      { label: CHARGE_META.platform_fee.label, value: `${rupees(e.platformFeePaise)}${e.platformMinPaise != null ? ` · applies ≥ ${rupees(e.platformMinPaise)}` : ''}` },
    ];
  }, [data]);

  const today = todayIso();
  const isCurrent = (from: string, to: string | null) => from <= today && (to == null || to >= today);

  return (
    <div className="max-w-3xl px-4 py-6 space-y-5">
      <div>
        <h1 className="text-2xl font-black text-text tracking-tight">Charges Maintenance</h1>
        <p className="text-sm text-sub mt-0.5">
          Per-restaurant GST, packaging, delivery and platform fees with effective date windows.
          The newest window covering today drives live pricing.
        </p>
      </div>

      {/* Restaurant picker */}
      <div className="flex items-center gap-3 flex-wrap">
        <select
          value={restaurantId}
          onChange={e => setRestaurantId(e.target.value)}
          className="input max-w-xs"
        >
          {restaurants.map(r => <option key={r.id} value={r.id}>{r.name}</option>)}
        </select>
        <button onClick={() => setFormOpen(v => !v)} className="btn-primary btn-sm inline-flex items-center gap-1.5">
          <Plus size={15} /> {formOpen ? 'Close' : 'Add charge config'}
        </button>
      </div>

      {/* Add form */}
      {formOpen && (
        <form onSubmit={handleAdd} className="card p-4 grid grid-cols-2 gap-3 max-w-xl">
          <label className="text-xs font-semibold text-sub col-span-2">
            <span className="block mb-1 uppercase tracking-wider">Charge type</span>
            <select value={chargeType} onChange={e => setChargeType(e.target.value as ChargeType)} className="input">
              {CHARGE_TYPES.map(t => <option key={t} value={t}>{CHARGE_META[t].label}</option>)}
            </select>
          </label>
          <label className="text-xs font-semibold text-sub">
            <span className="block mb-1 uppercase tracking-wider">{meta.unit === 'percent' ? 'Rate (%)' : 'Amount (₹)'}</span>
            <input type="number" min="0" step={meta.unit === 'percent' ? '0.01' : '1'} value={valueStr}
              onChange={e => setValueStr(e.target.value)} className="input" required />
          </label>
          {meta.thresholdLabel ? (
            <label className="text-xs font-semibold text-sub">
              <span className="block mb-1 uppercase tracking-wider">{meta.thresholdLabel}</span>
              <input type="number" min="0" step="1" value={thresholdStr}
                onChange={e => setThresholdStr(e.target.value)} className="input" placeholder="blank = always" />
            </label>
          ) : <div />}
          <label className="text-xs font-semibold text-sub">
            <span className="block mb-1 uppercase tracking-wider">Effective from</span>
            <input type="date" value={effectiveFrom} onChange={e => setEffectiveFrom(e.target.value)} className="input" required />
          </label>
          <label className="text-xs font-semibold text-sub">
            <span className="block mb-1 uppercase tracking-wider">Effective to (blank = open-ended)</span>
            <input type="date" value={effectiveTo} min={effectiveFrom} onChange={e => setEffectiveTo(e.target.value)} className="input" />
          </label>
          <button type="submit" disabled={saving} className="btn-primary col-span-2">
            {saving ? 'Saving…' : 'Save config'}
          </button>
        </form>
      )}

      {loading ? (
        <div className="card p-5 animate-pulse h-40" />
      ) : data ? (
        <>
          {/* Effective today */}
          <div className="card overflow-hidden">
            <div className="px-5 py-3 border-b border-border">
              <p className="text-xs font-bold text-sub uppercase tracking-widest">
                Effective today — {data.restaurant.name}
              </p>
            </div>
            <div className="divide-y divide-border">
              {effectiveRows.map(r => (
                <div key={r.label} className="flex items-center justify-between px-5 py-3">
                  <span className="text-sm text-sub">{r.label}</span>
                  <span className="text-sm font-bold text-text tabular-nums">{r.value}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Config history */}
          <div className="card overflow-hidden">
            <div className="px-5 py-3 border-b border-border">
              <p className="text-xs font-bold text-sub uppercase tracking-widest">Config history</p>
            </div>
            {data.configs.length === 0 ? (
              <p className="px-5 py-6 text-sm text-muted">No configs yet — platform defaults apply.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-surface border-b border-border text-sub">
                      <th className="px-4 py-2 text-left font-bold">Charge</th>
                      <th className="px-4 py-2 text-right font-bold">Value</th>
                      <th className="px-4 py-2 text-right font-bold">Threshold</th>
                      <th className="px-4 py-2 text-left font-bold">From</th>
                      <th className="px-4 py-2 text-left font-bold">To</th>
                      <th className="px-4 py-2 text-left font-bold">Status</th>
                      <th className="px-4 py-2" />
                    </tr>
                  </thead>
                  <tbody>
                    {data.configs.map(c => (
                      <tr key={c.id} className="border-b border-border/60">
                        <td className="px-4 py-2 whitespace-nowrap text-text">{CHARGE_META[c.charge_type].label}</td>
                        <td className="px-4 py-2 text-right tabular-nums text-text">{fmtValue(c.charge_type, Number(c.value_numeric))}</td>
                        <td className="px-4 py-2 text-right tabular-nums text-sub">{c.threshold_paise != null ? rupees(c.threshold_paise) : '—'}</td>
                        <td className="px-4 py-2 whitespace-nowrap text-sub">{c.effective_from}</td>
                        <td className="px-4 py-2 whitespace-nowrap text-sub">{c.effective_to ?? 'open'}</td>
                        <td className="px-4 py-2">
                          {isCurrent(c.effective_from, c.effective_to)
                            ? <span className="px-2 py-0.5 rounded-lg text-xs font-bold bg-success/15 text-success">ACTIVE</span>
                            : c.effective_from > today
                            ? <span className="px-2 py-0.5 rounded-lg text-xs font-bold bg-info/15 text-info">FUTURE</span>
                            : <span className="px-2 py-0.5 rounded-lg text-xs font-bold bg-card text-muted">EXPIRED</span>}
                        </td>
                        <td className="px-4 py-2 text-right">
                          <button onClick={() => handleDelete(c.id)} className="text-muted hover:text-primary transition-colors" title="Delete config">
                            <Trash size={15} />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      ) : null}
    </div>
  );
}
