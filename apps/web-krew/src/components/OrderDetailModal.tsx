import { useEffect, useState } from 'react';
import { api } from '../api';
import { useAuth } from '../context/AuthContext';
import { useFocusTrap } from '../hooks/useFocusTrap';
import { fmt, timeAgo } from '../utils/format';
import { Spinner, X, Zap } from './icons';
import type { OrderSummary } from '../types';

const STATUS_BADGE: Record<string, string> = {
  pending:    'badge-warning',
  created:    'badge-warning',
  accepted:   'badge-info',
  preparing:  'badge-orange',
  ready:      'badge-success',
  picked_up:  'badge-purple',
  on_the_way: 'badge-purple',
  delivered:  'badge-success',
  completed:  'badge-success',
  cancelled:  'badge-danger',
};

export default function OrderDetailModal({ orderId, onClose }: { orderId: string; onClose: () => void }) {
  const { token } = useAuth();
  const [order, setOrder] = useState<OrderSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const panelRef = useFocusTrap<HTMLDivElement>(true);

  useEffect(() => {
    if (!token || !orderId) return;
    api.getOrder(token, orderId).then(setOrder).catch(console.error).finally(() => setLoading(false));
  }, [orderId, token]);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [onClose]);

  return (
    <div className="modal-overlay flex items-center justify-center p-4" onClick={e => e.target === e.currentTarget && onClose()}>
      <div ref={panelRef} role="dialog" aria-modal="true" aria-label="Order details" className="modal-panel w-full max-w-lg max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between p-5 border-b border-border sticky top-0 bg-surface z-10 rounded-t-2xl">
          <h2 className="text-lg font-bold text-text">Order Details</h2>
          <button onClick={onClose} aria-label="Close" className="btn-ghost btn-sm !min-h-[32px] !px-2 rounded-lg">
            <X size={18} />
          </button>
        </div>

        {loading ? (
          <div className="p-10 flex flex-col items-center gap-3 text-sub">
            <Spinner size={24} className="text-info" />
            <span className="text-sm">Loading order…</span>
          </div>
        ) : !order ? (
          <div className="p-8 text-center text-sub">Order not found</div>
        ) : (
          <div className="p-5 space-y-5">
            {/* Header */}
            <div className="flex justify-between items-start">
              <div>
                <p className="text-xs text-muted font-mono">#{order.id.slice(-8).toUpperCase()}</p>
                <p className="text-2xl font-black text-text mt-1">
                  {fmt(order.final_paise ?? order.total_paise)}
                </p>
                {order.discount_paise != null && order.discount_paise > 0 && (
                  <p className="text-xs text-success mt-0.5">−{fmt(order.discount_paise)} discount applied</p>
                )}
                {order.final_paise != null && order.final_paise !== order.total_paise && (
                  <p className="text-xs text-muted mt-0.5">Subtotal {fmt(order.total_paise)}</p>
                )}
              </div>
              <span className={STATUS_BADGE[order.status] ?? 'badge-neutral'}>
                {order.status.replace(/_/g, ' ')}
              </span>
            </div>

            {/* Order type badge */}
            {order.order_type && (
              <div className="flex gap-2 flex-wrap">
                <span className="inline-flex items-center gap-1 text-xs bg-card border border-border px-2.5 py-1 rounded-full text-sub capitalize">
                  {order.order_type === 'quick_dine_in' ? (
                    <>
                      <Zap size={12} className="text-warning" /> Quick Dine-In
                    </>
                  ) : (
                    order.order_type.replace(/_/g, ' ')
                  )}
                  {order.table_number ? ` · T${order.table_number}` : ''}
                  {order.party_size ? ` · ${order.party_size} guests` : ''}
                  {order.scheduled_at
                    ? ` · ${new Date(order.scheduled_at).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Kolkata' })}`
                    : ''}
                </span>
              </div>
            )}

            {/* Items */}
            <div>
              <p className="text-xs text-muted font-semibold uppercase tracking-wider mb-2">Items</p>
              <div className="space-y-2">
                {order.items.map((item, i) => {
                  const mods = Array.isArray(item.modifiers)
                    ? (item.modifiers as Array<{ name?: string; pricePaise?: number }>).filter(m => m && m.name)
                    : [];
                  return (
                    <div key={i} className="text-sm">
                      <div className="flex justify-between">
                        <span className="text-sub">{item.quantity}× {item.name}</span>
                        <span className="text-text font-medium">{fmt(item.price_paise * item.quantity)}</span>
                      </div>
                      {mods.length > 0 && (
                        <ul className="mt-1 ml-5 space-y-0.5">
                          {mods.map((m, mi) => (
                            <li key={mi} className="text-xs text-muted">• {m.name}{m.pricePaise ? ` (+${fmt(m.pricePaise)})` : ''}</li>
                          ))}
                        </ul>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Special instructions from the customer (order-level) */}
            {order.notes && order.notes.trim().length > 0 && (
              <div className="rounded-xl p-3 border border-warning/40 bg-warning/10">
                <p className="text-xs text-warning font-semibold uppercase tracking-wider mb-1">📝 Special instructions</p>
                <p className="text-sm text-text font-medium whitespace-pre-wrap">{order.notes.trim()}</p>
              </div>
            )}

            {/* Delivery instructions for the rider */}
            {order.delivery_instructions && order.delivery_instructions.trim().length > 0 && (
              <div className="rounded-xl p-3 border border-info/40 bg-info/10">
                <p className="text-xs text-info font-semibold uppercase tracking-wider mb-1">🛵 Rider instructions</p>
                <p className="text-sm text-text font-medium whitespace-pre-wrap">{order.delivery_instructions.trim()}</p>
              </div>
            )}

            {/* Tip for the rider */}
            {order.tip_paise != null && order.tip_paise > 0 && (
              <div className="rounded-xl p-3 border border-success/40 bg-success/10 flex items-center justify-between">
                <p className="text-xs text-success font-semibold uppercase tracking-wider">🎉 Tip for rider</p>
                <p className="text-sm text-success font-bold">{fmt(order.tip_paise)}</p>
              </div>
            )}

            {/* Customer */}
            {(order.customer_name || order.customer_phone) && (
              <div className="bg-card rounded-xl p-3 space-y-1">
                <p className="text-xs text-muted font-semibold uppercase tracking-wider">Customer</p>
                {order.customer_name && <p className="text-sm text-text font-medium">{order.customer_name}</p>}
                {order.customer_phone && (
                  <a href={`tel:${order.customer_phone}`} className="text-sm text-info hover:underline">{order.customer_phone}</a>
                )}
              </div>
            )}

            {/* Driver */}
            {(order.driver_name || order.driver_phone) && (
              <div className="bg-card rounded-xl p-3 space-y-1">
                <p className="text-xs text-muted font-semibold uppercase tracking-wider">Driver</p>
                {order.driver_name && <p className="text-sm text-text font-medium">{order.driver_name}</p>}
                {order.driver_phone && (
                  <a href={`tel:${order.driver_phone}`} className="text-sm text-info hover:underline">{order.driver_phone}</a>
                )}
              </div>
            )}

            {/* Delivery address */}
            {order.delivery_address && order.order_type === 'delivery' && (
              <div className="bg-card rounded-xl p-3">
                <p className="text-xs text-muted font-semibold uppercase tracking-wider mb-1">Delivery address</p>
                <p className="text-sm text-sub">{order.delivery_address}</p>
              </div>
            )}

            {/* History */}
            {order.history?.length > 0 && (
              <div>
                <p className="text-xs text-muted font-semibold uppercase tracking-wider mb-2">Timeline</p>
                <div className="space-y-2">
                  {order.history.map((h, i) => (
                    <div key={i} className="flex gap-3 text-sm">
                      <span className="text-muted text-xs mt-0.5 whitespace-nowrap">{timeAgo(h.created_at)}</span>
                      <div>
                        <span className="text-text capitalize">{h.status.replace(/_/g, ' ')}</span>
                        {h.note && <span className="text-muted ml-2">· {h.note}</span>}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
