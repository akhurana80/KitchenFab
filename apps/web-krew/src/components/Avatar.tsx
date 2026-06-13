type Props = { name?: string | null; url?: string | null; size?: number; className?: string };

export default function Avatar({ name, url, size = 40, className = '' }: Props) {
  const initials = name
    ? name.split(' ').map(w => w[0]).join('').toUpperCase().slice(0, 2)
    : '?';

  if (url) {
    return <img src={url} alt={name ?? ''} width={size} height={size} className={`rounded-full object-cover ring-1 ring-border flex-shrink-0 ${className}`} style={{ width: size, height: size }} />;
  }

  const colors = ['bg-primary', 'bg-success', 'bg-warning', 'bg-info', 'bg-purple'];
  const color = colors[(name?.charCodeAt(0) ?? 0) % colors.length];
  return (
    <div className={`${color} rounded-full flex items-center justify-center font-bold text-white ring-1 ring-white/10 shadow-card select-none flex-shrink-0 ${className}`} style={{ width: size, height: size, fontSize: size * 0.35 }}>
      {initials}
    </div>
  );
}
