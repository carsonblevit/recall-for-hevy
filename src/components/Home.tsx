import { useMemo } from 'preact/hooks';
import type { SearchIndex, WorkoutHit } from '../lib/search';
import type { SetRow, Unit } from '../lib/types';
import { fmtAgo, fmtDate, fmtSet, PR_LABEL } from '../lib/format';
import { WorkoutCard } from './WorkoutCard';

const EXAMPLES = [
  'squat last 3 months',
  'pr this year',
  'deadlift heaviest',
  '@9 last month',
  'has:note',
  'x10+ pull up',
];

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
    for (let i = rows.length - 1; i >= 0 && prs.length < 8; i--) {
      const r = rows[i];
      if (!r.prs.length) continue;
      const k = `${r.workoutId}|${r.templateId}`;
      if (seen.has(k)) continue;
      seen.add(k);
      prs.push(r);
    }
    const recentIds = [...index.byWorkout.keys()].slice(-3).reverse();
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
    return { workouts, sets, first, prs, recent };
  }, [index]);

  const top = index.exercises.slice(0, 12);
  const exQuery = (title: string) => `ex:${title.toLowerCase().replace(/\s+/g, '_')}`;

  return (
    <div class="home">
      <div class="stats">
        <div><strong>{data.workouts.toLocaleString()}</strong><small>workouts</small></div>
        <div><strong>{data.sets.toLocaleString()}</strong><small>working sets</small></div>
        <div><strong>{fmtDate(data.first, { year: true })}</strong><small>first workout</small></div>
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
          {EXAMPLES.map((q) => (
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
                <button onClick={() => props.openWorkout(r.workoutId)}>
                  <span class="ex-name">{r.exercise}</span>
                  <strong>{fmtSet(r, unit)}</strong>
                  <small>
                    {r.prs.map((p) => PR_LABEL[p]).join(', ')} · {fmtAgo(r.date)}
                  </small>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section>
        <h2>Latest workouts</h2>
        <div class="workouts">
          {data.recent.map((w) => (
            <WorkoutCard w={w} unit={unit} terms={[]} onOpen={props.openWorkout} showAll />
          ))}
        </div>
      </section>
    </div>
  );
}
