import type { Query, SortKey } from './query';
import type { SetRow } from './types';
import { summarizeExercise, type ExerciseSummary } from './model';

export interface ExerciseInfo {
  templateId: string;
  title: string;
  muscle: string;
  equipment: string;
  sets: number;
  last: number;
}

export interface SearchIndex {
  rows: SetRow[]; // oldest first
  byWorkout: Map<string, SetRow[]>;
  exercises: ExerciseInfo[]; // most used first
  rowsByTemplate: Map<string, SetRow[]>;
  exHay: Map<string, Hay>; // by templateId: exercise name, muscle, equipment
  titleHay: Map<string, Hay>; // by workoutId: workout title
}

interface Hay {
  tokens: string[];
  compact: string;
}

const SYNONYMS: Record<string, string[]> = {
  ohp: ['overhead press', 'shoulder press', 'military press'],
  rdl: ['romanian deadlift'],
  sldl: ['stiff leg deadlift'],
  dl: ['deadlift'],
  db: ['dumbbell'],
  bb: ['barbell'],
  kb: ['kettlebell'],
  bw: ['bodyweight'],
  quads: ['quadriceps'],
  quad: ['quadriceps'],
  hams: ['hamstrings'],
  hammies: ['hamstrings'],
  delts: ['shoulders'],
  shoulder: ['shoulders'],
  abs: ['abdominals'],
  core: ['abdominals'],
  pecs: ['chest'],
  tris: ['triceps'],
  bis: ['biceps'],
  glute: ['glutes'],
  lat: ['lats'],
  traps: ['traps'],
  legs: ['quadriceps', 'hamstrings', 'glutes', 'calves', 'leg'],
  leg: ['leg', 'quadriceps', 'hamstrings'],
  back: ['back', 'lats', 'upper back', 'lower back'],
  arms: ['biceps', 'triceps', 'forearms'],
  pullup: ['pull up'],
  pullups: ['pull up'],
  chinup: ['chin up'],
  chinups: ['chin up'],
  pushup: ['push up'],
  pushups: ['push up'],
  hip: ['hip'],
  bench: ['bench'],
};

export function normalize(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/_/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function makeHay(parts: string[]): Hay {
  const text = normalize(parts.join(' '));
  return { tokens: text.split(' ').filter(Boolean), compact: text.replace(/ /g, '') };
}

export function buildIndex(rows: SetRow[]): SearchIndex {
  const byWorkout = new Map<string, SetRow[]>();
  const rowsByTemplate = new Map<string, SetRow[]>();
  const exHay = new Map<string, Hay>();
  const titleHay = new Map<string, Hay>();
  for (const r of rows) {
    let w = byWorkout.get(r.workoutId);
    if (!w) byWorkout.set(r.workoutId, (w = []));
    w.push(r);
    let t = rowsByTemplate.get(r.templateId);
    if (!t) rowsByTemplate.set(r.templateId, (t = []));
    t.push(r);
    if (!exHay.has(r.templateId)) exHay.set(r.templateId, makeHay([r.exercise, r.muscle, r.equipment]));
    if (!titleHay.has(r.workoutId)) titleHay.set(r.workoutId, makeHay([r.workoutTitle]));
  }
  const exercises: ExerciseInfo[] = [];
  for (const [templateId, rs] of rowsByTemplate) {
    const latest = rs[rs.length - 1];
    exercises.push({
      templateId,
      title: latest.exercise,
      muscle: latest.muscle,
      equipment: latest.equipment,
      sets: rs.filter((r) => r.type !== 'warmup').length,
      last: latest.date,
    });
  }
  exercises.sort((a, b) => b.sets - a.sets);
  return { rows, byWorkout, exercises, rowsByTemplate, exHay, titleHay };
}

function expand(word: string): string[] {
  return [word, ...(SYNONYMS[word] ?? [])];
}

function wordMatches(h: Hay, word: string): boolean {
  for (const w of expand(word)) {
    const n = normalize(w);
    if (!n) continue;
    if (n.includes(' ')) {
      if (h.compact.includes(n.replace(/ /g, ''))) return true;
      continue;
    }
    if (n.length <= 2) {
      if (h.tokens.includes(n)) return true;
    } else if (h.tokens.some((t) => t.startsWith(n)) || (n.length >= 5 && h.compact.includes(n))) {
      return true;
    }
  }
  return false;
}

function textIncludes(r: SetRow, needle: string): boolean {
  const n = needle.toLowerCase();
  return (
    r.note.toLowerCase().includes(n) ||
    r.workoutNote.toLowerCase().includes(n) ||
    r.workoutTitle.toLowerCase().includes(n) ||
    r.exercise.toLowerCase().includes(n)
  );
}

function inRange(v: number | null, r: { min?: number; max?: number } | undefined): boolean {
  if (!r) return true;
  if (v === null || v === undefined) return false;
  if (r.min !== undefined && v < r.min) return false;
  if (r.max !== undefined && v > r.max) return false;
  return true;
}

export interface WorkoutHit {
  workoutId: string;
  date: number;
  title: string;
  description: string;
  exercises: { templateId: string; title: string; note: string; sets: SetRow[] }[];
  matched: Set<string>;
  score: number;
}

export interface SearchResult {
  rows: SetRow[];
  workouts: WorkoutHit[];
  focus: ExerciseSummary | null;
  matchedExercises: { templateId: string; title: string; count: number }[];
  /** words that matched no exercise, muscle or workout title and were looked up in notes instead */
  noteFallback: string[];
  empty: boolean;
  ms: number;
}

export function isEmptyQuery(q: Query): boolean {
  return (
    !q.words.length && !q.phrases.length && !q.exclude.length && !q.noteWords.length && !q.exercise.length &&
    !q.weight && !q.reps && !q.rpe && !q.types.length && !q.muscles.length && !q.equipment.length &&
    q.from === undefined && q.to === undefined && !q.prOnly && !q.hasNote
  );
}

export function search(index: SearchIndex, q: Query): SearchResult {
  const t0 = performance.now();
  const empty = isEmptyQuery(q);

  // Each word is first tried as an exercise, muscle or equipment name, then as a
  // workout title ("push day"), and only then looked up in notes ("knee").
  const exWordsFree: string[] = [];
  const titleWords: string[] = [];
  const noteFallback: string[] = [];
  const anyMatch = (m: Map<string, Hay>, w: string) => {
    for (const h of m.values()) if (wordMatches(h, w)) return true;
    return false;
  };
  for (const w of q.words) {
    if (anyMatch(index.exHay, w)) exWordsFree.push(w);
    else if (anyMatch(index.titleHay, w)) titleWords.push(w);
    else noteFallback.push(w);
  }
  const exWords = q.exercise.map(normalize);
  // ex:"exact name" picks that one exercise when such a name exists
  const exactNames = new Set(index.exercises.map((e) => normalize(e.title)));
  const muscles = q.muscles.map(normalize);
  const equipment = q.equipment.map(normalize);

  const exOk = new Map<string, boolean>();
  const exerciseMatches = (r: SetRow): boolean => {
    let ok = exOk.get(r.templateId);
    if (ok === undefined) {
      const h = index.exHay.get(r.templateId)!;
      const name = makeHay([r.exercise]);
      ok =
        exWordsFree.every((w) => wordMatches(h, w)) &&
        !q.exclude.some((w) => wordMatches(h, w)) &&
        exWords.every((w) => (exactNames.has(w) ? normalize(r.exercise) === w : wordMatches(name, w))) &&
        muscles.every((m) => wordMatches(makeHay([r.muscle, ...r.secondaryMuscles]), m)) &&
        equipment.every((e) => wordMatches(makeHay([r.equipment]), e));
      exOk.set(r.templateId, ok);
    }
    return ok;
  };
  const titleOk = new Map<string, boolean>();
  const titleMatches = (r: SetRow): boolean => {
    if (!titleWords.length && !q.exclude.length) return true;
    let ok = titleOk.get(r.workoutId);
    if (ok === undefined) {
      const h = index.titleHay.get(r.workoutId)!;
      ok = titleWords.every((w) => wordMatches(h, w)) && !q.exclude.some((w) => wordMatches(h, w));
      titleOk.set(r.workoutId, ok);
    }
    return ok;
  };
  const hayOk = (r: SetRow) => exerciseMatches(r) && titleMatches(r);

  const rows: SetRow[] = [];
  if (!empty) {
    for (const r of index.rows) {
      if (q.from !== undefined && r.date < q.from) continue;
      if (q.to !== undefined && r.date >= q.to) continue;
      if (q.types.length && !q.types.includes(r.type)) continue;
      if (q.prOnly && !r.prs.length) continue;
      if (!inRange(r.weightKg, q.weight)) continue;
      if (!inRange(r.reps, q.reps)) continue;
      if (!inRange(r.rpe, q.rpe)) continue;
      if (q.hasNote && !r.note && !r.workoutNote) continue;
      if (!hayOk(r)) continue;
      if (q.phrases.length && !q.phrases.every((p) => textIncludes(r, p))) continue;
      const notes = [...q.noteWords, ...noteFallback];
      if (notes.length && !notes.every((n) => (r.note + ' ' + r.workoutNote).toLowerCase().includes(n.toLowerCase()))) continue;
      rows.push(r);
    }
  }

  const sort: SortKey = q.sort ?? 'recent';
  const key = sortValue(sort);
  rows.sort((a, b) => key(b) - key(a) || b.date - a.date || a.setIndex - b.setIndex);

  // group by workout, keeping the order of each workout's best-ranked set
  const workouts: WorkoutHit[] = [];
  const seen = new Map<string, WorkoutHit>();
  for (const r of rows) {
    let w = seen.get(r.workoutId);
    if (!w) {
      const all = index.byWorkout.get(r.workoutId) ?? [];
      w = {
        workoutId: r.workoutId,
        date: r.date,
        title: r.workoutTitle,
        description: r.workoutNote,
        exercises: [],
        matched: new Set(),
        score: key(r),
      };
      const exMap = new Map<number, WorkoutHit['exercises'][number]>();
      for (const s of all) {
        let e = exMap.get(s.exerciseIndex);
        if (!e) exMap.set(s.exerciseIndex, (e = { templateId: s.templateId, title: s.exercise, note: s.note, sets: [] }));
        e.sets.push(s);
      }
      w.exercises = [...exMap.entries()].sort((a, b) => a[0] - b[0]).map(([, e]) => e);
      seen.set(r.workoutId, w);
      workouts.push(w);
    }
    w.matched.add(r.id);
  }

  const counts = new Map<string, { templateId: string; title: string; count: number }>();
  for (const r of rows) {
    const c = counts.get(r.templateId);
    if (c) c.count++;
    else counts.set(r.templateId, { templateId: r.templateId, title: r.exercise, count: 1 });
  }
  const matchedExercises = [...counts.values()].sort((a, b) => b.count - a.count);

  // If the search is about one exercise, show its records and progress on top.
  let focus: ExerciseSummary | null = null;
  const textual = exWordsFree.length || exWords.length;
  const typed = normalize(exWordsFree.join(' '));
  const base = (t: string) => normalize(t.replace(/\(.*?\)/g, ''));
  const startsWith = typed ? matchedExercises.filter((e) => base(e.title).startsWith(typed)) : [];
  const named = typed
    ? (matchedExercises.find((e) => base(e.title) === typed) ??
      (startsWith.length === 1 || (startsWith.length > 1 && startsWith[0].count >= startsWith[1].count * 2) ? startsWith[0] : undefined))
    : undefined;
  if (named) {
    focus = summarizeExercise(index.rowsByTemplate.get(named.templateId) ?? []);
  } else if (textual && matchedExercises.length === 1) {
    focus = summarizeExercise(index.rowsByTemplate.get(matchedExercises[0].templateId) ?? []);
  } else if (textual && matchedExercises.length > 1) {
    // a word that is the start of one exercise's name and is used far more than the rest
    const top = matchedExercises[0];
    const second = matchedExercises[1];
    if (top.count >= second.count * 2) {
      focus = summarizeExercise(index.rowsByTemplate.get(top.templateId) ?? []);
    }
  }

  return { rows, workouts, focus, matchedExercises, noteFallback, empty, ms: performance.now() - t0 };
}

function sortValue(sort: SortKey): (r: SetRow) => number {
  switch (sort) {
    case 'oldest':
      return (r) => -r.date;
    case 'heaviest':
      return (r) => r.weightKg ?? -1;
    case 'e1rm':
      return (r) => r.e1rm ?? -1;
    case 'reps':
      return (r) => r.reps ?? -1;
    case 'volume':
      return (r) => r.volumeKg;
    default:
      return (r) => r.date;
  }
}

/** Exercise names that start with or contain what is being typed, for the suggestion list. */
export function suggestExercises(index: SearchIndex, partial: string, limit = 6): ExerciseInfo[] {
  const n = normalize(partial);
  if (n.length < 2) return [];
  const words = n.split(' ');
  return index.exercises
    .filter((e) => {
      const h = makeHay([e.title, e.muscle, e.equipment]);
      return words.every((w) => wordMatches(h, w));
    })
    .slice(0, limit);
}
