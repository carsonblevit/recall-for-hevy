import { useMemo, useState } from 'preact/hooks';
import type { ExerciseSummary } from '../lib/model';
import type { SetRow, Unit } from '../lib/types';
import { fmtDate, fmtAgo, fmtSet, titleCase } from '../lib/format';
import { fmtEstimate, fmtWeight, fromKg } from '../lib/units';
import { LineChart } from './Chart';

type Range = '6m' | '1y' | 'all';
const RANGE_DAYS: Record<Range, number> = { '6m': 183, '1y': 365, all: Infinity };
const RANGE_LABEL: Record<Range, string> = { '6m': '6M', '1y': '1Y', all: 'All' };

export function FocusCard(props: {
  s: ExerciseSummary;
  unit: Unit;
  openWorkout: (id: string) => void;
  others?: { title: string; count: number }[];
  pickExercise?: (title: string) => void;
}) {
  const { s, unit, openWorkout } = props;
  const [range, setRange] = useState<Range>('all');
  const tiles: { label: string; row: SetRow | null; value: (r: SetRow) => string }[] = s.weighted
    ? [
        { label: 'Heaviest', row: s.bestWeight, value: (r) => fmtSet(r, unit) },
        { label: 'Best est. 1RM', row: s.bestE1rm, value: (r) => fmtEstimate(r.e1rm, unit) },
        { label: 'Best volume', row: s.bestVolume, value: (r) => fmtEstimate(r.volumeKg, unit) },
      ]
    : [{ label: 'Best set', row: s.bestReps, value: (r) => fmtSet(r, unit) }];

  const metric = s.weighted ? 'Estimated 1RM' : s.history[0]?.row.reps ? 'Reps' : 'Best set';
  const allPoints = useMemo(
    () =>
      s.history.map((h) => ({
        x: h.date,
        y: s.weighted ? fromKg(h.value, unit) : h.value,
        id: h.workoutId,
        pr: h.row.prs.length > 0,
        label: `${fmtSet(h.row, unit)} on ${fmtDate(h.date, { year: true })}`,
      })),
    [s, unit],
  );
  const lastDate = allPoints.length ? allPoints[allPoints.length - 1].x : 0;
  const span = allPoints.length ? (lastDate - allPoints[0].x) / 86_400_000 : 0;
  const ranges = (['6m', '1y', 'all'] as Range[]).filter((r) => r === 'all' || span > RANGE_DAYS[r] * 1.2);
  const points = useMemo(
    () => (range === 'all' ? allPoints : allPoints.filter((p) => p.x >= lastDate - RANGE_DAYS[range] * 86_400_000)),
    [allPoints, range, lastDate],
  );
  const fmtY = (y: number) => String(Math.round(y));

  const last = s.history[s.history.length - 1];
  const meta = [titleCase(s.muscle), s.equipment && s.equipment !== 'none' ? titleCase(s.equipment) : ''].filter(Boolean).join(' · ');
  return (
    <section class="focus">
      <div class="focus-head">
        <div>
          <h2>{s.title}</h2>
          <p class="muted">
            {meta && `${meta} · `}
            {s.sessions} workout{s.sessions === 1 ? '' : 's'} since {fmtDate(s.first, { year: true })}
          </p>
        </div>
        {last && (
          <button class="last" onClick={() => openWorkout(last.workoutId)}>
            <small>Last time · {fmtAgo(last.date)}</small>
            <strong>{fmtSet(last.row, unit)}</strong>
          </button>
        )}
      </div>

      {props.others && props.others.length > 0 && props.pickExercise && (
        <div class="also">
          <span class="muted">Also matching</span>
          {props.others.map((o) => (
            <button class="pill small" onClick={() => props.pickExercise!(o.title)}>
              {o.title}
            </button>
          ))}
        </div>
      )}

      <div class={`tiles n${tiles.filter((t) => t.row).length}`}>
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

      {allPoints.length > 1 && (
        <>
          <div class="focus-sub">
            <h3>{metric} over time</h3>
            {ranges.length > 1 && (
              <div class="seg" role="group" aria-label="Time range">
                {ranges.map((r) => (
                  <button class={range === r ? 'on' : ''} aria-pressed={range === r} onClick={() => setRange(r)}>
                    {RANGE_LABEL[r]}
                  </button>
                ))}
              </div>
            )}
          </div>
          <LineChart points={points} format={fmtY} onPick={openWorkout} />
        </>
      )}

      {s.repMaxes.length > 1 && (
        <>
          <div class="focus-sub">
            <h3>Rep records</h3>
          </div>
          <div class="repmax">
            {s.repMaxes.map((rm) => (
              <button class="rm" onClick={() => openWorkout(rm.row.workoutId)} title={`${fmtSet(rm.row, unit)} on ${fmtDate(rm.row.date, { year: true })}`}>
                <small>{rm.reps} rep{rm.reps === 1 ? '' : 's'}</small>
                <strong>{fmtWeight(rm.row.weightKg, unit, false)}</strong>
              </button>
            ))}
          </div>
          <p class="muted small">The heaviest weight you've lifted for at least that many reps. Tap one to open that workout.</p>
        </>
      )}
    </section>
  );
}
