import { useEffect, useMemo } from 'preact/hooks';
import type { SearchIndex, WorkoutHit } from '../lib/search';
import type { Unit } from '../lib/types';
import { fmtDate } from '../lib/format';
import { fmtDuration, fmtEstimate } from '../lib/units';
import { WorkoutCard } from './WorkoutCard';

export function WorkoutModal(props: { workoutId: string; index: SearchIndex; unit: Unit; onClose: () => void; setInput: (s: string) => void }) {
  const { workoutId, index, unit, onClose } = props;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    document.body.classList.add('modal-open');
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.classList.remove('modal-open');
    };
  }, [onClose]);

  const w = useMemo<WorkoutHit | null>(() => {
    const all = index.byWorkout.get(workoutId);
    if (!all?.length) return null;
    const exMap = new Map<number, WorkoutHit['exercises'][number]>();
    for (const s of all) {
      let e = exMap.get(s.exerciseIndex);
      if (!e) exMap.set(s.exerciseIndex, (e = { templateId: s.templateId, title: s.exercise, note: s.note, sets: [] }));
      e.sets.push(s);
    }
    return {
      workoutId,
      date: all[0].date,
      title: all[0].workoutTitle,
      description: all[0].workoutNote,
      exercises: [...exMap.entries()].sort((a, b) => a[0] - b[0]).map(([, e]) => e),
      matched: new Set(),
      score: 0,
    };
  }, [workoutId, index]);

  if (!w) return null;
  const all = index.byWorkout.get(workoutId)!;
  const volume = all.filter((r) => r.type !== 'warmup').reduce((a, r) => a + r.volumeKg, 0);
  const sets = all.filter((r) => r.type !== 'warmup').length;
  const prs = all.filter((r) => r.prs.length).length;
  const duration = all.reduce((a, r) => Math.max(a, r.durationS ?? 0), 0);

  return (
    <div class="modal-backdrop" onClick={onClose}>
      <div class="modal" role="dialog" aria-modal="true" aria-label={w.title} onClick={(e) => e.stopPropagation()}>
        <button class="close" onClick={onClose} aria-label="Close">×</button>
        <header class="modal-head">
          <h2>{w.title || 'Workout'}</h2>
          <p class="muted">{fmtDate(w.date, { weekday: true, year: true })}</p>
        </header>
        <div class="stats small">
          <div><strong>{sets}</strong><small>working sets</small></div>
          {volume > 0 && <div><strong>{fmtEstimate(volume, unit)}</strong><small>volume</small></div>}
          {duration > 0 && !volume && <div><strong>{fmtDuration(duration)}</strong><small>time</small></div>}
          <div><strong>{prs}</strong><small>record{prs === 1 ? '' : 's'}</small></div>
        </div>
        <WorkoutCard w={w} unit={unit} terms={[]} onOpen={() => undefined} showAll bare />
        <h3 class="modal-sub">See the full history of</h3>
        <div class="modal-actions">
          {w.exercises.map((e) => (
            <button
              class="pill"
              onClick={() => {
                props.setInput(`ex:${e.title.toLowerCase().replace(/\s+/g, '_')}`);
                onClose();
              }}
            >
              {e.title}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
