import { useState } from 'preact/hooks';
import type { SetRow, Unit } from '../lib/types';
import { fmtDate, fmtSet, PR_LABEL } from '../lib/format';
import type { WorkoutHit } from '../lib/search';

export function PrBadges({ r }: { r: SetRow }) {
  if (!r.prs.length) return null;
  return (
    <span class="pr" title={r.prs.map((p) => PR_LABEL[p]).join(', ')}>
      PR
    </span>
  );
}

const TYPE_MARK: Record<string, string> = { warmup: 'W', dropset: 'D', failure: 'F' };
const TYPE_NAME: Record<string, string> = { warmup: 'Warm-up', dropset: 'Drop set', failure: 'Set to failure' };

/** One set as a compact pill: "225 lb × 5 @8", with its set type and records marked. */
export function SetPill({ r, unit, state }: { r: SetRow; unit: Unit; state: 'hit' | 'dim' | 'plain' }) {
  const mark = TYPE_MARK[r.type];
  const title = [
    TYPE_NAME[r.type] ?? `Set ${r.setNumber}`,
    r.rpe ? `RPE ${r.rpe}` : '',
    r.prs.length ? r.prs.map((p) => PR_LABEL[p]).join(', ') : '',
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    <li class={`setpill ${state} ${r.type} ${r.prs.length ? 'is-pr' : ''}`} title={title}>
      {mark && <span class="mark">{mark}</span>}
      <span class="v">{fmtSet(r, unit)}</span>
      {r.rpe ? <span class="rpe">@{r.rpe}</span> : null}
      {r.prs.length > 0 && <span class="star">PR</span>}
    </li>
  );
}

export function Highlight({ text, terms }: { text: string; terms: string[] }) {
  const ts = terms.filter((t) => t.length > 1);
  if (!ts.length || !text) return <>{text}</>;
  const re = new RegExp(`(${ts.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`, 'ig');
  const parts = text.split(re);
  return <>{parts.map((p, i) => (i % 2 ? <mark>{p}</mark> : p))}</>;
}

/** One workout with its matching exercises open and the rest folded away. */
export function WorkoutCard(props: {
  w: WorkoutHit;
  unit: Unit;
  terms: string[];
  onOpen: (id: string) => void;
  showAll?: boolean;
  bare?: boolean;
}) {
  const { w, unit, terms } = props;
  const [expanded, setExpanded] = useState(!!props.showAll);
  const searching = w.matched.size > 0;
  const hitExercises = searching ? w.exercises.filter((e) => e.sets.some((s) => w.matched.has(s.id))) : w.exercises;
  const others = w.exercises.length - hitExercises.length;
  const shown = expanded ? w.exercises : hitExercises;
  return (
    <article class={`workout ${props.bare ? 'bare' : ''}`}>
      {!props.bare && (
        <button class="workout-head" onClick={() => props.onOpen(w.workoutId)}>
          <h3>{w.title || 'Workout'}</h3>
          <time>{fmtDate(w.date, { weekday: true, year: true })}</time>
          <span class="open" aria-hidden="true">
            <svg width="16" height="16" viewBox="0 0 16 16">
              <path d="M6 3.5 10.5 8 6 12.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" />
            </svg>
          </span>
        </button>
      )}
      {w.description && (
        <p class="desc">
          <Highlight text={w.description} terms={terms} />
        </p>
      )}
      <div class="ex-list">
        {shown.map((e) => {
          const nHit = searching ? e.sets.filter((s) => w.matched.has(s.id)).length : 0;
          const exHit = nHit > 0;
          // only mark sets when the search picked some of them out; if every set matched, marking adds noise
          const partial = exHit && nHit < e.sets.length;
          return (
            <div class={`ex ${searching && !exHit ? 'faded' : ''}`}>
              <div class="ex-name">
                <h4>{e.title}</h4>
                {e.note && (
                  <p class="note">
                    <Highlight text={e.note} terms={terms} />
                  </p>
                )}
              </div>
              <ul class="setpills">
                {e.sets.map((s) => (
                  <SetPill r={s} unit={unit} state={!partial ? 'plain' : w.matched.has(s.id) ? 'hit' : 'dim'} />
                ))}
              </ul>
            </div>
          );
        })}
      </div>
      {!props.showAll && others > 0 && (
        <button class="link more" onClick={() => setExpanded(!expanded)}>
          {expanded ? 'Show only the matching exercises' : `Show ${others} more exercise${others === 1 ? '' : 's'} from this workout`}
        </button>
      )}
    </article>
  );
}
