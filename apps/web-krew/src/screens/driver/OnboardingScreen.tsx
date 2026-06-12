import { useState, useEffect, useCallback } from 'react';
import { api } from '../../api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../components/Toast';
import { Skeleton } from '../../components/Skeleton';
import { Check, Camera, Bike, FileText, Spinner, CircleX } from '../../components/icons';
import type { DriverOnboardingApplication } from '../../types';

// ─── Types ────────────────────────────────────────────────────────────────────

type UploadState = 'idle' | 'uploading' | 'done' | 'error';

type DocState = {
  url: string | null;
  state: UploadState;
};

// ─── Helpers ──────────────────────────────────────────────────────────────────

function statusBadge(status: string): string {
  switch (status.toLowerCase()) {
    case 'approved':
    case 'completed':
      return 'bg-success/15 text-success border-success/30';
    case 'pending':
      return 'bg-warning/15 text-warning border-warning/30';
    case 'rejected':
    case 'failed':
      return 'bg-primary/15 text-primary border-primary/30';
    default:
      return 'bg-card text-sub border-border';
  }
}

function statusDot(status: string): string {
  switch (status.toLowerCase()) {
    case 'approved':
    case 'completed':
      return 'bg-success';
    case 'pending':
      return 'bg-warning';
    case 'rejected':
    case 'failed':
      return 'bg-primary';
    default:
      return 'bg-muted';
  }
}

function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1).replace(/_/g, ' ');
}

// ─── Step Indicator ───────────────────────────────────────────────────────────

function StepIndicator({ step, total }: { step: number; total: number }) {
  return (
    <div className="flex items-center gap-2 mb-8">
      {Array.from({ length: total }).map((_, i) => (
        <div key={i} className="flex items-center gap-2">
          <div
            className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold transition-all ${
              i < step
                ? 'bg-success text-white'
                : i === step
                ? 'bg-success/20 border-2 border-success text-success'
                : 'bg-card border-2 border-border text-muted'
            }`}
          >
            {i < step ? <Check size={14} strokeWidth={2.5} /> : i + 1}
          </div>
          {i < total - 1 && (
            <div className={`h-0.5 w-8 rounded-full transition-all ${i < step ? 'bg-success' : 'bg-border'}`} />
          )}
        </div>
      ))}
    </div>
  );
}

// ─── Field ────────────────────────────────────────────────────────────────────

function Field({
  label,
  value,
  placeholder,
  onChange,
  optional,
  maxLength,
}: {
  label: string;
  value: string;
  placeholder?: string;
  onChange: (v: string) => void;
  optional?: boolean;
  maxLength?: number;
}) {
  return (
    <div>
      <label className="block text-xs font-semibold text-sub uppercase tracking-wider mb-1.5">
        {label}
        {optional ? (
          <span className="ml-1 text-muted normal-case tracking-normal font-normal">(optional)</span>
        ) : (
          <span className="text-primary ml-0.5">*</span>
        )}
      </label>
      <input
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        maxLength={maxLength}
        className="input"
      />
    </div>
  );
}

// ─── File Upload Button ───────────────────────────────────────────────────────

function FileUploadButton({
  label,
  doc,
  onFile,
}: {
  label: string;
  doc: DocState;
  onFile: (file: File) => void;
}) {
  function handleChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (file) onFile(file);
    // Reset input so the same file can be re-selected
    e.target.value = '';
  }

  return (
    <div className="flex flex-col gap-2">
      <p className="text-xs font-semibold text-sub uppercase tracking-wider">{label}</p>
      <label
        className={`relative flex items-center justify-center gap-2 px-4 py-3 rounded-xl border cursor-pointer transition-all ${
          doc.state === 'done'
            ? 'border-success/40 bg-success/10 text-success'
            : doc.state === 'uploading'
            ? 'border-border bg-card text-muted cursor-wait'
            : doc.state === 'error'
            ? 'border-primary/40 bg-primary/10 text-primary'
            : 'border-border border-dashed bg-card text-sub hover:border-muted hover:text-text'
        }`}
      >
        <input
          type="file"
          accept="image/*"
          className="sr-only"
          disabled={doc.state === 'uploading'}
          onChange={handleChange}
        />
        {doc.state === 'uploading' && (
          <>
            <Spinner size={16} />
            <span className="text-sm font-semibold">Uploading…</span>
          </>
        )}
        {doc.state === 'done' && (
          <>
            <Check size={16} strokeWidth={2.5} />
            <span className="text-sm font-semibold">Uploaded</span>
          </>
        )}
        {doc.state === 'error' && (
          <>
            <CircleX size={16} />
            <span className="text-sm font-semibold">Failed – tap to retry</span>
          </>
        )}
        {doc.state === 'idle' && (
          <>
            <Camera size={16} />
            <span className="text-sm font-semibold">Choose image</span>
          </>
        )}
      </label>
      {doc.url && (
        <img
          src={doc.url}
          alt={label}
          className="h-20 w-full object-cover rounded-xl border border-border"
        />
      )}
    </div>
  );
}

// ─── Status Screen ────────────────────────────────────────────────────────────

function ApplicationStatus({
  app,
  token,
  onReload,
}: {
  app: DriverOnboardingApplication;
  token: string;
  onReload: () => void;
}) {
  const { show } = useToast();
  const [runningBgCheck, setRunningBgCheck] = useState(false);
  const [reuploadFront, setReuploadFront] = useState<DocState>({ url: null, state: 'idle' });
  const [reuploadBack, setReuploadBack] = useState<DocState>({ url: null, state: 'idle' });
  const [savingDocs, setSavingDocs] = useState(false);

  async function uploadFile(
    file: File,
    setter: React.Dispatch<React.SetStateAction<DocState>>,
  ) {
    setter({ url: null, state: 'uploading' });
    try {
      const reader = new FileReader();
      const base64 = await new Promise<string>((resolve, reject) => {
        reader.onload = () => resolve(reader.result as string);
        reader.onerror = reject;
        reader.readAsDataURL(file);
      });
      const result = await api.createAzureBlobAsset(
        token,
        file.name,
        file.type,
        file.size,
        base64,
      );
      setter({ url: result.url, state: 'done' });
    } catch (e) {
      show(e instanceof Error ? e.message : 'Upload failed', 'error');
      setter({ url: null, state: 'error' });
    }
  }

  async function handleRunBgCheck() {
    if (runningBgCheck) return;
    setRunningBgCheck(true);
    try {
      await api.runDriverBackgroundCheck(token);
      show('Background check initiated!', 'success');
      onReload();
    } catch (e) {
      show(e instanceof Error ? e.message : 'Failed to start background check', 'error');
    } finally {
      setRunningBgCheck(false);
    }
  }

  async function handleSaveDocs() {
    if (!reuploadFront.url && !reuploadBack.url) {
      show('Upload at least one document', 'error');
      return;
    }
    setSavingDocs(true);
    try {
      await api.updateAadhaarDocs(token, {
        ...(reuploadFront.url ? { aadhaarFrontUrl: reuploadFront.url } : {}),
        ...(reuploadBack.url ? { aadhaarBackUrl: reuploadBack.url } : {}),
      });
      show('Documents updated!', 'success');
      onReload();
    } catch (e) {
      show(e instanceof Error ? e.message : 'Failed to update documents', 'error');
    } finally {
      setSavingDocs(false);
    }
  }

  const docsRejected =
    app.ocr_status === 'rejected' || app.selfie_status === 'rejected';

  const checks: Array<{ label: string; status: string }> = [
    { label: 'OCR Verification',     status: app.ocr_status              },
    { label: 'Selfie Verification',  status: app.selfie_status           },
    { label: 'Background Check',     status: app.background_check_status },
    { label: 'Overall Approval',     status: app.approval_status         },
  ];

  return (
    <div className="space-y-6 animate-page-in">
      {/* Header */}
      <div className="text-center pb-2">
        <div className="icon-chip w-16 h-16 rounded-2xl bg-info/15 text-info mx-auto mb-4">
          <FileText size={30} />
        </div>
        <h1 className="text-2xl font-black text-text tracking-tight">Application Status</h1>
        <p className="text-sub text-sm mt-2">
          Hi {app.full_name}, here's the status of your driver application.
        </p>
      </div>

      {/* Admin note */}
      {app.admin_note && (
        <div className="bg-warning/10 border border-warning/30 rounded-xl px-4 py-3">
          <p className="text-xs font-bold text-warning uppercase tracking-wider mb-1">Note from Admin</p>
          <p className="text-sm text-text">{app.admin_note}</p>
        </div>
      )}

      {/* Status checks */}
      <div className="card overflow-hidden">
        <div className="px-5 py-3 border-b border-border">
          <p className="text-xs font-bold text-sub uppercase tracking-widest">Verification Status</p>
        </div>
        <div className="divide-y divide-border/60">
          {checks.map(({ label, status }) => (
            <div key={label} className="flex items-center justify-between px-5 py-3.5 gap-4">
              <span className="text-sm text-sub font-medium">{label}</span>
              <span
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold border ${statusBadge(status)}`}
              >
                <span className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${statusDot(status)}`} />
                {capitalize(status)}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* Run background check */}
      {app.background_check_status === 'pending' && (
        <div className="card p-5 space-y-3">
          <div>
            <p className="text-sm font-bold text-text">Background Check</p>
            <p className="text-xs text-sub mt-0.5">
              Your background check is pending. Click below to initiate it.
            </p>
          </div>
          <button
            onClick={handleRunBgCheck}
            disabled={runningBgCheck}
            className="btn-info w-full"
          >
            {runningBgCheck ? (
              <>
                <Spinner size={16} />
                <span>Initiating…</span>
              </>
            ) : (
              'Run Background Check'
            )}
          </button>
        </div>
      )}

      {/* Re-upload documents if rejected */}
      {docsRejected && (
        <div className="bg-surface border border-primary/30 rounded-2xl p-5 space-y-4">
          <div>
            <p className="text-sm font-bold text-primary">Documents Rejected</p>
            <p className="text-xs text-sub mt-0.5">
              Please re-upload your Aadhaar documents below.
            </p>
          </div>
          <FileUploadButton
            label="Aadhaar Front"
            doc={reuploadFront}
            onFile={(f) => uploadFile(f, setReuploadFront)}
          />
          <FileUploadButton
            label="Aadhaar Back"
            doc={reuploadBack}
            onFile={(f) => uploadFile(f, setReuploadBack)}
          />
          <button
            onClick={handleSaveDocs}
            disabled={
              savingDocs ||
              (reuploadFront.state === 'uploading' || reuploadBack.state === 'uploading') ||
              (!reuploadFront.url && !reuploadBack.url)
            }
            className="btn-success w-full"
          >
            {savingDocs ? (
              <>
                <Spinner size={16} />
                <span>Saving…</span>
              </>
            ) : (
              'Save Documents'
            )}
          </button>
        </div>
      )}
    </div>
  );
}

// ─── Main Onboarding Screen ───────────────────────────────────────────────────

export default function OnboardingScreen() {
  const { token } = useAuth();
  const { show } = useToast();

  const [loading, setLoading] = useState(true);
  const [app, setApp] = useState<DriverOnboardingApplication | null>(null);
  const [step, setStep] = useState(0);

  // Step 1 state
  const [fullName, setFullName] = useState('');
  const [aadhaarLast4, setAadhaarLast4] = useState('');

  // Step 2 state
  const [aadhaarFront, setAadhaarFront] = useState<DocState>({ url: null, state: 'idle' });
  const [aadhaarBack, setAadhaarBack] = useState<DocState>({ url: null, state: 'idle' });
  const [selfie, setSelfie] = useState<DocState>({ url: null, state: 'idle' });

  // Step 3 state
  const [bankLast4, setBankLast4] = useState('');
  const [upiId, setUpiId] = useState('');
  const [referral, setReferral] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const loadApplication = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    try {
      const result = await api.myDriverOnboarding(token);
      setApp(result);
    } catch {
      // No application yet – that's fine
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void loadApplication();
  }, [loadApplication]);

  // ── File upload helper ─────────────────────────────────────────────────────

  async function uploadFile(
    file: File,
    setter: React.Dispatch<React.SetStateAction<DocState>>,
  ) {
    if (!token) return;
    setter({ url: null, state: 'uploading' });
    try {
      const reader = new FileReader();
      const base64 = await new Promise<string>((resolve, reject) => {
        reader.onload = () => resolve(reader.result as string);
        reader.onerror = reject;
        reader.readAsDataURL(file);
      });
      const result = await api.createAzureBlobAsset(
        token,
        file.name,
        file.type,
        file.size,
        base64,
      );
      setter({ url: result.url, state: 'done' });
    } catch (e) {
      show(e instanceof Error ? e.message : 'Upload failed', 'error');
      setter({ url: null, state: 'error' });
    }
  }

  // ── Step 1: next ──────────────────────────────────────────────────────────

  function handleStep1Next() {
    if (!fullName.trim()) { show('Full name is required', 'error'); return; }
    if (!aadhaarLast4.trim() || aadhaarLast4.length !== 4) {
      show('Enter the last 4 digits of your Aadhaar', 'error');
      return;
    }
    setStep(1);
  }

  // ── Step 2: next ──────────────────────────────────────────────────────────

  function handleStep2Next() {
    if (aadhaarFront.state !== 'done') {
      show('Please upload Aadhaar Front', 'error');
      return;
    }
    if (aadhaarBack.state !== 'done') {
      show('Please upload Aadhaar Back', 'error');
      return;
    }
    if (selfie.state !== 'done') {
      show('Please upload a Selfie', 'error');
      return;
    }
    setStep(2);
  }

  // ── Step 3: submit ────────────────────────────────────────────────────────

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!token) return;
    setSubmitting(true);
    try {
      await api.submitDriverOnboarding(token, {
        fullName: fullName.trim(),
        aadhaarLast4: aadhaarLast4.trim(),
        aadhaarFrontUrl: aadhaarFront.url ?? undefined,
        aadhaarBackUrl: aadhaarBack.url ?? undefined,
        selfieUrl: selfie.url ?? undefined,
        bankAccountLast4: bankLast4.trim() || undefined,
        upiId: upiId.trim() || undefined,
        referredByCode: referral.trim() || undefined,
      });

      // Run OCR and face verification (same as mobile)
      if (aadhaarFront.url) {
        try { await api.verifyAzureOcr(token, aadhaarFront.url); } catch { /* non-blocking */ }
      }
      if (selfie.url && aadhaarFront.url) {
        try { await api.verifyAzureFace(token, selfie.url, aadhaarFront.url); } catch { /* non-blocking */ }
      }

      show('Application submitted!', 'success');
      await loadApplication();
    } catch (e) {
      show(e instanceof Error ? e.message : 'Failed to submit', 'error');
    } finally {
      setSubmitting(false);
    }
  }

  // ── Loading ───────────────────────────────────────────────────────────────

  if (loading) {
    return (
      <div className="max-w-lg mx-auto px-4 py-8 space-y-4">
        <Skeleton className="h-16 w-16 rounded-2xl mx-auto" />
        <Skeleton className="h-7 w-48 mx-auto" />
        <Skeleton className="h-4 w-64 mx-auto" />
        <div className="space-y-3 pt-4">
          <Skeleton className="h-12 w-full rounded-xl" />
          <Skeleton className="h-12 w-full rounded-xl" />
          <Skeleton className="h-12 w-full rounded-xl" />
        </div>
      </div>
    );
  }

  // ── Already submitted ─────────────────────────────────────────────────────

  if (app) {
    return (
      <div className="max-w-lg mx-auto px-4 py-8">
        <ApplicationStatus
          app={app}
          token={token!}
          onReload={loadApplication}
        />
      </div>
    );
  }

  // ── Multi-step form ───────────────────────────────────────────────────────

  return (
    <div className="max-w-lg mx-auto px-4 py-8 animate-page-in">
      {/* Header */}
      <div className="mb-6 text-center">
        <div className="icon-chip w-16 h-16 rounded-2xl bg-primary/15 text-primary mx-auto mb-4">
          <Bike size={30} />
        </div>
        <h1 className="text-2xl font-black text-text tracking-tight">Driver Onboarding</h1>
        <p className="text-sub text-sm mt-2">Complete KYC to start delivering.</p>
      </div>

      <StepIndicator step={step} total={3} />

      {/* ── Step 1: Personal Info ──────────────────────────────────────────── */}
      {step === 0 && (
        <div className="space-y-5">
          <div className="card p-5 space-y-4">
            <div>
              <p className="text-base font-black text-text mb-0.5">Personal Information</p>
              <p className="text-xs text-sub">Enter your name and Aadhaar details.</p>
            </div>
            <Field
              label="Full Name"
              value={fullName}
              placeholder="As on your Aadhaar card"
              onChange={setFullName}
            />
            <Field
              label="Aadhaar Last 4 Digits"
              value={aadhaarLast4}
              placeholder="e.g. 5678"
              onChange={(v) => setAadhaarLast4(v.replace(/\D/g, '').slice(0, 4))}
              maxLength={4}
            />
          </div>
          <button onClick={handleStep1Next} className="btn-success w-full">
            Next: Upload Documents
          </button>
        </div>
      )}

      {/* ── Step 2: Documents Upload ───────────────────────────────────────── */}
      {step === 1 && (
        <div className="space-y-5">
          <div className="card p-5 space-y-4">
            <div>
              <p className="text-base font-black text-text mb-0.5">Document Upload</p>
              <p className="text-xs text-sub">Upload clear photos of your documents.</p>
            </div>
            <FileUploadButton
              label="Aadhaar Front"
              doc={aadhaarFront}
              onFile={(f) => uploadFile(f, setAadhaarFront)}
            />
            <FileUploadButton
              label="Aadhaar Back"
              doc={aadhaarBack}
              onFile={(f) => uploadFile(f, setAadhaarBack)}
            />
            <FileUploadButton
              label="Selfie"
              doc={selfie}
              onFile={(f) => uploadFile(f, setSelfie)}
            />
          </div>
          <div className="flex gap-3">
            <button onClick={() => setStep(0)} className="btn-secondary flex-1">
              Back
            </button>
            <button
              onClick={handleStep2Next}
              disabled={
                aadhaarFront.state === 'uploading' ||
                aadhaarBack.state === 'uploading' ||
                selfie.state === 'uploading'
              }
              className="btn-success flex-1"
            >
              Next: Payment Info
            </button>
          </div>
        </div>
      )}

      {/* ── Step 3: Payment Info ───────────────────────────────────────────── */}
      {step === 2 && (
        <form onSubmit={handleSubmit} className="space-y-5">
          <div className="card p-5 space-y-4">
            <div>
              <p className="text-base font-black text-text mb-0.5">Payment Information</p>
              <p className="text-xs text-sub">
                Enter your payment details so you can receive earnings.
              </p>
            </div>
            <Field
              label="Bank Account Last 4 Digits"
              value={bankLast4}
              placeholder="e.g. 4321"
              onChange={(v) => setBankLast4(v.replace(/\D/g, '').slice(0, 4))}
              maxLength={4}
              optional
            />
            <Field
              label="UPI ID"
              value={upiId}
              placeholder="e.g. name@upi"
              onChange={setUpiId}
              optional
            />

            <div className="flex items-center gap-3">
              <div className="h-px flex-1 bg-border" />
              <span className="text-xs text-muted font-medium">Optional</span>
              <div className="h-px flex-1 bg-border" />
            </div>

            <Field
              label="Referral Code"
              value={referral}
              placeholder="Enter referral code (if any)"
              onChange={setReferral}
              optional
            />
          </div>
          <div className="flex gap-3">
            <button type="button" onClick={() => setStep(1)} className="btn-secondary flex-1">
              Back
            </button>
            <button type="submit" disabled={submitting} className="btn-success flex-1">
              {submitting ? (
                <>
                  <Spinner size={16} />
                  <span>Submitting…</span>
                </>
              ) : (
                'Submit Application'
              )}
            </button>
          </div>
        </form>
      )}

      <div className="h-4" />
    </div>
  );
}
