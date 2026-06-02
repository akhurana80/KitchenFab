export const fmt = (paise: number) => `₹${Math.round(paise / 100)}`;

export function timeAgo(iso?: string): string {
  if (!iso) return '';
  const diff = Math.floor((Date.now() - new Date(iso).getTime()) / 1000);
  if (diff < 60) return `${diff}s ago`;
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  return `${Math.floor(diff / 3600)}h ago`;
}

export function elapsedMinutes(iso?: string): number {
  if (!iso) return 0;
  return Math.floor((Date.now() - new Date(iso).getTime()) / 60000);
}

export function toWhatsApp(phone: string, message = '') {
  const clean = phone.replace(/\D/g, '');
  const num = clean.startsWith('91') ? clean : `91${clean}`;
  window.open(`https://wa.me/${num}?text=${encodeURIComponent(message)}`, '_blank');
}

export function shortId(id: string) {
  return id.slice(-6).toUpperCase();
}
