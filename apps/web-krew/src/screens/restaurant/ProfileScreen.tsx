import { useState, useEffect, useRef } from 'react';
import { api } from '../../api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../components/Toast';
import Avatar from '../../components/Avatar';
import { fmt } from '../../utils/format';
import { Store, Camera, Receipt, TrendingUp, Wallet, LogOut } from '../../components/icons';
import { LegalPoliciesCard } from '../../components/LegalModal';
import TableQRCodes from '../../components/TableQRCodes';

// ─── Types ────────────────────────────────────────────────────────────────────

type Restaurant = {
  id: string;
  name: string;
  address?: string;
  contact_name?: string | null;
  contact_phone?: string | null;
  cuisine_type?: string | null;
  fssai_license?: string | null;
  gst_number?: string | null;
  bank_name?: string | null;
  ifsc_code?: string | null;
  bank_account_number?: string | null;
  bank_account_last4?: string | null;
  approval_status: string;
  onboarding_status: string;
  is_active: boolean;
};

type Profile = {
  id: string;
  phone: string | null;
  email: string | null;
  name: string | null;
  first_name: string | null;
  last_name: string | null;
  avatar_url: string | null;
};

type Earnings = {
  orders: string;
  gross_paise: string;
  estimated_payout_paise: string;
};

type OnboardForm = {
  name: string;
  address: string;
  contactName: string;
  contactPhone: string;
  cuisineType: string;
  fssaiLicense: string;
  gstNumber: string;
  bankName: string;
  ifscCode: string;
  bankAccountNumber: string;
};

const EMPTY_ONBOARD: OnboardForm = {
  name: '',
  address: '',
  contactName: '',
  contactPhone: '',
  cuisineType: '',
  fssaiLicense: '',
  gstNumber: '',
  bankName: '',
  ifscCode: '',
  bankAccountNumber: '',
};

// ─── Helpers ──────────────────────────────────────────────────────────────────

function statusBadgeClass(status: string): string {
  switch (status) {
    case 'approved':
      return 'badge-success';
    case 'pending':
      return 'badge-warning';
    case 'rejected':
      return 'badge-danger';
    default:
      return 'badge-neutral';
  }
}

function statusDotClass(status: string): string {
  switch (status) {
    case 'approved':
      return 'bg-success';
    case 'pending':
      return 'bg-warning';
    case 'rejected':
      return 'bg-primary';
    default:
      return 'bg-sub';
  }
}

function statusLabel(status: string): string {
  return status.charAt(0).toUpperCase() + status.slice(1);
}

function StatusBadge({ status, suffix }: { status: string; suffix?: string }) {
  return (
    <span className={statusBadgeClass(status)}>
      <span className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${statusDotClass(status)}`} />
      {statusLabel(status)}
      {suffix ? ` ${suffix}` : ''}
    </span>
  );
}

// ─── Field component ──────────────────────────────────────────────────────────

function Field({
  label,
  value,
  placeholder,
  onChange,
  optional,
}: {
  label: string;
  value: string;
  placeholder?: string;
  onChange: (v: string) => void;
  optional?: boolean;
}) {
  return (
    <div>
      <label className="block text-xs font-semibold text-sub uppercase tracking-wider mb-1.5">
        {label}
        {optional && <span className="ml-1 text-muted normal-case tracking-normal font-normal">(optional)</span>}
        {!optional && <span className="text-primary ml-0.5">*</span>}
      </label>
      <input
        type="text"
        value={value}
        onChange={e => onChange(e.target.value)}
        placeholder={placeholder}
        className="input"
      />
    </div>
  );
}

// ─── Onboarding Form ──────────────────────────────────────────────────────────

function OnboardingForm({ token, onSuccess, initial, onCancel }: {
  token: string;
  onSuccess: () => void;
  /** When present, the form edits the existing profile instead of registering. */
  initial?: Restaurant;
  onCancel?: () => void;
}) {
  const { show } = useToast();
  const editMode = !!initial;
  const [form, setForm] = useState<OnboardForm>(
    initial ? {
      name: initial.name ?? '',
      address: initial.address ?? '',
      contactName: initial.contact_name ?? '',
      contactPhone: (initial.contact_phone ?? '').replace(/\D/g, ''),
      cuisineType: initial.cuisine_type ?? '',
      fssaiLicense: initial.fssai_license ?? '',
      gstNumber: initial.gst_number ?? '',
      bankName: initial.bank_name ?? '',
      ifscCode: initial.ifsc_code ?? '',
      bankAccountNumber: initial.bank_account_number ?? '',
    } : EMPTY_ONBOARD
  );
  const [submitting, setSubmitting] = useState(false);

  function set<K extends keyof OnboardForm>(key: K, val: string) {
    setForm(prev => ({ ...prev, [key]: val }));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!form.name.trim())        { show('Restaurant name is required', 'error'); return; }
    if (!form.address.trim())     { show('Address is required', 'error'); return; }
    if (!form.contactName.trim()) { show('Contact name is required', 'error'); return; }
    const phoneDigits = form.contactPhone.replace(/\D/g, '');
    if (!phoneDigits)              { show('Contact phone is required', 'error'); return; }
    if (phoneDigits.length !== 10) { show('Enter a valid 10-digit phone number', 'error'); return; }
    if (!form.cuisineType.trim()) { show('Cuisine type is required', 'error'); return; }
    if (form.fssaiLicense.trim() && form.fssaiLicense.trim().length !== 14) {
      show('FSSAI license must be 14 digits', 'error'); return;
    }
    if (form.gstNumber.trim() && form.gstNumber.trim().length !== 15) {
      show('GST number must be 15 characters', 'error'); return;
    }
    const ifsc = form.ifscCode.trim().toUpperCase();
    if (ifsc && !/^[A-Z]{4}0[A-Z0-9]{6}$/.test(ifsc)) {
      show('Enter a valid IFSC code (e.g. HDFC0001234)', 'error'); return;
    }
    const acct = form.bankAccountNumber.replace(/\D/g, '');
    if (form.bankAccountNumber.trim() && !/^\d{9,18}$/.test(acct)) {
      show('Account number must be 9-18 digits', 'error'); return;
    }

    setSubmitting(true);
    try {
      if (editMode) {
        await api.updateRestaurantProfile(token, {
          name: form.name.trim(),
          address: form.address.trim(),
          contactName: form.contactName.trim(),
          contactPhone: phoneDigits,
          cuisineType: form.cuisineType.trim(),
          fssaiLicense: form.fssaiLicense.trim() || null,
          gstNumber: form.gstNumber.trim() || null,
          bankName: form.bankName.trim() || null,
          ifscCode: ifsc || null,
          bankAccountNumber: acct || null,
        });
        show('Profile updated!', 'success');
      } else {
        await api.onboardRestaurant(token, {
          name: form.name.trim(),
          address: form.address.trim(),
          contactName: form.contactName.trim(),
          contactPhone: phoneDigits,
          cuisineType: form.cuisineType.trim(),
          ...(form.fssaiLicense.trim() ? { fssaiLicense: form.fssaiLicense.trim() } : {}),
          ...(form.gstNumber.trim() ? { gstNumber: form.gstNumber.trim() } : {}),
          ...(form.bankName.trim() ? { bankName: form.bankName.trim() } : {}),
          ...(ifsc ? { ifscCode: ifsc } : {}),
          ...(acct ? { bankAccountNumber: acct } : {}),
        });
        show('Restaurant submitted for review!', 'success');
      }
      onSuccess();
    } catch (err) {
      show(err instanceof Error ? err.message : editMode ? 'Failed to update profile' : 'Failed to submit onboarding', 'error');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="max-w-lg mx-auto px-4 py-8 animate-page-in">
      {/* Header */}
      <div className="mb-8 text-center">
        <span className="icon-chip w-16 h-16 rounded-2xl bg-primary/15 text-primary mx-auto mb-4">
          <Store size={30} />
        </span>
        <h1 className="text-2xl font-black text-text tracking-tight">{editMode ? 'Edit restaurant profile' : 'Set up your restaurant'}</h1>
        <p className="text-sub text-sm mt-2">{editMode ? 'Update your business and bank details.' : 'Fill in your restaurant details to start accepting orders.'}</p>
      </div>

      {/* Form */}
      <form onSubmit={handleSubmit} className="space-y-4">
        {/* Restaurant name */}
        <Field
          label="Restaurant Name"
          value={form.name}
          placeholder="e.g. Spice Garden"
          onChange={v => set('name', v)}
        />

        {/* Address */}
        <div>
          <label className="block text-xs font-semibold text-sub uppercase tracking-wider mb-1.5">
            Address <span className="text-primary">*</span>
          </label>
          <textarea
            value={form.address}
            onChange={e => set('address', e.target.value)}
            placeholder="Full restaurant address"
            rows={2}
            className="input resize-none"
          />
        </div>

        {/* Contact name */}
        <Field
          label="Contact Name"
          value={form.contactName}
          placeholder="Owner or manager name"
          onChange={v => set('contactName', v)}
        />

        {/* Contact phone */}
        <Field
          label="Contact Phone"
          value={form.contactPhone}
          placeholder="10-digit mobile number"
          onChange={v => set('contactPhone', v)}
        />

        {/* Cuisine type */}
        <Field
          label="Cuisine Type"
          value={form.cuisineType}
          placeholder="e.g. North Indian, Chinese, Multi-cuisine"
          onChange={v => set('cuisineType', v)}
        />

        {/* Divider: optional fields */}
        <div className="flex items-center gap-3 pt-2">
          <div className="h-px flex-1 bg-border" />
          <span className="text-xs text-muted font-medium">Optional details</span>
          <div className="h-px flex-1 bg-border" />
        </div>

        {/* FSSAI */}
        <Field
          label="FSSAI License"
          value={form.fssaiLicense}
          placeholder="FSSAI license number"
          onChange={v => set('fssaiLicense', v)}
          optional
        />

        {/* GST */}
        <Field
          label="GST Number"
          value={form.gstNumber}
          placeholder="GST registration number"
          onChange={v => set('gstNumber', v)}
          optional
        />

        {/* Bank details */}
        <Field
          label="Bank Name"
          value={form.bankName}
          placeholder="e.g. HDFC Bank"
          onChange={v => set('bankName', v)}
          optional
        />
        <Field
          label="IFSC Code"
          value={form.ifscCode}
          placeholder="e.g. HDFC0001234"
          onChange={v => set('ifscCode', v.toUpperCase())}
          optional
        />
        <Field
          label="Bank Account Number"
          value={form.bankAccountNumber}
          placeholder="9-18 digit account number"
          onChange={v => set('bankAccountNumber', v.replace(/\D/g, ''))}
          optional
        />

        {/* Submit */}
        <button
          type="submit"
          disabled={submitting}
          className="btn-primary btn-lg w-full mt-2"
        >
          {submitting ? 'Saving…' : editMode ? 'Save Changes' : 'Submit for Review'}
        </button>
        {editMode && onCancel && (
          <button type="button" onClick={onCancel} className="btn-secondary btn-lg w-full">
            Cancel
          </button>
        )}
      </form>
    </div>
  );
}

// ─── Loading Skeleton ─────────────────────────────────────────────────────────

function ProfileSkeleton() {
  return (
    <div className="max-w-lg mx-auto px-4 py-8 space-y-6">
      {/* Header */}
      <div className="flex flex-col items-center gap-3">
        <div className="w-20 h-20 rounded-full animate-pulse bg-card" />
        <div className="h-6 w-40 animate-pulse bg-card rounded-lg" />
        <div className="h-5 w-20 animate-pulse bg-card rounded-full" />
      </div>

      {/* Toggle card */}
      <div className="card p-5 animate-pulse">
        <div className="flex items-center justify-between">
          <div className="space-y-2">
            <div className="h-5 w-24 bg-card rounded-lg" />
            <div className="h-4 w-40 bg-card rounded-lg" />
          </div>
          <div className="h-8 w-16 bg-card rounded-full" />
        </div>
      </div>

      {/* Earnings card */}
      <div className="card p-5 animate-pulse">
        <div className="h-4 w-24 bg-card rounded-lg mb-4" />
        <div className="grid grid-cols-3 gap-4">
          {[1, 2, 3].map(i => (
            <div key={i} className="space-y-2">
              <div className="h-6 w-12 bg-card rounded-lg mx-auto" />
              <div className="h-3 w-16 bg-card rounded-lg mx-auto" />
            </div>
          ))}
        </div>
      </div>

      {/* Detail sections */}
      {[1, 2].map(i => (
        <div key={i} className="card p-5 animate-pulse space-y-3">
          <div className="h-4 w-28 bg-card rounded-lg" />
          <div className="h-px bg-border" />
          <div className="space-y-3">
            <div className="h-10 bg-card rounded-xl" />
            <div className="h-10 bg-card rounded-xl" />
          </div>
        </div>
      ))}

      {/* Logout button */}
      <div className="h-12 bg-card rounded-2xl animate-pulse" />
    </div>
  );
}

// ─── Section wrapper ──────────────────────────────────────────────────────────

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="card overflow-hidden">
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

// ─── Main ProfileScreen ───────────────────────────────────────────────────────

export default function ProfileScreen() {
  const { token, logout } = useAuth();
  const { show } = useToast();

  const [loading, setLoading] = useState(true);
  const [restaurant, setRestaurant] = useState<Restaurant | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [earnings, setEarnings] = useState<Earnings | null>(null);
  const [toggling, setToggling] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const [editingProfile, setEditingProfile] = useState(false);
  const [avatarUploading, setAvatarUploading] = useState(false);
  const avatarInputRef = useRef<HTMLInputElement>(null);

  async function handleAvatarChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file || !token) return;
    setAvatarUploading(true);
    try {
      const reader = new FileReader();
      reader.readAsDataURL(file);
      reader.onload = async () => {
        try {
          const asset = await api.createAzureBlobAsset(token, file.name, file.type, file.size, reader.result as string) as { url?: string };
          await api.updateProfile(token, { avatar_url: asset.url ?? null });
          setProfile(p => p ? { ...p, avatar_url: asset.url ?? null } : p);
          show('Avatar updated', 'success');
        } catch (err) {
          show(err instanceof Error ? err.message : 'Upload failed', 'error');
        } finally { setAvatarUploading(false); }
      };
    } catch { setAvatarUploading(false); }
  }

  // ── Load data ──────────────────────────────────────────────────────────────

  useEffect(() => {
    if (!token) return;
    setLoading(true);

    Promise.all([
      api.myRestaurants(token),
      api.getProfile(token),
    ])
      .then(async ([restaurants, prof]) => {
        setProfile(prof);

        if (!restaurants || restaurants.length === 0) {
          setRestaurant(null);
          setLoading(false);
          return;
        }

        const r = restaurants[0];
        setRestaurant(r as Restaurant);

        // Load earnings in parallel (non-blocking if it fails)
        api.restaurantEarnings(token, r.id)
          .then(e => setEarnings(e))
          .catch(() => {/* earnings are optional */});

        setLoading(false);
      })
      .catch(err => {
        show(err instanceof Error ? err.message : 'Failed to load profile', 'error');
        setLoading(false);
      });
  }, [token, refreshKey]);

  // ── Toggle open/closed ─────────────────────────────────────────────────────

  async function handleToggle() {
    if (!token || !restaurant || toggling) return;
    const newActive = !restaurant.is_active;
    // Optimistic
    setRestaurant(prev => prev ? { ...prev, is_active: newActive } : prev);
    setToggling(true);
    try {
      await api.toggleRestaurantActive(token, newActive);
      show(newActive ? 'Restaurant is now Open' : 'Restaurant is now Closed', 'success');
    } catch (err) {
      // Revert
      setRestaurant(prev => prev ? { ...prev, is_active: !newActive } : prev);
      show(err instanceof Error ? err.message : 'Failed to update status', 'error');
    } finally {
      setToggling(false);
    }
  }

  // ── Loading ────────────────────────────────────────────────────────────────

  if (loading) {
    return <ProfileSkeleton />;
  }

  // ── No restaurant: show onboarding form ───────────────────────────────────

  if (!restaurant) {
    return (
      <OnboardingForm
        token={token!}
        onSuccess={() => setRefreshKey(k => k + 1)}
      />
    );
  }

  // ── Edit profile mode ───────────────────────────────────────────────────────

  if (editingProfile) {
    return (
      <OnboardingForm
        token={token!}
        initial={restaurant}
        onCancel={() => setEditingProfile(false)}
        onSuccess={() => { setEditingProfile(false); setRefreshKey(k => k + 1); }}
      />
    );
  }

  // ── Full profile ───────────────────────────────────────────────────────────

  const isOpen = restaurant.is_active;
  const totalOrders = earnings ? parseInt(earnings.orders, 10) : null;
  const grossRevenue = earnings ? parseInt(earnings.gross_paise, 10) : null;
  const estimatedPayout = earnings ? parseInt(earnings.estimated_payout_paise, 10) : null;

  return (
    <div className="max-w-lg mx-auto px-4 py-8 space-y-5 animate-page-in">

      {/* ── Profile header ────────────────────────────────────────────────── */}
      <div className="flex flex-col items-center gap-3 pb-2">
        <button onClick={() => avatarInputRef.current?.click()} className="relative group rounded-full" title="Change avatar">
          <Avatar name={restaurant.name} url={profile?.avatar_url ?? null} size={80} className="ring-4 ring-border" />
          <div className="absolute inset-0 rounded-full bg-black/50 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
            {avatarUploading
              ? <span className="text-white text-xs font-bold">…</span>
              : <Camera size={20} className="text-white" />}
          </div>
        </button>
        <input ref={avatarInputRef} type="file" accept="image/*" className="hidden" onChange={handleAvatarChange} />
        <div className="text-center">
          <h1 className="text-xl font-black text-text tracking-tight leading-tight">
            {restaurant.name}
          </h1>
          {restaurant.address && (
            <p className="text-xs text-sub mt-1 max-w-xs mx-auto">📍 {restaurant.address}</p>
          )}
        </div>
        {/* Status badges */}
        <div className="flex items-center gap-2 flex-wrap justify-center">
          <StatusBadge status={restaurant.approval_status} />
          <StatusBadge status={restaurant.onboarding_status} suffix="(onboarding)" />
        </div>
      </div>

      {/* ── Open / Closed toggle ──────────────────────────────────────────── */}
      <div
        className={`card p-5 transition-colors ${
          isOpen ? '!border-success/40' : '!border-primary/30'
        }`}
      >
        <div className="flex items-center justify-between gap-4">
          <div>
            <p className={`text-lg font-black tracking-tight ${isOpen ? 'text-success' : 'text-primary'}`}>
              {isOpen ? 'Open' : 'Closed'}
            </p>
            <p className="text-xs text-sub mt-0.5">
              {isOpen
                ? 'Your restaurant is accepting orders'
                : 'You are not accepting orders right now'}
            </p>
          </div>

          {/* Big toggle switch */}
          <button
            onClick={handleToggle}
            disabled={toggling}
            role="switch"
            aria-checked={isOpen}
            aria-label={isOpen ? 'Close restaurant' : 'Open restaurant'}
            className={`relative inline-flex h-9 w-16 flex-shrink-0 items-center rounded-full transition-colors duration-200 focus-visible:ring-2 focus-visible:ring-info/70 focus-visible:ring-offset-2 focus-visible:ring-offset-bg disabled:opacity-50 ${
              isOpen
                ? 'bg-success shadow-[0_2px_10px_-2px_rgba(52,199,89,0.55)]'
                : 'bg-primary/70 shadow-[0_2px_10px_-2px_rgba(226,55,68,0.45)]'
            }`}
          >
            <span
              className={`inline-block h-7 w-7 transform rounded-full bg-white shadow-md transition-transform duration-200 ${
                isOpen ? 'translate-x-8' : 'translate-x-1'
              }`}
            />
          </button>
        </div>
      </div>

      {/* ── Earnings card ─────────────────────────────────────────────────── */}
      <div className="card overflow-hidden">
        <div className="px-5 py-3 border-b border-border">
          <p className="text-xs font-bold text-sub uppercase tracking-widest">Earnings</p>
        </div>
        <div className="grid grid-cols-3 divide-x divide-border">
          {/* Total orders */}
          <div className="flex flex-col items-center justify-center py-5 px-3 gap-2">
            <span className="icon-chip w-9 h-9 bg-info/15 text-info">
              <Receipt size={18} />
            </span>
            <span className="text-2xl font-black text-text leading-none tabular-nums">
              {totalOrders !== null ? totalOrders : '—'}
            </span>
            <span className="text-xs text-sub text-center leading-tight">Total Orders</span>
          </div>

          {/* Gross revenue */}
          <div className="flex flex-col items-center justify-center py-5 px-3 gap-2">
            <span className="icon-chip w-9 h-9 bg-warning/15 text-warning">
              <TrendingUp size={18} />
            </span>
            <span className="text-xl font-black text-warning leading-none tabular-nums">
              {grossRevenue !== null ? fmt(grossRevenue) : '—'}
            </span>
            <span className="text-xs text-sub text-center leading-tight">Gross Revenue</span>
          </div>

          {/* Estimated payout */}
          <div className="flex flex-col items-center justify-center py-5 px-3 gap-2">
            <span className="icon-chip w-9 h-9 bg-success/15 text-success">
              <Wallet size={18} />
            </span>
            <span className="text-xl font-black text-success leading-none tabular-nums">
              {estimatedPayout !== null ? fmt(estimatedPayout) : '—'}
            </span>
            <span className="text-xs text-sub text-center leading-tight">Est. Payout</span>
          </div>
        </div>
      </div>

      {/* ── Restaurant details ─────────────────────────────────────────────── */}
      <Section title="Restaurant Details">
        <DetailRow label="Name" value={restaurant.name} />
        {restaurant.address && (
          <DetailRow label="Address" value={restaurant.address} />
        )}
        <DetailRow label="Contact" value={restaurant.contact_phone ? `+91 ${restaurant.contact_phone}` : '—'} />
        <DetailRow label="Cuisine" value={restaurant.cuisine_type || '—'} />
        <DetailRow label="FSSAI License" value={restaurant.fssai_license || '—'} />
        <DetailRow label="GST Number" value={restaurant.gst_number || '—'} />
        <DetailRow
          label="Approval"
          value={<StatusBadge status={restaurant.approval_status} />}
        />
        <DetailRow
          label="Status"
          value={
            <span className={`text-sm font-bold ${isOpen ? 'text-success' : 'text-primary'}`}>
              {isOpen ? 'Open' : 'Closed'}
            </span>
          }
        />
      </Section>

      {/* ── Bank details ───────────────────────────────────────────────────── */}
      <Section title="Bank Details">
        <DetailRow label="Bank Name" value={restaurant.bank_name || '—'} />
        <DetailRow label="IFSC Code" value={restaurant.ifsc_code || '—'} />
        <DetailRow label="Account Number" value={restaurant.bank_account_last4 ? `•••• ${restaurant.bank_account_last4}` : '—'} />
      </Section>

      {/* ── Edit profile ───────────────────────────────────────────────────── */}
      <button onClick={() => setEditingProfile(true)} className="btn-secondary btn-lg w-full no-print">
        ✏️ Edit Restaurant Details
      </button>

      {/* ── Account section ───────────────────────────────────────────────── */}
      <Section title="Account">
        {profile?.phone && (
          <DetailRow label="Phone" value={profile.phone} />
        )}
        {profile?.email && (
          <DetailRow label="Email" value={profile.email} />
        )}
        {profile?.name && (
          <DetailRow label="Name" value={profile.name} />
        )}
        {!profile?.phone && !profile?.email && !profile?.name && (
          <div className="px-5 py-4 text-sm text-muted">No account details available.</div>
        )}
      </Section>

      {/* ── Table QR codes ────────────────────────────────────────────────── */}
      <TableQRCodes restaurantId={restaurant.id} restaurantName={restaurant.name} />

      {/* ── Legal & policies ─────────────────────────────────────────────── */}
      <LegalPoliciesCard />

      {/* ── Logout ────────────────────────────────────────────────────────── */}
      <button
        onClick={logout}
        className="btn-primary btn-lg w-full no-print"
      >
        <LogOut size={16} />
        Log Out
      </button>

      {/* Bottom padding for nav */}
      <div className="h-4" />
    </div>
  );
}
