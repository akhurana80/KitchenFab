import { useState } from 'react';
import { api } from '../../api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../components/Toast';
import type { Role } from '../../types';

const ROLES: { key: Role; icon: string; label: string; desc: string; color: string }[] = [
  { key: 'restaurant',     icon: '🍳', label: 'Restaurant',   desc: 'Manage orders & menu',    color: '#FF9F0A' },
  { key: 'driver',         icon: '🛵', label: 'Driver',        desc: 'Accept & deliver orders', color: '#34C759' },
  { key: 'admin',          icon: '🛡️', label: 'Admin',         desc: 'Platform oversight',      color: '#0A84FF' },
  { key: 'super_admin',    icon: '⚡', label: 'Super Admin',   desc: 'Full platform control',   color: '#BF5AF2' },
  { key: 'delivery_admin', icon: '📍', label: 'Fleet Admin',   desc: 'Manage driver fleet',     color: '#FF6B35' },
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
    <div className="min-h-screen bg-bg flex items-center justify-center p-6">
      <div className="w-full max-w-md space-y-6">
        {/* Header */}
        <div className="text-center space-y-1">
          <div className="text-5xl">⚙️</div>
          <h1 className="text-3xl font-black text-text tracking-tight">KREW</h1>
          <p className="text-sub text-sm">Operations platform · Staff sign-in</p>
        </div>

        {/* Card */}
        <div className="bg-surface border border-border rounded-2xl p-6 space-y-5">
          {/* Role selector */}
          <div>
            <p className="text-xs text-muted font-semibold uppercase tracking-wider mb-3">I am a</p>
            <div className="grid grid-cols-2 gap-2">
              {ROLES.filter(r => ['restaurant', 'driver'].includes(r.key)).map(r => (
                <button key={r.key} onClick={() => setRole(r.key)}
                  className={`p-3 rounded-xl border text-left transition-all ${role === r.key ? 'border-current' : 'border-border hover:border-muted'}`}
                  style={role === r.key ? { borderColor: r.color, backgroundColor: r.color + '15' } : {}}>
                  <div className="text-xl mb-1">{r.icon}</div>
                  <div className="text-sm font-bold text-text" style={role === r.key ? { color: r.color } : {}}>{r.label}</div>
                  <div className="text-xs text-muted">{r.desc}</div>
                </button>
              ))}
            </div>
            <div className="flex gap-2 mt-2">
              {ROLES.filter(r => !['restaurant', 'driver'].includes(r.key)).map(r => (
                <button key={r.key} onClick={() => setRole(r.key)}
                  className={`flex-1 px-3 py-2 rounded-lg border text-xs font-semibold transition-all ${role === r.key ? '' : 'border-border text-muted hover:border-muted'}`}
                  style={role === r.key ? { borderColor: r.color, backgroundColor: r.color + '15', color: r.color } : {}}>
                  {r.icon} {r.label}
                </button>
              ))}
            </div>
            {/* Selected role banner */}
            <div className="mt-3 px-3 py-2 rounded-lg border-l-4 bg-card text-sm" style={{ borderLeftColor: meta.color }}>
              <span style={{ color: meta.color }}>{meta.icon}  Signing in as <strong>{meta.label}</strong> · {meta.desc}</span>
            </div>
          </div>

          {/* Phone */}
          {step === 'phone' && (
            <div className="space-y-3">
              <p className="text-xs text-muted font-semibold uppercase tracking-wider">Phone number</p>
              <div className="flex gap-2">
                <div className="bg-card border border-border rounded-lg px-3 py-3 text-sm font-semibold text-text">🇮🇳 +91</div>
                <input
                  type="tel"
                  value={phone}
                  onChange={e => setPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
                  onKeyDown={e => e.key === 'Enter' && sendOtp()}
                  placeholder="10-digit mobile number"
                  className="flex-1 bg-card border border-border rounded-lg px-4 py-3 text-text text-base focus:border-primary outline-none"
                  autoFocus
                />
              </div>
              <button onClick={sendOtp} disabled={phoneClean.length < 10 || loading}
                className="w-full py-3 rounded-xl font-bold text-white transition-opacity disabled:opacity-40"
                style={{ backgroundColor: meta.color }}>
                {loading ? 'Sending…' : 'Send OTP →'}
              </button>
            </div>
          )}

          {/* OTP */}
          {step === 'otp' && (
            <div className="space-y-3">
              <p className="text-xs text-muted font-semibold uppercase tracking-wider">OTP · sent to +91 {phone}</p>
              {devCode && (
                <div className="flex items-center gap-3 bg-[#1a1000] border border-amber rounded-lg px-4 py-3">
                  <span className="text-xs font-bold text-amber uppercase tracking-wider">Dev OTP</span>
                  <span className="text-2xl font-black text-yellow-400 tracking-[0.4em]">{devCode}</span>
                </div>
              )}
              <input
                type="number"
                value={otp}
                onChange={e => setOtp(e.target.value.slice(0, 6))}
                onKeyDown={e => e.key === 'Enter' && verifyOtp()}
                placeholder="6-digit code"
                className="w-full bg-card border border-primary rounded-lg px-4 py-4 text-text text-2xl font-black text-center tracking-[0.5em] focus:outline-none"
                autoFocus
              />
              <button onClick={verifyOtp} disabled={otp.length < 6 || loading}
                className="w-full py-3 rounded-xl font-bold text-white transition-opacity disabled:opacity-40"
                style={{ backgroundColor: meta.color }}>
                {loading ? 'Verifying…' : 'Verify & Sign In'}
              </button>
              <button onClick={() => { setStep('phone'); setOtp(''); setDevCode(null); }} className="w-full text-sm text-muted hover:text-sub py-1">
                ← Change number
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
