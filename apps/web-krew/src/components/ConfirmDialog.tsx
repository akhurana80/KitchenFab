import { useEffect } from 'react';
import { useFocusTrap } from '../hooks/useFocusTrap';
import { AlertTriangle, Info } from './icons';

type Props = {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  /** 'danger' shows a red icon + danger confirm button; 'default' is informational. */
  variant?: 'danger' | 'default';
  /** Optional custom icon (rendered inside the tinted circle). */
  icon?: React.ReactNode;
  /** Disables buttons + shows busy label while an async confirm is running. */
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
};

/**
 * Premium replacement for window.confirm().
 * Usage:
 *   <ConfirmDialog open={!!pending} title="Delete item?" message="..." variant="danger"
 *                  onConfirm={...} onCancel={() => setPending(null)} />
 */
export default function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  variant = 'default',
  icon,
  busy = false,
  onConfirm,
  onCancel,
}: Props) {
  const panelRef = useFocusTrap<HTMLDivElement>(open);

  useEffect(() => {
    if (!open) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel();
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [open, onCancel]);

  if (!open) return null;

  const danger = variant === 'danger';

  return (
    <div
      className="modal-overlay flex items-center justify-center p-4"
      onClick={e => e.target === e.currentTarget && onCancel()}
    >
      <div
        ref={panelRef}
        role="alertdialog"
        aria-modal="true"
        aria-label={title}
        className="modal-panel w-full max-w-sm p-6"
      >
        <div
          className={`icon-chip w-12 h-12 rounded-2xl mb-4 ${
            danger ? 'bg-primary/15 text-primary' : 'bg-info/15 text-info'
          }`}
        >
          {icon ?? (danger ? <AlertTriangle size={24} /> : <Info size={24} />)}
        </div>
        <h2 className="text-lg font-bold text-text">{title}</h2>
        <p className="text-sm text-sub mt-1.5 leading-relaxed">{message}</p>
        <div className="flex gap-3 mt-6">
          <button type="button" className="btn-secondary flex-1" onClick={onCancel} disabled={busy}>
            {cancelLabel}
          </button>
          <button
            type="button"
            className={`${danger ? 'btn-danger' : 'btn-info'} flex-1`}
            onClick={onConfirm}
            disabled={busy}
          >
            {busy ? 'Working…' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
