import { useEffect } from 'preact/hooks';

const ROWS: [string, string][] = [
  ['bench', 'An exercise, muscle (chest, quads), equipment (dumbbell) or workout name. Shortcuts like ohp, rdl and db work.'],
  ['bench -incline', 'Leave out anything matching a word.'],
  ['225x5   100kg x 3   x8', 'Weight × reps. A number on its own is a weight in the unit at the top.'],
  ['>=225   100-120kg   225+', 'Weight ranges.'],
  ['x8-12   10+ reps', 'Rep ranges.'],
  ['@9   rpe:>=8', 'RPE.'],
  ['2025   march 2025   last 3 months   this year', 'Dates. Also since:2025-06 and before:2024.'],
  ['pr', 'Only sets that set a record at the time.'],
  ['warmup   dropset   failure', 'Set types.'],
  ['"left knee"   note:straps   knee', 'Notes. Words that are not an exercise are looked up in your notes.'],
  ['heaviest   best   oldest   last time', 'Sort order. Newest first by default.'],
  ['muscle:back   equip:cable', 'Narrow by muscle group or equipment.'],
];

export function Help({ onClose, setInput }: { onClose: () => void; setInput: (s: string) => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div class="modal-backdrop" onClick={onClose}>
      <div class="modal help" role="dialog" aria-modal="true" aria-label="How to search" onClick={(e) => e.stopPropagation()}>
        <button class="close" onClick={onClose} aria-label="Close">×</button>
        <h2>How to search</h2>
        <p class="muted">Type it the way you'd say it. Mix and match anything below; the chips under the search box show how it was read.</p>
        <table class="help-table">
          <tbody>
            {ROWS.map(([q, d]) => (
              <tr>
                <td>
                  <button class="code-btn" onClick={() => setInput(q.split(/\s{3}/)[0])}>
                    <code>{q}</code>
                  </button>
                </td>
                <td>{d}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p class="muted small">Press / anywhere to jump to the search box, and Esc to clear it.</p>
      </div>
    </div>
  );
}
