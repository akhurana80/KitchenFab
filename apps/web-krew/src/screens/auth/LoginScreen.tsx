import { useState } from 'react';
import { api } from '../../api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../components/Toast';
import {
  ChefHat, Bike, ShieldCheck, Zap, MapPin, Settings, ArrowRight, ArrowLeft,
  Spinner, Check, type IconProps,
} from '../../components/icons';
import type { Role } from '../../types';

const ROLES: { key: Role; icon: React.ComponentType<IconProps>; label: string; desc: string; color: string }[] = [
  { key: 'restaurant',     icon: ChefHat,     label: 'Restaurant',  desc: 'Manage orders & menu',    color: '#FF9F0A' },
  { key: 'driver',         icon: Bike,        label: 'Driver',      desc: 'Accept & deliver orders', color: '#34C759' },
  { key: 'admin',          icon: ShieldCheck, label: 'Admin',       desc: 'Platform oversight',      color: '#0A84FF' },
  { key: 'super_admin',    icon: Zap,         label: 'Super Admin', desc: 'Full platform control',   color: '#BF5AF2' },
  { key: 'delivery_admin', icon: MapPin,      label: 'Fleet Admin', desc: 'Manage driver fleet',     color: '#FF6B35' },
];

export default function LoginScreen() {
  const { login } = useAuth();
  const { show } = useToast();
  const [role,     setRole]     = useState<Role>('restaurant');
  const [phone,    setPhone]    = useState('');
  const [otp,      setOtp]      = useState('');
  const [devCode,  setDevCode]  = useState<string | null>(null);
  const [step,     setStep]     = useState<'phone' | 'otp'>('phone');
  const [loading,  setLoading]  = useState(false);

  const phoneClean = phone.replace(/\D/g, '');
  const meta = ROLES.find(r => r.key === role)!;
  const MetaIcon = meta.icon;

  async function sendOtp() {
    if (phoneClean.length < 10) { show('Enter a valid 10-digit number', 'error'); return; }
    setLoading(true);
    try {
      const res = await api.requestOtp(phoneClean);
      if (res.devCode) setDevCode(res.devCode);
      setStep('otp');
      show('OTP sent!', 'success');
    } catch (e) {
      show(e instanceof Error ? e.message : 'Failed to send OTP', 'error');
    } finally { setLoading(false); }
  }

  async function verifyOtp() {
    if (otp.length < 6) { show('Enter the 6-digit OTP', 'error'); return; }
    setLoading(true);
    try {
      const res = await api.verifyOtp(phoneClean, otp, role);
      const userRole = res.user?.role as Role | undefined;
      if (userRole && userRole !== role) {
        show('Incorrect role selected. Please select the correct role and try again.', 'error');
        setOtp('');
        setStep('phone');
        return;
      }
      login(res.token, res.refreshToken);
    } catch (e) {
      show(e instanceof Error ? e.message : 'Invalid OTP', 'error');
    } finally { setLoading(false); }
  }

  return (
    <div className="min-h-screen bg-bg flex items-center justify-center p-6 animate-page-in">
      <div className="w-full max-w-md space-y-6">
        {/* Header */}
        <div className="text-center space-y-2">
          <div className="icon-chip w-14 h-14 rounded-2xl bg-primary/15 text-primary mx-auto">
            <Settings size={28} />
          </div>
          <h1 className="text-3xl font-black text-text tracking-tight">KREW</h1>
          <p className="text-sub text-sm">Operations platform · Staff sign-in</p>
        </div>

        {/* Card */}
        <div className="card p-6 space-y-5">
          {/* Role selector */}
          <div>
            <p className="text-xs text-muted font-semibold uppercase tracking-wider mb-3">I am a</p>
            <div className="grid grid-cols-2 gap-2">
              {ROLES.filter(r => ['restaurant', 'driver'].includes(r.key)).map(r => {
                const RoleIcon = r.icon;
                const selected = role === r.key;
                return (
                  <button
                    key={r.key}
                    onClick={() => setRole(r.key)}
                    className={`p-3 rounded-xl border text-left transition-all duration-200 hover:-translate-y-0.5 hover:shadow-lift ${
                      selected ? 'border-current' : 'border-border hover:border-muted'
                    }`}
                    style={selected
                      ? { borderColor: r.color, backgroundColor: r.color + '15', boxShadow: `0 0 0 1px ${r.color}55, 0 4px 20px -6px ${r.color}66` }
                      : {}}
                  >
                    <span
                      className="icon-chip w-8 h-8 rounded-lg mb-1.5"
                      style={{ backgroundColor: r.color + '22', color: r.color }}
                    >
                      <RoleIcon size={16} />
                    </span>
                    <div className="text-sm font-bold text-text" style={selected ? { color: r.color } : {}}>{r.label}</div>
                    <div className="text-xs text-muted">{r.desc}</div>
                  </button>
                );
              })}
            </div>
            <div className="flex gap-2 mt-2">
              {ROLES.filter(r => !['restaurant', 'driver'].includes(r.key)).map(r => {
                const RoleIcon = r.icon;
                const selected = role === r.key;
                return (
                  <button
                    key={r.key}
                    onClick={() => setRole(r.key)}
                    className={`flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border text-xs font-semibold transition-all duration-200 hover:-translate-y-0.5 ${
                      selected ? '' : 'border-border text-muted hover:border-muted'
                    }`}
                    style={selected
                      ? { borderColor: r.color, backgroundColor: r.color + '15', color: r.color, boxShadow: `0 0 0 1px ${r.color}55` }
                      : {}}
                  >
                    <RoleIcon size={13} />
                    {r.label}
                  </button>
                );
              })}
            </div>
            {/* Selected role banner */}
            <div className="mt-3 px-3 py-2 rounded-lg border-l-4 bg-card text-sm flex items-center gap-2" style={{ borderLeftColor: meta.color }}>
              <MetaIcon size={15} style={{ color: meta.color }} />
              <span style={{ color: meta.color }}>
                Signing in as <strong>{meta.label}</strong> · {meta.desc}
              </span>
            </div>
          </div>

          {/* Phone */}
          {step === 'phone' && (
            <div className="space-y-3">
              <p className="text-xs text-muted font-semibold uppercase tracking-wider">Phone number</p>
              <div className="flex gap-2">
                <div className="bg-card border border-border rounded-xl px-3 flex items-center text-sm font-semibold text-text whitespace-nowrap">
                  🇮🇳 +91
                </div>
                <input
                  type="tel"
                  value={phone}
                  onChange={e => setPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
                  onKeyDown={e => e.key === 'Enter' && sendOtp()}
                  placeholder="10-digit mobile number"
                  className="input flex-1 !text-base tabular-nums"
                  autoFocus
                />
              </div>
              <button
                onClick={sendOtp}
                disabled={phoneClean.length < 10 || loading}
                className="btn btn-lg w-full font-bold text-white"
                style={{ backgroundColor: meta.color }}
              >
                {loading ? (
                  <>
                    <Spinner size={18} />
                    <span>Sending…</span>
                  </>
                ) : (
                  <>
                    <span>Send OTP</span>
                    <ArrowRight size={18} />
                  </>
                )}
              </button>
            </div>
          )}

          {/* OTP */}
          {step === 'otp' && (
            <div className="space-y-3">
              <p className="text-xs text-muted font-semibold uppercase tracking-wider tabular-nums">OTP · sent to +91 {phone}</p>
              {devCode && (
                <div className="flex items-center justify-between gap-3 bg-warning/10 border border-warning/30 rounded-xl px-4 py-3">
                  <span className="badge-warning">Dev OTP</span>
                  <span className="text-2xl font-black text-warning tracking-[0.4em] tabular-nums">{devCode}</span>
                </div>
              )}
              <input
                type="number"
                value={otp}
                onChange={e => setOtp(e.target.value.slice(0, 6))}
                onKeyDown={e => e.key === 'Enter' && verifyOtp()}
                placeholder="6-digit code"
                className="input !py-4 !text-2xl font-black text-center tracking-[0.5em] tabular-nums"
                autoFocus
              />
              <button
                onClick={verifyOtp}
                disabled={otp.length < 6 || loading}
                className="btn btn-lg w-full font-bold text-white"
                style={{ backgroundColor: meta.color }}
              >
                {loading ? (
                  <>
                    <Spinner size={18} />
                    <span>Verifying…</span>
                  </>
                ) : (
                  <>
                    <Check size={18} />
                    <span>Verify & Sign In</span>
                  </>
                )}
              </button>
              <button
                onClick={() => { setStep('phone'); setOtp(''); setDevCode(null); }}
                className="btn-ghost btn-sm w-full"
              >
                <ArrowLeft size={14} />
                Change number
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
