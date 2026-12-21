import { useMemo } from 'preact/hooks';
import type { SearchIndex, WorkoutHit } from '../lib/search';
import type { SetRow, Unit } from '../lib/types';
import { fmtAgo, fmtDate, fmtSet, PR_LABEL, PR_SHORT } from '../lib/format';
import { WorkoutCard } from './WorkoutCard';

const shortName = (title: string) => title.replace(/\s*\(.*?\)\s*/g, ' ').replace(/\s+-\s+.*$/, '').trim().toLowerCase();

/** Example searches built from the lifts this person actually does, so every tap shows something. */
const bucket = (n: number) => Math.round(Math.log(Math.max(1, n)) / Math.log(1.25));

function rankExercises(index: SearchIndex) {
  return index.exercises
    .map((e) => {
      const rows = index.rowsByTemplate.get(e.templateId) ?? [];
      const sessions = new Set(rows.map((r) => r.workoutId)).size;
      const maxKg = rows.reduce((m, r) => Math.max(m, r.weightKg ?? 0), 0);
      const reps = rows.some((r) => r.reps);
      return { ...e, sessions, maxKg, reps };
    })
    // group exercises done about as often, then lead with the heavier lifts within each group
    .sort((a, b) => bucket(b.sessions) - bucket(a.sessions) || b.maxKg - a.maxKg || b.sets - a.sets);
}

function personalExamples(ranked: ReturnType<typeof rankExercises>, index: SearchIndex): string[] {
  const common = ranked.slice(0, 10);
  // lead with the big lifts: the heaviest of the exercises done most often
  const weighted = common.filter((e) => e.maxKg > 0).sort((a, b) => b.maxKg - a.maxKg).map((e) => shortName(e.title));
  const bodyweight = common.filter((e) => !e.maxKg && e.reps).map((e) => shortName(e.title));
  const uniq = (xs: string[]) => xs.filter((x, i) => x && xs.indexOf(x) === i);
  const w = uniq(weighted);
  const out: string[] = [];
  if (w[0]) out.push(`${w[0]} heaviest`);
  if (w[1]) out.push(`${w[1]} last 3 months`);
  out.push('pr this year');
  if (index.rows.some((r) => r.rpe)) out.push('@9 last month');
  if (index.rows.some((r) => r.note || r.workoutNote)) out.push('has:note');
  if (bodyweight[0]) out.push(`x10+ ${bodyweight[0]}`);
  else if (w[2]) out.push(`${w[2]} x8-12`);
  return out.slice(0, 6);
}

export function Home(props: { index: SearchIndex; unit: Unit; setInput: (s: string) => void; openWorkout: (id: string) => void }) {
  const { index, unit, setInput } = props;

  const data = useMemo(() => {
    const rows = index.rows;
    const workouts = index.byWorkout.size;
    const sets = rows.filter((r) => r.type !== 'warmup').length;
    const first = rows[0]?.date ?? Date.now();
    // newest records, one per exercise per workout
    const prs: SetRow[] = [];
    const seen = new Set<string>();
    for (let i = rows.length - 1; i >= 0 && prs.length < 6; i--) {
      const r = rows[i];
      if (!r.prs.length) continue;
      const k = `${r.workoutId}|${r.templateId}`;
      if (seen.has(k)) continue;
      seen.add(k);
      prs.push(r);
    }
    const recentIds = [...index.byWorkout.keys()].slice(-4).reverse();
    const recent: WorkoutHit[] = recentIds.map((id) => {
      const all = index.byWorkout.get(id)!;
      const exMap = new Map<number, WorkoutHit['exercises'][number]>();
      for (const s of all) {
        let e = exMap.get(s.exerciseIndex);
        if (!e) exMap.set(s.exerciseIndex, (e = { templateId: s.templateId, title: s.exercise, note: s.note, sets: [] }));
        e.sets.push(s);
      }
      return {
        workoutId: id,
        date: all[0].date,
        title: all[0].workoutTitle,
        description: all[0].workoutNote,
        exercises: [...exMap.values()],
        matched: new Set<string>(),
        score: 0,
      };
    });
    const prCount = rows.reduce((a, r) => a + (r.prs.length ? 1 : 0), 0);
    return { workouts, sets, first, prs, recent, prCount };
  }, [index]);

  const ranked = useMemo(() => rankExercises(index), [index]);
  const top = ranked.slice(0, 12);
  const examples = useMemo(() => personalExamples(ranked, index), [ranked, index]);
  const exQuery = (title: string) => `ex:${title.toLowerCase().replace(/\s+/g, '_')}`;

  return (
    <div class="home">
      <div class="stats">
        <div><strong>{data.workouts.toLocaleString()}</strong><small>workouts</small></div>
        <div><strong>{data.sets.toLocaleString()}</strong><small>working sets</small></div>
        <div><strong>{fmtDate(data.first, { year: true })}</strong><small>first workout</small></div>
        <div><strong>{data.prCount.toLocaleString()}</strong><small>records set</small></div>
      </div>

      <section>
        <h2>Jump to an exercise</h2>
        <div class="pills">
          {top.map((e) => (
            <button class="pill" onClick={() => setInput(exQuery(e.title))}>
              {e.title}
            </button>
          ))}
        </div>
      </section>

      <section>
        <h2>Or try a search</h2>
        <div class="pills">
          {examples.map((q) => (
            <button class="pill code" onClick={() => setInput(q)}>{q}</button>
          ))}
        </div>
      </section>

      {data.prs.length > 0 && (
        <section>
          <h2>
            Latest records <button class="link" onClick={() => setInput('pr')}>See all</button>
          </h2>
          <ul class="pr-list">
            {data.prs.map((r) => (
              <li>
                <button onClick={() => props.openWorkout(r.workoutId)} title={r.prs.map((p) => PR_LABEL[p]).join(', ')}>
                  <span class="ex-name">{r.exercise}</span>
                  <strong>{fmtSet(r, unit)}</strong>
                  <span class="pr-meta">
                    {r.prs.map((p) => (
                      <span class="tag">{PR_SHORT[p]}</span>
                    ))}
                    <time>{fmtAgo(r.date)}</time>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section>
        <h2>
          Latest workouts <button class="link" onClick={() => setInput('last 30 days')}>Last 30 days</button>
        </h2>
        <div class="workouts">
          {data.recent.map((w) => (
            <WorkoutCard w={w} unit={unit} terms={[]} onOpen={props.openWorkout} showAll />
          ))}
        </div>
      </section>
    </div>
  );
}
