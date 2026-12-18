/**
 * Sample training history so anyone can try the app without connecting an account.
 * About two and a half years of an upper/lower split, generated the same way every time.
 */
import type { HevyExerciseTemplate, HevySet, HevyWorkout, SetType } from './types';

function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const LB = 0.45359237;
const T = (id: string, title: string, muscle: string, equipment: string, type = 'weight_reps', secondary: string[] = []): HevyExerciseTemplate => ({
  id, title, type, primary_muscle_group: muscle, secondary_muscle_groups: secondary, equipment, is_custom: false,
});

export const DEMO_TEMPLATES: HevyExerciseTemplate[] = [
  T('D0000001', 'Bench Press (Barbell)', 'chest', 'barbell', 'weight_reps', ['triceps', 'shoulders']),
  T('D0000002', 'Incline Bench Press (Dumbbell)', 'chest', 'dumbbell', 'weight_reps', ['shoulders']),
  T('D0000003', 'Overhead Press (Barbell)', 'shoulders', 'barbell', 'weight_reps', ['triceps']),
  T('D0000004', 'Lateral Raise (Dumbbell)', 'shoulders', 'dumbbell'),
  T('D0000005', 'Triceps Pushdown (Cable)', 'triceps', 'cable'),
  T('D0000006', 'Squat (Barbell)', 'quadriceps', 'barbell', 'weight_reps', ['glutes', 'hamstrings']),
  T('D0000007', 'Romanian Deadlift (Barbell)', 'hamstrings', 'barbell', 'weight_reps', ['glutes', 'lower_back']),
  T('D0000008', 'Leg Press (Machine)', 'quadriceps', 'machine', 'weight_reps', ['glutes']),
  T('D0000009', 'Seated Leg Curl (Machine)', 'hamstrings', 'machine'),
  T('D0000010', 'Standing Calf Raise (Machine)', 'calves', 'machine'),
  T('D0000011', 'Deadlift (Barbell)', 'lower_back', 'barbell', 'weight_reps', ['hamstrings', 'glutes', 'traps']),
  T('D0000012', 'Pull Up', 'lats', 'none', 'bodyweight_reps', ['biceps']),
  T('D0000013', 'Lat Pulldown (Cable)', 'lats', 'cable', 'weight_reps', ['biceps']),
  T('D0000014', 'Bent Over Row (Barbell)', 'upper_back', 'barbell', 'weight_reps', ['lats', 'biceps']),
  T('D0000015', 'Seated Cable Row - V Grip (Cable)', 'upper_back', 'cable', 'weight_reps', ['lats']),
  T('D0000016', 'Bicep Curl (Dumbbell)', 'biceps', 'dumbbell'),
  T('D0000017', 'Hammer Curl (Dumbbell)', 'biceps', 'dumbbell', 'weight_reps', ['forearms']),
  T('D0000018', 'Plank', 'abdominals', 'none', 'duration'),
  T('D0000019', 'Running', 'cardio', 'none', 'distance_duration'),
  T('D0000020', 'Hip Thrust (Barbell)', 'glutes', 'barbell', 'weight_reps', ['hamstrings']),
];

const byId = new Map(DEMO_TEMPLATES.map((t) => [t.id, t]));

interface Lift {
  id: string;
  start: number; // estimated 1RM in lb at the start
  end: number; // and at the end
  scheme: [sets: number, reps: number][];
  step: number; // plate step in lb
  warmups?: boolean;
  rpe?: boolean;
}

const UPPER_A: Lift[] = [
  { id: 'D0000001', start: 195, end: 265, scheme: [[3, 5]], step: 5, warmups: true, rpe: true },
  { id: 'D0000014', start: 170, end: 215, scheme: [[3, 8]], step: 5 },
  { id: 'D0000002', start: 60, end: 85, scheme: [[3, 10]], step: 5 },
  { id: 'D0000004', start: 25, end: 35, scheme: [[3, 15]], step: 2.5 },
  { id: 'D0000005', start: 70, end: 95, scheme: [[3, 12]], step: 5 },
];
const LOWER_A: Lift[] = [
  { id: 'D0000006', start: 255, end: 345, scheme: [[3, 5]], step: 5, warmups: true, rpe: true },
  { id: 'D0000007', start: 205, end: 275, scheme: [[3, 8]], step: 5 },
  { id: 'D0000009', start: 110, end: 140, scheme: [[3, 12]], step: 5 },
  { id: 'D0000010', start: 180, end: 230, scheme: [[4, 12]], step: 10 },
  { id: 'D0000018', start: 0, end: 0, scheme: [[3, 1]], step: 1 },
];
const UPPER_B: Lift[] = [
  { id: 'D0000003', start: 120, end: 160, scheme: [[3, 6]], step: 5, warmups: true, rpe: true },
  { id: 'D0000012', start: 0, end: 0, scheme: [[3, 8]], step: 1 },
  { id: 'D0000013', start: 150, end: 185, scheme: [[3, 10]], step: 5 },
  { id: 'D0000015', start: 140, end: 175, scheme: [[3, 10]], step: 5 },
  { id: 'D0000016', start: 35, end: 45, scheme: [[3, 10]], step: 5 },
  { id: 'D0000017', start: 35, end: 45, scheme: [[2, 12]], step: 5 },
];
const LOWER_B: Lift[] = [
  { id: 'D0000011', start: 315, end: 425, scheme: [[1, 5], [2, 3]], step: 5, warmups: true, rpe: true },
  { id: 'D0000008', start: 400, end: 560, scheme: [[3, 10]], step: 10 },
  { id: 'D0000020', start: 225, end: 335, scheme: [[3, 8]], step: 10 },
  { id: 'D0000010', start: 180, end: 230, scheme: [[3, 15]], step: 10 },
];

const NOTES: Record<string, string[]> = {
  D0000001: ['Paused reps, 1 second on the chest', 'Slow off the chest today', 'Elbows flared, focus on tucking', 'Spotter helped on the last rep', 'Felt fast, bar speed great', 'Shoulder a bit cranky, cut the last set short'],
  D0000002: ['Bench set one notch lower', 'Shoulder a bit cranky, kept it light'],
  D0000003: ['Strict, no leg drive', 'Felt fast, bar speed great', 'Low back arching, squeeze glutes'],
  D0000006: ['Left knee felt tight, kept depth a bit high', 'New belt, felt solid', 'Knee sleeves, much better', 'Tempo 3-1-1', 'Felt fast, bar speed great'],
  D0000007: ['Used straps', 'Hamstrings still sore from Saturday', 'Grip gave out on the last set, use straps next time'],
  D0000011: ['Used straps', 'New belt, felt solid', 'Low back tired, stopped at 2 sets', 'Grip gave out on the last set, use straps next time', 'Hook grip all sets'],
  D0000012: ['Added a pause at the top', 'Wide grip'],
  D0000008: ['Left knee felt tight, kept range short', 'Feet higher on the platform'],
  D0000020: ['Pad helped, no hip bruising', 'Paused at the top'],
};


const WORKOUT_NOTES = [
  'Gym was packed',
  'Morning session before work',
  'Hotel gym, limited dumbbells',
  'Felt great after the deload',
  'Short on time, skipped accessories',
  'Slept badly, kept it light',
  'Training with Sam',
];

function round(v: number, step: number) {
  return Math.max(step, Math.round(v / step) * step);
}

export function demoWorkouts(): HevyWorkout[] {
  const rand = rng(20241);
  const pick = <T,>(arr: T[]) => arr[Math.floor(rand() * arr.length)];
  const start = new Date(2024, 5, 3); // Mon 3 Jun 2024
  const end = new Date(2026, 11, 17);
  const span = +end - +start;
  const workouts: HevyWorkout[] = [];
  let n = 0;
  const plan: [number, string, Lift[]][] = [
    [0, 'Upper A', UPPER_A],
    [1, 'Lower A', LOWER_A],
    [3, 'Upper B', UPPER_B],
    [5, 'Lower B', LOWER_B],
  ];
  for (let week = 0; ; week++) {
    const monday = new Date(+start + week * 7 * 86_400_000);
    if (+monday > +end) break;
    const deload = week % 9 === 8;
    const skipWeek = rand() < 0.06;
    for (const [offset, title, lifts] of plan) {
      const day = new Date(+monday + offset * 86_400_000);
      if (+day > +end || skipWeek || rand() < 0.07) continue;
      const progress = Math.min(1, (+day - +start) / span);
      // strength rises fast at first, then slows down
      const curve = Math.sqrt(progress) * 0.85 + progress * 0.15;
      const hour = 6 + Math.floor(rand() * 13);
      day.setHours(hour, Math.floor(rand() * 60));
      const exercises = lifts.map((lift, exIndex) => {
        const t = byId.get(lift.id)!;
        const sets: HevySet[] = [];
        const push = (type: SetType, lb: number | null, reps: number | null, extra: Partial<HevySet> = {}) =>
          sets.push({
            index: sets.length, type, weight_kg: lb === null ? null : Math.round(lb * LB * 1000) / 1000, reps,
            distance_meters: null, duration_seconds: null, rpe: null, ...extra,
          });
        if (t.type === 'duration') {
          for (let i = 0; i < 3; i++) push('normal', null, null, { duration_seconds: 45 + Math.round(curve * 45) + 15 * Math.floor(rand() * 2) });
        } else if (t.type === 'bodyweight_reps') {
          const base = 6 + Math.round(curve * 6);
          for (let i = 0; i < 3; i++) push(i === 2 && rand() < 0.4 ? 'failure' : 'normal', null, Math.max(3, base - i - Math.floor(rand() * 2)));
        } else {
          const oneRm = (lift.start + (lift.end - lift.start) * curve) * (1 + (rand() - 0.5) * 0.04) * (deload ? 0.85 : 1);
          if (lift.warmups) {
            push('warmup', round(oneRm * 0.45, lift.step), 8);
            push('warmup', round(oneRm * 0.65, lift.step), 3);
          }
          let firstWork = true;
          // every ninth week, a heavy single and triple on the main lifts
          if (lift.warmups && week % 9 === 0 && week > 0) {
            push('normal', round(oneRm * 0.95, lift.step), 1, { rpe: 9 });
            push('normal', round(oneRm * 0.88, lift.step), 3, { rpe: 8.5 });
            firstWork = false;
          }
          for (const [count, reps] of lift.scheme) {
            const pct = 1 / (1 + reps / 30) * 0.97;
            const w = round(oneRm * pct, lift.step);
            for (let i = 0; i < count; i++) {
              const missed = rand() < 0.08 && i === count - 1 ? 1 + Math.floor(rand() * 2) : 0;
              const extraRep = rand() < 0.12 && i === count - 1 ? 1 : 0;
              const r = Math.max(1, reps - missed + extraRep);
              const rpe = lift.rpe && firstWork && progress > 0.25 ? Math.min(10, Math.round((7.5 + rand() * 2) * 2) / 2) : null;
              push('normal', w, r, { rpe });
              firstWork = false;
            }
          }
          if (lift.id === 'D0000004' && rand() < 0.3) push('dropset', round(oneRm * 0.6, lift.step), 12);
          if ((lift.id === 'D0000016' || lift.id === 'D0000005') && rand() < 0.25) {
            const last = sets[sets.length - 1];
            last.type = 'failure';
          }
        }
        return {
          index: exIndex,
          title: t.title,
          notes: NOTES[lift.id] && rand() < 0.09 ? pick(NOTES[lift.id]) : '',
          exercise_template_id: t.id,
          superset_id: null,
          sets,
        };
      });
      const iso = day.toISOString();
      const endIso = new Date(+day + (55 + Math.floor(rand() * 35)) * 60_000).toISOString();
      workouts.push({
        id: demoId(n++),
        title,
        routine_id: null,
        description: deload && offset === 0 ? 'Deload week' : rand() < 0.08 ? pick(WORKOUT_NOTES) : '',
        start_time: iso,
        end_time: endIso,
        updated_at: endIso,
        created_at: endIso,
        exercises,
      });
    }
    // an easy run on some Sundays
    const sunday = new Date(+monday + 6 * 86_400_000);
    if (+sunday <= +end && rand() < 0.45) {
      sunday.setHours(8, 30);
      const km = 4 + Math.round(rand() * 6);
      const pace = 330 - Math.round(((+sunday - +start) / span) * 30) + Math.round(rand() * 20); // seconds per km
      const iso = sunday.toISOString();
      const endIso = new Date(+sunday + km * pace * 1000).toISOString();
      workouts.push({
        id: demoId(n++),
        title: 'Easy run',
        routine_id: null,
        description: rand() < 0.2 ? 'Along the river' : '',
        start_time: iso,
        end_time: endIso,
        updated_at: endIso,
        created_at: endIso,
        exercises: [
          {
            index: 0, title: 'Running', notes: '', exercise_template_id: 'D0000019', superset_id: null,
            sets: [{ index: 0, type: 'normal', weight_kg: null, reps: null, distance_meters: km * 1000, duration_seconds: km * pace, rpe: null }],
          },
        ],
      });
    }
  }
  return workouts;
}

function demoId(n: number): string {
  const hex = n.toString(16).padStart(12, '0');
  return `00000000-0000-4000-8000-${hex}`;
}
