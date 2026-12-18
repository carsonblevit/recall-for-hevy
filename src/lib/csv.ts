import type { SetRow, Unit } from './types';
import { fromKg } from './units';

export function toCsv(rows: SetRow[], unit: Unit): string {
  const head = ['date', 'workout', 'exercise', 'set', 'type', `weight_${unit}`, 'reps', 'rpe', 'distance_m', 'duration_s', `e1rm_${unit}`, 'prs', 'note'];
  const esc = (v: unknown) => {
    const s = v === null || v === undefined ? '' : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const num = (kg: number | null) => (kg ? Math.round(fromKg(kg, unit) * 10) / 10 : '');
  const lines = rows.map((r) =>
    [
      new Date(r.date).toISOString().slice(0, 16).replace('T', ' '),
      r.workoutTitle, r.exercise, r.setNumber || 'W', r.type, num(r.weightKg), r.reps ?? '', r.rpe ?? '',
      r.distanceM ?? '', r.durationS ?? '', num(r.e1rm), r.prs.join(' '), r.note,
    ].map(esc).join(','),
  );
  return [head.join(','), ...lines].join('\n');
}

export function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
