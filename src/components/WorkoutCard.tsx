import { useState } from 'preact/hooks';
import type { SetRow, Unit } from '../lib/types';
import { fmtDate, fmtSet, PR_LABEL, setLabel } from '../lib/format';
import type { WorkoutHit } from '../lib/search';

export function PrBadges({ r }: { r: SetRow }) {
  if (!r.prs.length) return null;
  return (
    <span class="pr" title={r.prs.map((p) => PR_LABEL[p]).join(', ')}>
      PR
    </span>
  );
}

export function SetLine({ r, unit, matched }: { r: SetRow; unit: Unit; matched: boolean }) {
  return (
    <li class={`set ${matched ? 'hit' : ''} ${r.type}`}>
      <span class="n">{setLabel(r)}</span>
      <span class="v">{fmtSet(r, unit)}</span>
      {r.rpe ? <span class="rpe">@{r.rpe}</span> : null}
      <PrBadges r={r} />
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
}) {
  const { w, unit, terms } = props;
  const [expanded, setExpanded] = useState(!!props.showAll);
  const hitExercises = w.exercises.filter((e) => e.sets.some((s) => w.matched.has(s.id)));
  const others = w.exercises.length - hitExercises.length;
  const shown = expanded ? w.exercises : hitExercises;
  return (
    <article class="workout">
      <header onClick={() => props.onOpen(w.workoutId)}>
        <div>
          <h3>{w.title || 'Workout'}</h3>
          <time>{fmtDate(w.date, { weekday: true, year: true })}</time>
        </div>
        <span class="open" aria-hidden="true">›</span>
      </header>
      {w.description && (
        <p class="desc">
          <Highlight text={w.description} terms={terms} />
        </p>
      )}
      {shown.map((e) => (
        <div class="ex">
          <h4>{e.title}</h4>
          {e.note && (
            <p class="note">
              <Highlight text={e.note} terms={terms} />
            </p>
          )}
          <ul class="sets">
            {e.sets.map((s) => (
              <SetLine r={s} unit={unit} matched={w.matched.has(s.id)} />
            ))}
          </ul>
        </div>
      ))}
      {!props.showAll && others > 0 && (
        <button class="link more" onClick={() => setExpanded(!expanded)}>
          {expanded ? 'Show only the matching exercises' : `Show the other ${others} exercise${others === 1 ? '' : 's'}`}
        </button>
      )}
    </article>
  );
}
