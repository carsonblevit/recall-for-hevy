import { Logo } from './Logo';

const EXAMPLES = [
  ['bench 225x5', 'every time you benched 225 for 5'],
  ['squat pr this year', "this year's squat records"],
  ['"knee"', 'every note that mentions your knee'],
  ['deadlift heaviest', 'your heaviest pulls first'],
  ['ohp @9 last 3 months', 'hard overhead press sets lately'],
];

export function Landing({ notice, onDemo }: { notice: string | null; onDemo: (q?: string) => void }) {
  return (
    <div class="landing">
      <div class="landing-inner">
        <div class="brand big">
          <Logo size={44} />
          <span>Recall</span>
          <small>for Hevy</small>
        </div>
        <h1>Find any set you've ever&nbsp;logged.</h1>
        <p class="lede">
          Type what you remember, like <em>bench 225x5</em> or <em>"left knee"</em>, and see every matching set, your
          records and how the lift has moved, in under a second.
        </p>
        {notice && <div class="banner warn">{notice}</div>}
        <div class="cta">
          {!__DEMO_ONLY__ && <a class="button primary" href="/auth/login">Connect with Hevy</a>}
          <button class="button" onClick={() => onDemo()}>Try it with sample data</button>
        </div>
        <figure class="preview">
          <img src="/preview.webp" width="1200" height="824" alt="Recall showing bench press records, a progress chart and rep records" loading="eager" decoding="async" />
        </figure>
        <h2 class="examples-title">Search the way you remember it</h2>
        <ul class="examples">
          {EXAMPLES.map(([q, d]) => (
            <li>
              <button onClick={() => onDemo(q)} title="Try this search on sample data">
                <code>{q}</code>
                <span>{d}</span>
              </button>
            </li>
          ))}
        </ul>
        <div class="trust">
          <div>
            <strong>Read-only.</strong> Recall asks Hevy only for permission to read your workouts and exercise list. It can't
            change anything in your account.
          </div>
          <div>
            <strong>Private.</strong> Your history is saved in this browser only, never on a server, and you can wipe it
            with one click.
          </div>
          <div>
            <strong>Fast.</strong> After the first download, searches run on your device and new workouts sync in seconds.
          </div>
        </div>
        <p class="muted small">
          Recall is an independent app built on the Hevy API. It is not made or endorsed by Hevy.{' '}
          <a href="/privacy.html" target="_blank">Privacy notice</a>
        </p>
      </div>
    </div>
  );
}
