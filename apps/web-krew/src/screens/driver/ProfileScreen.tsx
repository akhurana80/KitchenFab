import { useState, useEffect, useRef } from 'react';
import { api } from '../../api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../components/Toast';
import Avatar from '../../components/Avatar';
import type { DriverOnboardingApplication } from '../../types';

type Profile = {
  id: string;
  phone: string | null;
  email: string | null;
  name: string | null;
  first_name: string | null;
  last_name: string | null;
  avatar_url: string | null;
};

// ─── Helpers ──────────────────────────────────────────────────────────────────

function statusBadge(status: string): string {
  switch (status.toLowerCase()) {
    case 'approved':  return 'bg-success/15 text-success border-success/30';
    case 'pending':   return 'bg-warning/15 text-warning border-warning/30';
    case 'rejected':  return 'bg-primary/15 text-primary border-primary/30';
    default:          return 'bg-card text-sub border-border';
  }
}

function statusDot(status: string): string {
  switch (status.toLowerCase()) {
    case 'approved': return 'bg-success';
    case 'pending':  return 'bg-warning';
    case 'rejected': return 'bg-primary';
    default:         return 'bg-muted';
  }
}

function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1).replace(/_/g, ' ');
}

function displayName(profile: Profile | null): string {
  if (!profile) return 'Driver';
  if (profile.name) return profile.name;
  const parts = [profile.first_name, profile.last_name].filter(Boolean);
  if (parts.length) return parts.join(' ');
  return 'Driver';
}

// ─── Section / Row ────────────────────────────────────────────────────────────

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="bg-surface border border-border rounded-2xl overflow-hidden">
      <div className="px-5 py-3 border-b border-border">
        <p className="text-xs font-bold text-sub uppercase tracking-widest">{title}</p>
      </div>
      <div className="divide-y divide-border">{children}</div>
    </div>
  );
}

function DetailRow({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between px-5 py-3.5 gap-4">
      <span className="text-sm text-sub font-medium flex-shrink-0">{label}</span>
      <span className="text-sm text-text font-semibold text-right break-words min-w-0">{value}</span>
    </div>
  );
}

// ─── Aadhaar Doc Row ──────────────────────────────────────────────────────────

function DocRow({
  label,
  existingUrl,
  localFile,
  uploading,
  onFile,
}: {
  label: string;
  existingUrl: string | null;
  localFile: File | null;
  uploading: boolean;
  onFile: (f: File) => void;
}) {
  const previewUrl = localFile ? URL.createObjectURL(localFile) : existingUrl;

  return (
    <div className="flex items-center gap-3 px-5 py-3.5">
      {/* Thumbnail */}
      <div className="w-14 h-10 rounded-lg overflow-hidden bg-card border border-border flex-shrink-0 flex items-center justify-center">
        {previewUrl ? (
          <img src={previewUrl} alt={label} className="w-full h-full object-cover" />
        ) : (
          <span className="text-muted text-lg">?</span>
        )}
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-sm font-semibold text-text">Aadhaar {label}</p>
        <p className="text-xs text-muted mt-0.5">
          {localFile ? 'New image selected — tap Upload' : existingUrl ? 'Uploaded · Tap to replace' : 'Not uploaded · Tap to select'}
        </p>
      </div>
      <label className="flex-shrink-0 cursor-pointer">
        <input type="file" accept="image/*" className="sr-only" disabled={uploading} onChange={e => { const f = e.target.files?.[0]; if (f) onFile(f); e.target.value = ''; }} />
        <span className="text-xs font-semibold px-3 py-1.5 rounded-lg border border-border text-sub hover:border-muted hover:text-text transition-all">
          {uploading ? '…' : 'Select'}
        </span>
      </label>
    </div>
  );
}

// ─── Skeleton ─────────────────────────────────────────────────────────────────

function ProfileSkeleton() {
  return (
    <div className="max-w-lg mx-auto px-4 py-8 space-y-6">
      <div className="flex flex-col items-center gap-3">
        <div className="w-20 h-20 rounded-full animate-pulse bg-card" />
        <div className="h-6 w-40 animate-pulse bg-card rounded-lg" />
        <div className="h-5 w-20 animate-pulse bg-card rounded-full" />
      </div>
      {[1, 2, 3].map(i => (
        <div key={i} className="bg-surface border border-border rounded-2xl p-5 animate-pulse space-y-3">
          <div className="h-4 w-28 bg-card rounded-lg" />
          <div className="h-px bg-border" />
          <div className="space-y-3">
            <div className="h-10 bg-card rounded-xl" />
            <div className="h-10 bg-card rounded-xl" />
          </div>
        </div>
      ))}
      <div className="h-12 bg-card rounded-2xl animate-pulse" />
    </div>
  );
}

// ─── Main ─────────────────────────────────────────────────────────────────────

export default function ProfileScreen() {
  const { token, logout } = useAuth();
  const { show } = useToast();

  const [loading,          setLoading]          = useState(true);
  const [profile,          setProfile]          = useState<Profile | null>(null);
  const [onboarding,       setOnboarding]       = useState<DriverOnboardingApplication | null>(null);
  const [avatarUploading,  setAvatarUploading]  = useState(false);
  const avatarInputRef = useRef<HTMLInputElement>(null);

  // Aadhaar re-upload state
  const [frontFile,   setFrontFile]   = useState<File | null>(null);
  const [backFile,    setBackFile]    = useState<File | null>(null);
  const [docsUploading, setDocsUploading] = useState(false);

  async function handleAvatarChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file || !token) return;
    setAvatarUploading(true);
    const reader = new FileReader();
    reader.readAsDataURL(file);
    reader.onload = async () => {
      try {
        const asset = await api.createAzureBlobAsset(token, file.name, file.type, file.size, reader.result as string) as { url?: string };
        await api.updateProfile(token, { avatar_url: asset.url ?? null });
        setProfile(p => p ? { ...p, avatar_url: asset.url ?? null } : p);
        show('Avatar updated', 'success');
      } catch (err) { show(err instanceof Error ? err.message : 'Upload failed', 'error'); }
      finally { setAvatarUploading(false); }
    };
  }

  async function handleUploadDocs() {
    if (!token || (!frontFile && !backFile)) { show('Select at least one document to upload', 'error'); return; }
    setDocsUploading(true);
    try {
      let frontUrl: string | undefined;
      let backUrl: string | undefined;

      if (frontFile) {
        const reader = new FileReader();
        const base64 = await new Promise<string>((resolve, reject) => { reader.onload = () => resolve(reader.result as string); reader.onerror = reject; reader.readAsDataURL(frontFile); });
        const asset = await api.createAzureBlobAsset(token, frontFile.name, frontFile.type, frontFile.size, base64) as { url?: string };
        frontUrl = asset.url;
      }
      if (backFile) {
        const reader = new FileReader();
        const base64 = await new Promise<string>((resolve, reject) => { reader.onload = () => resolve(reader.result as string); reader.onerror = reject; reader.readAsDataURL(backFile); });
        const asset = await api.createAzureBlobAsset(token, backFile.name, backFile.type, backFile.size, base64) as { url?: string };
        backUrl = asset.url;
      }

      await api.updateAadhaarDocs(token, { aadhaarFrontUrl: frontUrl, aadhaarBackUrl: backUrl });
      const refreshed = await api.myDriverOnboarding(token);
      if (refreshed) setOnboarding(refreshed);
      setFrontFile(null);
      setBackFile(null);
      show('Documents uploaded — verification will complete within 24 hours.', 'success');
    } catch (err) { show(err instanceof Error ? err.message : 'Upload failed', 'error'); }
    finally { setDocsUploading(false); }
  }

  useEffect(() => {
    if (!token) return;
    setLoading(true);
    Promise.all([
      api.getProfile(token),
      api.myDriverOnboarding(token).catch(() => null),
    ])
      .then(([prof, app]) => { setProfile(prof); setOnboarding(app); })
      .catch(err => show(err instanceof Error ? err.message : 'Failed to load profile', 'error'))
      .finally(() => setLoading(false));
  }, [token, show]);

  if (loading) return <ProfileSkeleton />;

  const name           = displayName(profile);
  const approvalStatus = onboarding?.approval_status ?? 'not_submitted';

  return (
    <div className="max-w-lg mx-auto px-4 py-8 space-y-5">

      {/* ── Profile header ─────────────────────────────────────────────────── */}
      <div className="flex flex-col items-center gap-3 pb-2">
        <button onClick={() => avatarInputRef.current?.click()} className="relative group" title="Change avatar">
          <Avatar name={name} url={profile?.avatar_url ?? null} size={80} className="ring-4 ring-border" />
          <div className="absolute inset-0 rounded-full bg-black/50 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
            <span className="text-white text-xs font-bold">{avatarUploading ? '…' : '📷'}</span>
          </div>
        </button>
        <input ref={avatarInputRef} type="file" accept="image/*" className="hidden" onChange={handleAvatarChange} />
        <div className="text-center">
          <h1 className="text-xl font-black text-text tracking-tight leading-tight">{name}</h1>
          {profile?.phone && <p className="text-sm text-sub mt-0.5">{profile.phone}</p>}
        </div>
        <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border ${statusBadge(approvalStatus)}`}>
          <span className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${statusDot(approvalStatus)}`} />
          {onboarding ? capitalize(approvalStatus) : 'Not Submitted'}
        </span>
      </div>

      {/* ── Account details ────────────────────────────────────────────────── */}
      <Section title="Account">
        {profile?.name && <DetailRow label="Name" value={profile.name} />}
        {profile?.first_name && !profile.name && <DetailRow label="First Name" value={profile.first_name} />}
        {profile?.last_name  && !profile.name && <DetailRow label="Last Name"  value={profile.last_name}  />}
        {profile?.phone && <DetailRow label="Phone" value={profile.phone} />}
        {profile?.email && <DetailRow label="Email" value={profile.email} />}
        {!profile?.name && !profile?.phone && !profile?.email && (
          <div className="px-5 py-4 text-sm text-muted">No account details available.</div>
        )}
      </Section>

      {/* ── Onboarding summary ─────────────────────────────────────────────── */}
      {onboarding && (
        <Section title="Driver Application">
          <DetailRow label="Full Name" value={onboarding.full_name} />
          {onboarding.aadhaar_last4 && (
            <DetailRow label="Aadhaar" value={`**** ${onboarding.aadhaar_last4}`} />
          )}
          <DetailRow label="OCR Status" value={
            <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-xs font-bold border ${statusBadge(onboarding.ocr_status)}`}>
              {capitalize(onboarding.ocr_status)}
            </span>
          } />
          <DetailRow label="Selfie Status" value={
            <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-xs font-bold border ${statusBadge(onboarding.selfie_status)}`}>
              {capitalize(onboarding.selfie_status)}
            </span>
          } />
          <DetailRow label="Background Check" value={
            <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-xs font-bold border ${statusBadge(onboarding.background_check_status)}`}>
              {capitalize(onboarding.background_check_status)}
            </span>
          } />
          <DetailRow label="Approval" value={
            <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-xs font-bold border ${statusBadge(onboarding.approval_status)}`}>
              {capitalize(onboarding.approval_status)}
            </span>
          } />
          {onboarding.admin_note && (
            <div className="px-5 py-3.5">
              <p className="text-xs font-semibold text-sub uppercase tracking-wider mb-1">Admin Note</p>
              <p className="text-sm text-text">{onboarding.admin_note}</p>
            </div>
          )}
        </Section>
      )}

      {/* ── Aadhaar Documents ──────────────────────────────────────────────── */}
      {onboarding && (
        <div className="bg-surface border border-border rounded-2xl overflow-hidden">
          <div className="px-5 py-3 border-b border-border">
            <p className="text-xs font-bold text-sub uppercase tracking-widest">Aadhaar Documents</p>
          </div>
          <div className="divide-y divide-border">
            <DocRow
              label="Front"
              existingUrl={onboarding.aadhaar_front_url}
              localFile={frontFile}
              uploading={docsUploading}
              onFile={setFrontFile}
            />
            <DocRow
              label="Back"
              existingUrl={onboarding.aadhaar_back_url}
              localFile={backFile}
              uploading={docsUploading}
              onFile={setBackFile}
            />
          </div>
          {(frontFile || backFile) && (
            <div className="px-5 py-3 border-t border-border">
              <button
                onClick={handleUploadDocs}
                disabled={docsUploading}
                className="w-full py-2.5 rounded-xl text-sm font-bold text-white bg-primary hover:bg-primary/90 disabled:opacity-40 transition-all"
              >
                {docsUploading ? 'Uploading…' : 'Upload Documents'}
              </button>
            </div>
          )}
        </div>
      )}

      {/* ── Payment Details ─────────────────────────────────────────────────── */}
      {onboarding && (onboarding.bank_account_last4 || onboarding.upi_id) && (
        <Section title="Payment Details">
          {onboarding.bank_account_last4 && (
            <DetailRow label="Bank Account" value={`••••${onboarding.bank_account_last4}`} />
          )}
          {onboarding.upi_id && (
            <DetailRow label="UPI ID" value={onboarding.upi_id} />
          )}
        </Section>
      )}

      {/* ── Referral ────────────────────────────────────────────────────────── */}
      {onboarding?.referral_code && (
        <Section title="Referral">
          <DetailRow label="Your Referral Code" value={
            <span className="font-mono text-primary font-bold">{onboarding.referral_code}</span>
          } />
        </Section>
      )}

      {/* ── Logout ─────────────────────────────────────────────────────────── */}
      <button
        onClick={logout}
        className="w-full py-3.5 rounded-2xl text-sm font-bold text-white bg-primary hover:bg-primary/90 active:scale-[0.98] transition-all"
      >
        Log Out
      </button>

      <div className="h-4" />
    </div>
  );
}
