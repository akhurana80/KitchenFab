import { useEffect, useState } from 'react';
import { api } from '../api';
import { useAuth } from '../context/AuthContext';
import { fmt, timeAgo } from '../utils/format';
import type { OrderSummary } from '../types';

const STATUS_COLOR: Record<string, string> = {
  pending:    'bg-yellow-500/20 text-yellow-400',
  created:    'bg-yellow-500/20 text-yellow-400',
  accepted:   'bg-blue-500/20 text-blue-400',
  preparing:  'bg-orange-500/20 text-orange-400',
  ready:      'bg-green-500/20 text-green-400',
  picked_up:  'bg-purple-500/20 text-purple-400',
  on_the_way: 'bg-purple-500/20 text-purple-400',
  delivered:  'bg-success/20 text-success',
  completed:  'bg-success/20 text-success',
  cancelled:  'bg-primary/20 text-primary',
};

export default function OrderDetailModal({ orderId, onClose }: { orderId: string; onClose: () => void }) {
  const { token } = useAuth();
  const [order, setOrder] = useState<OrderSummary | null>(null);
  const [loading, setLoading] = useState(true);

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
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" onClick={e => e.target === e.currentTarget && onClose()}>
      <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={onClose} />
      <div className="relative bg-surface border border-border rounded-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto shadow-2xl">
        <div className="flex items-center justify-between p-5 border-b border-border sticky top-0 bg-surface z-10">
          <h2 className="text-lg font-bold text-text">Order Details</h2>
          <button onClick={onClose} className="text-muted hover:text-text text-2xl leading-none">×</button>
        </div>

        {loading ? (
          <div className="p-8 text-center text-sub">Loading…</div>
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
              <span className={`text-xs font-bold px-3 py-1 rounded-full uppercase ${STATUS_COLOR[order.status] ?? 'bg-card text-sub'}`}>
                {order.status.replace(/_/g, ' ')}
              </span>
            </div>

            {/* Order type badge */}
            {order.order_type && (
              <div className="flex gap-2 flex-wrap">
                <span className="text-xs bg-card border border-border px-2 py-1 rounded-full text-sub capitalize">
                  {order.order_type === 'quick_dine_in' ? '⚡ Quick Dine-In' : order.order_type.replace(/_/g, ' ')}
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
                {order.items.map((item, i) => (
                  <div key={i} className="flex justify-between text-sm">
                    <span className="text-sub">{item.quantity}× {item.name}</span>
                    <span className="text-text font-medium">{fmt(item.price_paise * item.quantity)}</span>
                  </div>
                ))}
              </div>
            </div>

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
