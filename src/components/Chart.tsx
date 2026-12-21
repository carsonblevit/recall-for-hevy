import { useEffect, useMemo, useRef, useState } from 'preact/hooks';

export interface Point {
  x: number; // epoch ms
  y: number;
  id: string;
  pr?: boolean;
  label: string;
}

const TREND_WINDOW = 42 * 86_400_000; // six weeks

/**
 * A small, dependency-free progress chart. Each workout is a dot; the line follows the best
 * result over the previous six weeks, so light days don't turn the picture into a saw blade.
 * The SVG is drawn at its real pixel width, so text stays crisp and readable on a phone.
 */
export function LineChart(props: { points: Point[]; format: (y: number) => string; onPick?: (id: string) => void; height?: number }) {
  const { points, format } = props;
  const wrap = useRef<HTMLDivElement>(null);
  const [W, setW] = useState(640);
  const H = props.height ?? 210;
  const pad = { l: 40, r: 10, t: 14, b: 26 };
  const [hover, setHover] = useState<number | null>(null);
  const pointer = useRef('mouse');

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const measure = () => setW(Math.max(260, Math.round(el.clientWidth)));
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => setHover(null), [points]);

  const geo = useMemo(() => {
    if (!points.length) return null;
    const xs = points.map((p) => p.x);
    const ys = points.map((p) => p.y);
    const x0 = Math.min(...xs);
    const x1 = Math.max(...xs) || x0 + 1;
    let y0 = Math.min(...ys);
    let y1 = Math.max(...ys);
    const span = y1 - y0 || y1 * 0.1 || 1;
    y0 -= span * 0.1;
    y1 += span * 0.12;
    const ticksY = niceTicks(y0, y1, W < 480 ? 3 : 4);
    const sx = (x: number) => pad.l + ((x - x0) / (x1 - x0 || 1)) * (W - pad.l - pad.r);
    const sy = (y: number) => H - pad.b - ((y - y0) / (y1 - y0)) * (H - pad.t - pad.b);
    // trailing six-week best, drawn as a smooth trend
    const trend: [number, number][] = [];
    let lo = 0;
    for (let i = 0; i < points.length; i++) {
      while (points[lo].x < points[i].x - TREND_WINDOW) lo++;
      let m = -Infinity;
      for (let j = lo; j <= i; j++) m = Math.max(m, points[j].y);
      trend.push([sx(points[i].x), sy(m)]);
    }
    const ticksX = timeTicks(x0, x1, W);
    return { sx, sy, trend, ticksY, ticksX, base: H - pad.b };
  }, [points, H, W]);

  if (!geo) return <div ref={wrap} class="chart" />;
  const { sx, sy, trend, ticksY, ticksX, base } = geo;
  const line = smoothPath(trend);
  const area = trend.length
    ? `${line} L${trend[trend.length - 1][0].toFixed(1)},${base} L${trend[0][0].toFixed(1)},${base} Z`
    : '';
  const h = hover !== null ? points[hover] : null;

  const pick = (clientX: number, svg: SVGSVGElement) => {
    const rect = svg.getBoundingClientRect();
    const x = clientX - rect.left;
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

  const hx = h ? sx(h.x) : 0;
  return (
    <div class="chart" ref={wrap}>
      <svg
        width={W}
        height={H}
        viewBox={`0 0 ${W} ${H}`}
        onPointerMove={(e) => {
          pointer.current = e.pointerType;
          pick(e.clientX, e.currentTarget as SVGSVGElement);
        }}
        onPointerDown={(e) => {
          pointer.current = e.pointerType;
          pick(e.clientX, e.currentTarget as SVGSVGElement);
        }}
        onPointerLeave={(e) => e.pointerType === 'mouse' && setHover(null)}
        onClick={() => pointer.current === 'mouse' && h && props.onPick?.(h.id)}
        role="img"
        aria-label="Progress over time"
      >
        <defs>
          <linearGradient id="chart-fill" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" class="fill-top" />
            <stop offset="1" class="fill-bottom" />
          </linearGradient>
        </defs>
        {ticksY.map((t) => (
          <g>
            <line x1={pad.l} x2={W - pad.r} y1={sy(t)} y2={sy(t)} class="grid" />
            <text x={pad.l - 8} y={sy(t) + 4} class="tick" text-anchor="end">{format(t)}</text>
          </g>
        ))}
        {ticksX.map((t) => (
          <text x={sx(t.x)} y={H - 7} class="tick" text-anchor="middle">{t.label}</text>
        ))}
        <path d={area} fill="url(#chart-fill)" />
        {points.map((p) => (p.pr ? null : <circle cx={sx(p.x)} cy={sy(p.y)} r="2.2" class="dot" />))}
        <path d={line} class="line" />
        {points.map((p) => (p.pr ? <circle cx={sx(p.x)} cy={sy(p.y)} r="3.8" class="dot pr" /> : null))}
        {h && (
          <g>
            <line x1={hx} x2={hx} y1={pad.t} y2={base} class="cursor" />
            <circle cx={hx} cy={sy(h.y)} r="5.5" class="dot hover" />
          </g>
        )}
      </svg>
      <div class="chart-label">
        {h ? (
          <>
            <strong>{format(h.y)}</strong> <span>{h.label}</span>
            {h.pr && <span class="pr">PR</span>}
            {props.onPick && (
              <button class="link" onClick={() => props.onPick!(h.id)}>
                Open workout
              </button>
            )}
          </>
        ) : (
          <span class="muted">Each dot is a workout. The line tracks your best over the previous six weeks; gold dots are records.</span>
        )}
      </div>
    </div>
  );
}

/** Monotone cubic path through the points, so the trend reads as a curve without overshooting. */
function smoothPath(pts: [number, number][]): string {
  const n = pts.length;
  if (!n) return '';
  if (n < 3) return pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  const d: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    const dx = pts[i + 1][0] - pts[i][0] || 1e-6;
    d.push((pts[i + 1][1] - pts[i][1]) / dx);
  }
  const m: number[] = [d[0]];
  for (let i = 1; i < n - 1; i++) m.push(d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2);
  m.push(d[n - 2]);
  for (let i = 0; i < n - 1; i++) {
    if (d[i] === 0) {
      m[i] = 0;
      m[i + 1] = 0;
      continue;
    }
    const a = m[i] / d[i];
    const b = m[i + 1] / d[i];
    const s = a * a + b * b;
    if (s > 9) {
      const t = 3 / Math.sqrt(s);
      m[i] = t * a * d[i];
      m[i + 1] = t * b * d[i];
    }
  }
  let out = `M${pts[0][0].toFixed(1)},${pts[0][1].toFixed(1)}`;
  for (let i = 0; i < n - 1; i++) {
    const [x0, y0] = pts[i];
    const [x1, y1] = pts[i + 1];
    const h = (x1 - x0) / 3;
    out += ` C${(x0 + h).toFixed(1)},${(y0 + m[i] * h).toFixed(1)} ${(x1 - h).toFixed(1)},${(y1 - m[i + 1] * h).toFixed(1)} ${x1.toFixed(1)},${y1.toFixed(1)}`;
  }
  return out;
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

function timeTicks(x0: number, x1: number, width: number): { x: number; label: string }[] {
  const days = (x1 - x0) / 86_400_000;
  const out: { x: number; label: string }[] = [];
  const narrow = width < 480;
  const d = new Date(x0);
  d.setDate(1);
  d.setHours(0, 0, 0, 0);
  let stepMonths = days > 900 ? 6 : days > 400 ? 3 : days > 120 ? 1 : 0;
  if (narrow && stepMonths) stepMonths = days > 900 ? 12 : days > 400 ? 6 : 2;
  if (!stepMonths) {
    const n = narrow ? 3 : 4;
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
