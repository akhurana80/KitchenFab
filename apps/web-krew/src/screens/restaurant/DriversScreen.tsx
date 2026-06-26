import { useState, useEffect, useCallback } from 'react';
import { api } from '../../api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../components/Toast';

type Driver = { id: string; name: string | null; phone: string | null; kyc_status: string; owner_approved: boolean; active: boolean };

function kycBadge(status: string) {
  switch (status) {
    case 'approved': return { label: 'KYC verified', cls: 'badge-success' };
    case 'pending':  return { label: 'KYC pending',  cls: 'badge-warning' };
    case 'rejected': return { label: 'KYC rejected', cls: 'badge-danger' };
    default:         return { label: 'KYC not started', cls: 'badge-neutral' };
  }
}

export default function DriversScreen() {
  const { token } = useAuth();
  const { show } = useToast();
  const [drivers, setDrivers] = useState<Driver[]>([]);
  const [loading, setLoading] = useState(true);
  const [phone, setPhone] = useState('');
  const [name, setName] = useState('');
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!token) return;
    try {
      setDrivers((await api.myDrivers(token)) ?? []);
    } catch (e) {
      show(e instanceof Error ? e.message : 'Failed to load drivers', 'error');
    } finally {
      setLoading(false);
    }
  }, [token, show]);

  useEffect(() => { void load(); }, [load]);

  async function add() {
    if (phone.trim().length < 8 || !name.trim()) { show('Enter a name and valid phone', 'error'); return; }
    setAdding(true);
    try {
      const r = await api.addDriver(token!, phone.trim(), name.trim());
      show(r.alreadyAdded ? 'Driver already in your fleet' : 'Driver added — they can now complete KYC', 'success');
      setPhone(''); setName('');
      await load();
    } catch (e) {
      show(e instanceof Error ? e.message : 'Could not add driver', 'error');
    } finally { setAdding(false); }
  }

  async function vouch(d: Driver, approved: boolean) {
    setBusy(d.id);
    try {
      await api.approveDriver(token!, d.id, approved);
      show(approved ? 'Driver vouched' : 'Vouch revoked', 'success');
      await load();
    } catch (e) {
      show(e instanceof Error ? e.message : 'Action failed', 'error');
    } finally { setBusy(null); }
  }

  async function remove(d: Driver) {
    if (!window.confirm(`Remove ${d.name ?? 'this driver'} from your fleet?`)) return;
    setBusy(d.id);
    try {
      await api.removeDriver(token!, d.id);
      show('Driver removed from fleet', 'success');
      await load();
    } catch (e) {
      show(e instanceof Error ? e.message : 'Could not remove', 'error');
    } finally { setBusy(null); }
  }

  const activeCount = drivers.filter(d => d.active).length;

  return (
    <div className="p-4 sm:p-6 max-w-3xl mx-auto">
      <h1 className="text-2xl font-bold text-text">My Drivers</h1>
      <p className="text-sm text-sub mt-0.5 mb-4">{activeCount} active · {drivers.length} total</p>

      {/* Add driver */}
      <div className="card p-4 mb-5 space-y-3">
        <p className="text-xs text-muted font-semibold uppercase tracking-wider">Add a driver</p>
        <div className="grid sm:grid-cols-2 gap-3">
          <input className="input" value={name} onChange={e => setName(e.target.value)} placeholder="Driver name" />
          <input className="input" value={phone} onChange={e => setPhone(e.target.value)} placeholder="Phone (10-digit)" />
        </div>
        <button className="btn btn-sm btn-primary" disabled={adding} onClick={() => void add()}>{adding ? 'Adding…' : 'Add driver'}</button>
        <p className="text-xs text-muted leading-relaxed">
          They log into the driver app with this number, complete Aadhaar KYC, then need <b>your vouch</b> + <b>platform approval</b> to go live.
        </p>
      </div>

      {loading ? (
        <p className="text-sm text-sub">Loading…</p>
      ) : drivers.length === 0 ? (
        <p className="text-sm text-sub">No drivers yet — add your first rider above.</p>
      ) : (
        <div className="space-y-3">
          {drivers.map(d => {
            const k = kycBadge(d.kyc_status);
            return (
              <div key={d.id} className="card p-4">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="text-sm font-bold text-text">{d.name ?? 'Driver'}</p>
                    <p className="text-xs text-sub">{d.phone ?? '—'}</p>
                  </div>
                  <span className={d.active ? 'badge-success' : 'badge-neutral'}>{d.active ? 'Active' : 'Not live'}</span>
                </div>
                <div className="flex flex-wrap gap-2 mt-2">
                  <span className={k.cls}>{k.label}</span>
                  <span className={d.owner_approved ? 'badge-success' : 'badge-warning'}>{d.owner_approved ? 'You vouched ✓' : 'Awaiting your vouch'}</span>
                </div>
                <div className="flex gap-2 mt-3">
                  <button className={`btn btn-sm ${d.owner_approved ? 'btn-ghost' : 'btn-primary'}`} disabled={busy === d.id}
                    onClick={() => void vouch(d, !d.owner_approved)}>
                    {d.owner_approved ? 'Revoke vouch' : 'Vouch driver'}
                  </button>
                  <button className="btn btn-sm btn-danger" disabled={busy === d.id} onClick={() => void remove(d)}>Remove</button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
