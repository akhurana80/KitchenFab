import React from 'react';
import { Bike, Store, UtensilsCrossed, Zap, type IconProps } from '../components/icons';

/**
 * Unified order-mode identity — one label, icon and color per mode, shared 1:1
 * with the KREW mobile and OG customer apps so a given mode looks identical to
 * operators and customers across every surface.
 */
export type ModeKey = 'delivery' | 'pickup' | 'dine_in' | 'quick_dine_in';

export type ModeMeta = {
  label: string;
  Icon: React.ComponentType<IconProps>;
  /** Tailwind text color class. */
  text: string;
  /** Tailwind tinted background + border classes for chips. */
  chip: string;
  /** Raw hex (for SVG fills / inline styling). */
  hex: string;
};

export const MODE_META: Record<ModeKey, ModeMeta> = {
  delivery:      { label: 'Delivery',       Icon: Bike,            text: 'text-warning', chip: 'bg-warning/12 text-warning border-warning/30', hex: '#F59E0B' },
  pickup:        { label: 'Pickup',         Icon: Store,           text: 'text-success', chip: 'bg-success/12 text-success border-success/30', hex: '#34C759' },
  dine_in:       { label: 'Dine-In',        Icon: UtensilsCrossed, text: 'text-indigo',  chip: 'bg-indigo/12 text-indigo border-indigo/30',   hex: '#6366F1' },
  quick_dine_in: { label: 'Quick Dine-In',  Icon: Zap,             text: 'text-amber',   chip: 'bg-amber/12 text-amber border-amber/30',       hex: '#D97706' },
};

const FALLBACK = MODE_META.delivery;

export function modeFor(orderType?: string | null): ModeMeta {
  return (orderType && MODE_META[orderType as ModeKey]) || FALLBACK;
}

/** Small pill — icon + label, mode-colored. Used wherever an order type shows. */
export function ModeChip({ orderType, className = '' }: { orderType?: string | null; className?: string }) {
  const m = modeFor(orderType);
  const { Icon } = m;
  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-semibold px-2 py-0.5 rounded-full border ${m.chip} ${className}`}>
      <Icon size={12} />
      {m.label}
    </span>
  );
}
