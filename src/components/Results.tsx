import { useState } from 'preact/hooks';
import type { Query } from '../lib/query';
import type { SearchResult } from '../lib/search';
import type { SetRow, Unit } from '../lib/types';
import { fmtDate, fmtSet, setLabel } from '../lib/format';
import { fmtEstimate } from '../lib/units';
import { download, toCsv } from '../lib/csv';
import { FocusCard } from './FocusCard';
import { PrBadges, WorkoutCard, Highlight } from './WorkoutCard';

export type View = 'workouts' | 'sets' | 'exercises';

const PAGE = 30;

export function Results(props: {
  result: SearchResult;
  query: Query;
  unit: Unit;
  view: View;
  setView: (v: View) => void;
  setInput: (s: string) => void;
  openWorkout: (id: string) => void;
}) {
  const { result, query, unit, view, setView } = props;
  const [limit, setLimit] = useState(PAGE);
  const terms = [...query.phrases, ...query.noteWords, ...result.noteFallback];

  const nSets = result.rows.length;
  const nWorkouts = result.workouts.length;

  if (!nSets) {
    return (
      <div class="no-results">
        <h2>Nothing matches that yet</h2>
        <p>
          Try fewer filters, or check the chips above to see how your search was read.
          {query.weight && ' Weights match the unit you have selected at the top.'}
        </p>
      </div>
    );
  }

  return (
    <div class="results">
      {result.focus && (
        <FocusCard
          s={result.focus}
          unit={unit}
          openWorkout={props.openWorkout}
          others={result.matchedExercises.filter((e) => e.templateId !== result.focus!.templateId).slice(0, 4)}
          pickExercise={(title) => props.setInput(`ex:${title.toLowerCase().replace(/\s+/g, '_')}`)}
        />
      )}

      <div class="results-bar">
        <p>
          <strong>{nSets.toLocaleString()}</strong> set{nSets === 1 ? '' : 's'} in <strong>{nWorkouts.toLocaleString()}</strong>{' '}
          workout{nWorkouts === 1 ? '' : 's'}
          {result.noteFallback.length > 0 && <span class="muted"> · found in your notes</span>}
          <span class="muted"> · {result.ms < 1 ? '<1' : Math.round(result.ms)} ms</span>
        </p>
        <div class="tabs" role="tablist">
          {(['workouts', 'sets', 'exercises'] as View[]).map((v) => (
            <button role="tab" aria-selected={view === v} class={view === v ? 'on' : ''} onClick={() => { setView(v); setLimit(PAGE); }}>
              {v[0].toUpperCase() + v.slice(1)}
            </button>
          ))}
        </div>
        <button class="ghost small" onClick={() => download(`recall-${new Date().toISOString().slice(0, 10)}.csv`, toCsv(result.rows, unit))}>
          Export CSV
        </button>
      </div>

      {view === 'workouts' && (
        <div class="workouts">
          {result.workouts.slice(0, limit).map((w) => (
            <WorkoutCard w={w} unit={unit} terms={terms} onOpen={props.openWorkout} />
          ))}
        </div>
      )}

      {view === 'sets' && <SetsTable rows={result.rows.slice(0, limit * 4)} unit={unit} terms={terms} openWorkout={props.openWorkout} />}

      {view === 'exercises' && (
        <ul class="exercise-list">
          {result.matchedExercises.map((e) => (
            <li>
              <button onClick={() => props.setInput(`ex:${e.title.toLowerCase().replace(/\s+/g, '_')}`)}>
                <span>{e.title}</span>
                <small>{e.count} matching set{e.count === 1 ? '' : 's'}</small>
              </button>
            </li>
          ))}
        </ul>
      )}

      {((view === 'workouts' && nWorkouts > limit) || (view === 'sets' && nSets > limit * 4)) && (
        <button class="button more" onClick={() => setLimit(limit + PAGE)}>
          Show more
        </button>
      )}
    </div>
  );
}

function SetsTable({ rows, unit, terms, openWorkout }: { rows: SetRow[]; unit: Unit; terms: string[]; openWorkout: (id: string) => void }) {
  return (
    <div class="table-wrap">
      <table class="sets-table">
        <thead>
          <tr>
            <th>Date</th>
            <th>Exercise</th>
            <th>Set</th>
            <th>Result</th>
            <th>RPE</th>
            <th>Est. 1RM</th>
            <th>Note</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr onClick={() => openWorkout(r.workoutId)}>
              <td class="nowrap">{fmtDate(r.date, { year: true })}</td>
              <td>{r.exercise}</td>
              <td class={`n ${r.type}`}>{setLabel(r)}</td>
              <td class="nowrap">
                {fmtSet(r, unit)} <PrBadges r={r} />
              </td>
              <td>{r.rpe ?? ''}</td>
              <td class="nowrap">{fmtEstimate(r.e1rm, unit)}</td>
              <td class="note-cell">
                <Highlight text={r.note || r.workoutNote} terms={terms} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
