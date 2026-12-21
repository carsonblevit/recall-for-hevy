import type { SetRow, Unit } from './types';
import { fmtDistance, fmtDuration, fmtWeight } from './units';

export function fmtDate(ms: number, opts: { weekday?: boolean; year?: boolean } = {}): string {
  const d = new Date(ms);
  const showYear = opts.year ?? d.getFullYear() !== new Date().getFullYear();
  return d.toLocaleDateString(undefined, {
    weekday: opts.weekday ? 'short' : undefined,
    month: 'short',
    day: 'numeric',
    year: showYear ? 'numeric' : undefined,
  });
}

export function fmtAgo(ms: number): string {
  const days = Math.floor((Date.now() - ms) / 86_400_000);
  if (days <= 0) return 'today';
  if (days === 1) return 'yesterday';
  if (days < 14) return `${days} days ago`;
  if (days < 60) return `${Math.round(days / 7)} weeks ago`;
  if (days < 365 * 2) return `${Math.round(days / 30.4)} months ago`;
  return `${Math.round(days / 365)} years ago`;
}

export function setLabel(r: SetRow): string {
  return r.type === 'warmup' ? 'W' : r.type === 'dropset' ? 'D' : r.type === 'failure' ? 'F' : String(r.setNumber);
}

/** "225 lb × 5", "12 reps", "1:15", "5 km · 27:30" */
export function fmtSet(r: SetRow, unit: Unit): string {
  const parts: string[] = [];
  if (r.weightKg && r.reps) parts.push(`${fmtWeight(r.weightKg, unit)} × ${r.reps}`);
  else if (r.weightKg) parts.push(fmtWeight(r.weightKg, unit));
  else if (r.reps) parts.push(`${r.reps} rep${r.reps === 1 ? '' : 's'}`);
  if (r.distanceM) parts.push(fmtDistance(r.distanceM, unit));
  if (r.durationS) parts.push(fmtDuration(r.durationS));
  return parts.join(' · ') || '—';
}

export const PR_LABEL: Record<string, string> = {
  weight: 'Heaviest weight',
  e1rm: 'Best estimated 1RM',
  reps: 'Most reps',
  volume: 'Best set volume',
};

export const PR_SHORT: Record<string, string> = {
  weight: 'Heaviest',
  e1rm: 'Est. 1RM',
  reps: 'Most reps',
  volume: 'Volume',
};

export function titleCase(s: string): string {
  return s.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}
