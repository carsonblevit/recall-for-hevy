import type { ExerciseSummary } from '../lib/model';
import type { SetRow, Unit } from '../lib/types';
import { fmtDate, fmtAgo, fmtSet, titleCase } from '../lib/format';
import { fmtEstimate, fmtWeight, fromKg } from '../lib/units';
import { LineChart } from './Chart';

export function FocusCard(props: { s: ExerciseSummary; unit: Unit; openWorkout: (id: string) => void }) {
  const { s, unit, openWorkout } = props;
  const tiles: { label: string; row: SetRow | null; value: (r: SetRow) => string }[] = s.weighted
    ? [
        { label: 'Heaviest', row: s.bestWeight, value: (r) => fmtSet(r, unit) },
        { label: 'Best est. 1RM', row: s.bestE1rm, value: (r) => fmtEstimate(r.e1rm, unit) },
        { label: 'Best set volume', row: s.bestVolume, value: (r) => fmtEstimate(r.volumeKg, unit) },
      ]
    : [{ label: 'Best set', row: s.bestReps, value: (r) => fmtSet(r, unit) }];

  const metric = s.weighted ? 'Estimated 1RM' : s.history[0]?.row.reps ? 'Reps' : 'Best set';
  const points = s.history.map((h) => ({
    x: h.date,
    y: s.weighted ? fromKg(h.value, unit) : h.value,
    id: h.workoutId,
    pr: h.row.prs.length > 0,
    label: `${fmtSet(h.row, unit)} on ${fmtDate(h.date, { year: true })}`,
  }));
  const fmtY = (y: number) => String(Math.round(y));

  const last = s.history[s.history.length - 1];
  return (
    <section class="focus">
      <div class="focus-head">
        <div>
          <h2>{s.title}</h2>
          <p class="muted">
            {[titleCase(s.muscle), s.equipment && s.equipment !== 'none' ? titleCase(s.equipment) : ''].filter(Boolean).join(' · ')}
            {' · '}
            {s.sessions} workouts since {fmtDate(s.first, { year: true })}
          </p>
        </div>
        {last && (
          <button class="last" onClick={() => openWorkout(last.workoutId)}>
            <small>Last time, {fmtAgo(last.date)}</small>
            <strong>{fmtSet(last.row, unit)}</strong>
          </button>
        )}
      </div>

      <div class="tiles">
        {tiles.map((t) =>
          t.row ? (
            <button class="tile" onClick={() => openWorkout(t.row!.workoutId)}>
              <small>{t.label}</small>
              <strong>{t.value(t.row)}</strong>
              <span>{fmtDate(t.row.date, { year: true })}</span>
            </button>
          ) : null,
        )}
      </div>

      {points.length > 1 && (
        <>
          <h3>{metric} over time</h3>
          <LineChart points={points} format={fmtY} onPick={openWorkout} />
        </>
      )}

      {s.repMaxes.length > 1 && (
        <>
          <h3>Rep records</h3>
          <div class="repmax">
            {s.repMaxes.map((rm) => (
              <button class="rm" onClick={() => openWorkout(rm.row.workoutId)} title={`${fmtSet(rm.row, unit)} on ${fmtDate(rm.row.date, { year: true })}`}>
                <small>{rm.reps}RM</small>
                <strong>{fmtWeight(rm.row.weightKg, unit, false)}</strong>
              </button>
            ))}
          </div>
          <p class="muted small">Heaviest weight you've lifted for at least that many reps. Tap one to open the workout.</p>
        </>
      )}
    </section>
  );
}
