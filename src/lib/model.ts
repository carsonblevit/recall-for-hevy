import type { HevyExerciseTemplate, HevyWorkout, PrKind, SetRow } from './types';

export function epley(weightKg: number | null, reps: number | null): number | null {
  if (!weightKg || weightKg <= 0 || !reps || reps < 1 || reps > 12) return null;
  return reps === 1 ? weightKg : weightKg * (1 + reps / 30);
}

/** Flattens workouts into set rows, oldest first, with PRs marked. */
export function buildRows(workouts: HevyWorkout[], templates: Map<string, HevyExerciseTemplate>): SetRow[] {
  const sorted = [...workouts].sort((a, b) => Date.parse(a.start_time) - Date.parse(b.start_time));
  const rows: SetRow[] = [];
  for (const w of sorted) {
    const date = Date.parse(w.start_time);
    for (const ex of w.exercises ?? []) {
      const t = templates.get(ex.exercise_template_id);
      let setNumber = 0;
      for (const s of ex.sets ?? []) {
        if (s.type !== 'warmup') setNumber++;
        const weightKg = s.weight_kg ?? null;
        const reps = s.reps ?? null;
        rows.push({
          id: `${w.id}:${ex.index}:${s.index}`,
          workoutId: w.id,
          workoutTitle: w.title ?? '',
          date,
          exerciseIndex: ex.index,
          exercise: ex.title,
          templateId: ex.exercise_template_id,
          muscle: t?.primary_muscle_group ?? '',
          secondaryMuscles: t?.secondary_muscle_groups ?? [],
          equipment: t?.equipment ?? '',
          exerciseType: t?.type ?? inferType(ex.sets),
          setIndex: s.index,
          setNumber: s.type === 'warmup' ? 0 : setNumber,
          type: s.type ?? 'normal',
          weightKg,
          reps,
          rpe: s.rpe ?? null,
          distanceM: s.distance_meters ?? null,
          durationS: s.duration_seconds ?? null,
          e1rm: s.type === 'warmup' ? null : epley(weightKg, reps),
          volumeKg: (weightKg ?? 0) * (reps ?? 0),
          note: ex.notes ?? '',
          workoutNote: w.description ?? '',
          prs: [],
        });
      }
    }
  }
  markPrs(rows);
  return rows;
}

function inferType(sets: { weight_kg: number | null; reps: number | null; distance_meters: number | null; duration_seconds: number | null }[]): string {
  if (sets.some((s) => s.weight_kg)) return 'weight_reps';
  if (sets.some((s) => s.distance_meters)) return 'distance_duration';
  if (sets.some((s) => s.duration_seconds) && !sets.some((s) => s.reps)) return 'duration';
  return 'reps_only';
}

/**
 * Marks, per exercise and per workout, the best set when it beats every earlier
 * workout. The first workout of an exercise sets a baseline and is not a PR.
 */
function markPrs(rows: SetRow[]) {
  const best = new Map<string, Record<PrKind, number>>();
  // rows are oldest first; group consecutive rows per workout+template
  const groups = new Map<string, SetRow[]>();
  const order: string[] = [];
  for (const r of rows) {
    if (r.type === 'warmup') continue;
    const k = `${r.workoutId}|${r.templateId}`;
    let g = groups.get(k);
    if (!g) {
      g = [];
      groups.set(k, g);
      order.push(k);
    }
    g.push(r);
  }
  for (const k of order) {
    const g = groups.get(k)!;
    const tid = g[0].templateId;
    const weighted = g.some((r) => (r.weightKg ?? 0) > 0);
    const metrics: Record<PrKind, (r: SetRow) => number> = {
      weight: (r) => (weighted ? r.weightKg ?? 0 : 0),
      e1rm: (r) => r.e1rm ?? 0,
      reps: (r) => (weighted ? 0 : r.reps ?? 0),
      volume: (r) => (weighted ? r.volumeKg : 0),
    };
    const prev = best.get(tid);
    const next = { ...(prev ?? { weight: 0, e1rm: 0, reps: 0, volume: 0 }) };
    for (const kind of Object.keys(metrics) as PrKind[]) {
      let top: SetRow | null = null;
      let topVal = 0;
      for (const r of g) {
        const v = metrics[kind](r);
        if (v > topVal + 1e-9) {
          topVal = v;
          top = r;
        }
      }
      if (!top) continue;
      if (prev && topVal > prev[kind] + 1e-9) top.prs.push(kind);
      next[kind] = Math.max(next[kind], topVal);
    }
    best.set(tid, next);
  }
}

export interface ExerciseSummary {
  templateId: string;
  title: string;
  muscle: string;
  equipment: string;
  exerciseType: string;
  sessions: number;
  sets: number;
  first: number;
  last: number;
  bestWeight: SetRow | null;
  bestE1rm: SetRow | null;
  bestReps: SetRow | null;
  bestVolume: SetRow | null;
  /** heaviest weight (kg) lifted for at least n reps, n = 1..12 */
  repMaxes: { reps: number; row: SetRow }[];
  /** one point per workout: top e1RM (or top weight / reps when no e1RM) */
  history: { date: number; workoutId: string; value: number; row: SetRow }[];
  weighted: boolean;
}

export function summarizeExercise(rows: SetRow[]): ExerciseSummary | null {
  const work = rows.filter((r) => r.type !== 'warmup');
  if (!rows.length) return null;
  const weighted = work.some((r) => (r.weightKg ?? 0) > 0);
  const pick = (f: (r: SetRow) => number) => {
    let top: SetRow | null = null;
    for (const r of work) if (f(r) > 0 && (!top || f(r) > f(top))) top = r;
    return top;
  };
  const repMaxes: ExerciseSummary['repMaxes'] = [];
  if (weighted) {
    for (let n = 1; n <= 12; n++) {
      let top: SetRow | null = null;
      for (const r of work) {
        if ((r.reps ?? 0) >= n && (r.weightKg ?? 0) > 0 && (!top || r.weightKg! > top.weightKg!)) top = r;
      }
      if (top) repMaxes.push({ reps: n, row: top });
    }
  }
  const byWorkout = new Map<string, SetRow>();
  const val = (r: SetRow) => (weighted ? r.e1rm ?? r.weightKg ?? 0 : r.reps ?? r.durationS ?? r.distanceM ?? 0);
  for (const r of work) {
    const cur = byWorkout.get(r.workoutId);
    if (!cur || val(r) > val(cur)) byWorkout.set(r.workoutId, r);
  }
  const history = [...byWorkout.values()]
    .filter((r) => val(r) > 0)
    .sort((a, b) => a.date - b.date)
    .map((r) => ({ date: r.date, workoutId: r.workoutId, value: val(r), row: r }));
  const dates = rows.map((r) => r.date);
  const latest = rows.reduce((a, b) => (b.date >= a.date ? b : a));
  return {
    templateId: rows[0].templateId,
    title: latest.exercise,
    muscle: rows[0].muscle,
    equipment: rows[0].equipment,
    exerciseType: rows[0].exerciseType,
    sessions: new Set(rows.map((r) => r.workoutId)).size,
    sets: work.length,
    first: Math.min(...dates),
    last: Math.max(...dates),
    bestWeight: weighted ? pick((r) => (r.weightKg ?? 0) + (r.reps ?? 0) * 1e-4) : null,
    bestE1rm: weighted ? pick((r) => r.e1rm ?? 0) : null,
    bestReps: pick((r) => r.reps ?? 0),
    bestVolume: weighted ? pick((r) => r.volumeKg) : null,
    repMaxes,
    history,
    weighted,
  };
}
