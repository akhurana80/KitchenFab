/**
 * Lightweight pure-SVG chart primitives — no dependencies.
 * Built for the KREW dark theme.
 */

// ── Sparkline ────────────────────────────────────────────────────────────────

type SparklineProps = {
  data: number[];
  width?: number;
  height?: number;
  color?: string;
  className?: string;
};

/** Smooth line with a soft gradient fill underneath. */
export function Sparkline({ data, width = 120, height = 36, color = '#0A84FF', className = '' }: SparklineProps) {
  const id = `spark-${color.replace(/[^a-zA-Z0-9]/g, '')}`;
  if (!data || data.length < 2) {
    return <svg width={width} height={height} className={className} aria-hidden="true" />;
  }
  const max = Math.max(...data, 1);
  const min = Math.min(...data, 0);
  const range = max - min || 1;
  const pad = 3;
  const w = width - pad * 2;
  const h = height - pad * 2;
  const pts = data.map((v, i) => ({
    x: pad + (i / (data.length - 1)) * w,
    y: pad + h - ((v - min) / range) * h,
  }));

  // Smooth path via Catmull-Rom → cubic Bézier
  let d = `M ${pts[0].x.toFixed(2)} ${pts[0].y.toFixed(2)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[Math.min(pts.length - 1, i + 2)];
    const c1x = p1.x + (p2.x - p0.x) / 6;
    const c1y = p1.y + (p2.y - p0.y) / 6;
    const c2x = p2.x - (p3.x - p1.x) / 6;
    const c2y = p2.y - (p3.y - p1.y) / 6;
    d += ` C ${c1x.toFixed(2)} ${c1y.toFixed(2)}, ${c2x.toFixed(2)} ${c2y.toFixed(2)}, ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`;
  }
  const area = `${d} L ${pts[pts.length - 1].x.toFixed(2)} ${height - 1} L ${pts[0].x.toFixed(2)} ${height - 1} Z`;

  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} className={className} aria-hidden="true">
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.35" />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={area} fill={`url(#${id})`} />
      <path d={d} fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx={pts[pts.length - 1].x} cy={pts[pts.length - 1].y} r="2.5" fill={color} />
    </svg>
  );
}

// ── BarChart ─────────────────────────────────────────────────────────────────

export type BarDatum = { label: string; value: number; color?: string };

type BarChartProps = {
  data: BarDatum[];
  height?: number;
  color?: string;
  className?: string;
};

/** Vertical rounded bars with value labels + hover highlight. */
export function BarChart({ data, height = 140, color = '#0A84FF', className = '' }: BarChartProps) {
  const max = Math.max(...data.map(d => d.value), 1);
  return (
    <div className={`flex items-end gap-2 w-full ${className}`} style={{ height }}>
      {data.map((d, i) => {
        const hPct = Math.max((d.value / max) * 100, d.value > 0 ? 4 : 1.5);
        return (
          <div key={i} className="flex-1 flex flex-col items-center justify-end gap-1.5 h-full min-w-0 group" title={`${d.label}: ${d.value}`}>
            <span className="text-xs font-bold text-sub tabular-nums group-hover:text-text transition-colors">{d.value}</span>
            <div className="w-full max-w-[44px] relative" style={{ height: `${hPct}%` }}>
              <div
                className="absolute inset-0 rounded-t-md transition-all duration-300 group-hover:opacity-100 opacity-80"
                style={{ background: `linear-gradient(180deg, ${d.color ?? color}, ${d.color ?? color}66)` }}
              />
            </div>
            <span className="text-[10px] font-semibold text-muted uppercase tracking-wide truncate max-w-full group-hover:text-sub transition-colors">
              {d.label}
            </span>
          </div>
        );
      })}
    </div>
  );
}

// ── DonutChart ───────────────────────────────────────────────────────────────

export type DonutDatum = { label: string; value: number; color: string };

type DonutChartProps = {
  data: DonutDatum[];
  size?: number;
  thickness?: number;
  centerLabel?: string;
  centerSub?: string;
  className?: string;
};

/** Donut via stroke-dasharray segments, with optional center label + legend. */
export function DonutChart({ data, size = 140, thickness = 14, centerLabel, centerSub, className = '' }: DonutChartProps) {
  const total = data.reduce((s, d) => s + d.value, 0);
  const r = (size - thickness) / 2;
  const c = 2 * Math.PI * r;
  let offset = 0;

  return (
    <div className={`flex items-center gap-5 ${className}`}>
      <div className="relative flex-shrink-0" style={{ width: size, height: size }}>
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90" aria-hidden="true">
          <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#1E1E1E" strokeWidth={thickness} />
          {total > 0 && data.filter(d => d.value > 0).map((d, i) => {
            const frac = d.value / total;
            const dash = frac * c;
            const seg = (
              <circle
                key={i}
                cx={size / 2}
                cy={size / 2}
                r={r}
                fill="none"
                stroke={d.color}
                strokeWidth={thickness}
                strokeDasharray={`${Math.max(dash - 2, 0.5)} ${c - Math.max(dash - 2, 0.5)}`}
                strokeDashoffset={-offset}
                strokeLinecap="round"
                className="transition-all duration-500"
              >
                <title>{`${d.label}: ${d.value}`}</title>
              </circle>
            );
            offset += dash;
            return seg;
          })}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-xl font-extrabold text-text tabular-nums leading-none">{centerLabel ?? total}</span>
          {centerSub && <span className="text-[10px] font-semibold text-muted uppercase tracking-wider mt-1">{centerSub}</span>}
        </div>
      </div>
      <div className="space-y-1.5 min-w-0">
        {data.map((d, i) => (
          <div key={i} className="flex items-center gap-2 text-xs">
            <span className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ backgroundColor: d.color }} />
            <span className="text-sub truncate">{d.label}</span>
            <span className="text-text font-bold tabular-nums ml-auto pl-3">{d.value}</span>
            {total > 0 && (
              <span className="text-muted tabular-nums w-10 text-right">{Math.round((d.value / total) * 100)}%</span>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
