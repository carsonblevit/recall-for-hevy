import { useMemo, useState } from 'preact/hooks';

export interface Point {
  x: number; // epoch ms
  y: number;
  id: string;
  pr?: boolean;
  label: string;
}

/** A small, dependency-free line chart with hover labels. */
export function LineChart(props: { points: Point[]; format: (y: number) => string; onPick?: (id: string) => void; height?: number }) {
  const { points, format } = props;
  const W = 640;
  const H = props.height ?? 180;
  const pad = { l: 44, r: 12, t: 12, b: 24 };
  const [hover, setHover] = useState<number | null>(null);

  const geo = useMemo(() => {
    if (!points.length) return null;
    const xs = points.map((p) => p.x);
    const ys = points.map((p) => p.y);
    const x0 = Math.min(...xs);
    const x1 = Math.max(...xs) || x0 + 1;
    let y0 = Math.min(...ys);
    let y1 = Math.max(...ys);
    const span = y1 - y0 || y1 * 0.1 || 1;
    y0 -= span * 0.08;
    y1 += span * 0.08;
    const sx = (x: number) => pad.l + ((x - x0) / (x1 - x0 || 1)) * (W - pad.l - pad.r);
    const sy = (y: number) => H - pad.b - ((y - y0) / (y1 - y0)) * (H - pad.t - pad.b);
    // running best line
    let best = -Infinity;
    const bestPts = points.map((p) => {
      best = Math.max(best, p.y);
      return [sx(p.x), sy(best)] as const;
    });
    const ticksY = niceTicks(y0, y1, 4);
    const ticksX = timeTicks(x0, x1);
    return { sx, sy, bestPts, ticksY, ticksX };
  }, [points, H]);

  if (!geo) return null;
  const { sx, sy, bestPts, ticksY, ticksX } = geo;
  const path = points.map((p, i) => `${i ? 'L' : 'M'}${sx(p.x).toFixed(1)},${sy(p.y).toFixed(1)}`).join(' ');
  const bestPath = bestPts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  const h = hover !== null ? points[hover] : null;

  const onMove = (e: MouseEvent) => {
    const svg = e.currentTarget as SVGSVGElement;
    const rect = svg.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * W;
    let bi = 0;
    let bd = Infinity;
    points.forEach((p, i) => {
      const d = Math.abs(sx(p.x) - x);
      if (d < bd) {
        bd = d;
        bi = i;
      }
    });
    setHover(bi);
  };

  return (
    <div class="chart">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        preserveAspectRatio="none"
        onMouseMove={onMove}
        onMouseLeave={() => setHover(null)}
        onClick={() => h && props.onPick?.(h.id)}
        role="img"
        aria-label="Progress over time"
      >
        {ticksY.map((t) => (
          <g>
            <line x1={pad.l} x2={W - pad.r} y1={sy(t)} y2={sy(t)} class="grid" />
            <text x={pad.l - 6} y={sy(t) + 4} class="tick" text-anchor="end">{format(t)}</text>
          </g>
        ))}
        {ticksX.map((t) => (
          <text x={sx(t.x)} y={H - 6} class="tick" text-anchor="middle">{t.label}</text>
        ))}
        <path d={bestPath} class="best" />
        <path d={path} class="line" />
        {points.map((p) =>
          p.pr ? <circle cx={sx(p.x)} cy={sy(p.y)} r="3.6" class="dot pr" /> : <circle cx={sx(p.x)} cy={sy(p.y)} r="2" class="dot" />,
        )}
        {h && (
          <g>
            <line x1={sx(h.x)} x2={sx(h.x)} y1={pad.t} y2={H - pad.b} class="cursor" />
            <circle cx={sx(h.x)} cy={sy(h.y)} r="5" class="dot hover" />
          </g>
        )}
      </svg>
      <div class="chart-label">
        {h ? (
          <>
            <strong>{format(h.y)}</strong> <span>{h.label}</span>
            {props.onPick && <span class="muted"> · click to open</span>}
          </>
        ) : (
          <span class="muted">Hover for details. The faint line is your best so far; larger dots are records.</span>
        )}
      </div>
    </div>
  );
}

function niceTicks(lo: number, hi: number, n: number): number[] {
  const span = hi - lo;
  if (span <= 0) return [lo];
  const raw = span / n;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? raw;
  const out: number[] = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) out.push(v);
  return out;
}

function timeTicks(x0: number, x1: number): { x: number; label: string }[] {
  const days = (x1 - x0) / 86_400_000;
  const out: { x: number; label: string }[] = [];
  const d = new Date(x0);
  d.setDate(1);
  d.setHours(0, 0, 0, 0);
  const stepMonths = days > 900 ? 6 : days > 400 ? 3 : days > 120 ? 1 : 0;
  if (!stepMonths) {
    const n = 4;
    for (let i = 0; i <= n; i++) {
      const x = x0 + ((x1 - x0) * i) / n;
      out.push({ x, label: new Date(x).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) });
    }
    return out;
  }
  d.setMonth(Math.ceil(d.getMonth() / stepMonths) * stepMonths);
  while (+d <= x1) {
    if (+d >= x0) {
      out.push({
        x: +d,
        label: d.getMonth() === 0 ? String(d.getFullYear()) : d.toLocaleDateString(undefined, { month: 'short' }),
      });
    }
    d.setMonth(d.getMonth() + stepMonths);
  }
  return out;
}
