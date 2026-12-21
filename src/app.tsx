import { useCallback, useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { api, NotConnectedError } from './lib/api';
import { store } from './lib/db';
import { DEMO_TEMPLATES, demoWorkouts } from './lib/demo';
import { buildRows } from './lib/model';
import { parseQuery } from './lib/query';
import { buildIndex, search, type SearchIndex } from './lib/search';
import { sync, type SyncProgress } from './lib/sync';
import type { HevyExerciseTemplate, HevyWorkout, Profile, Unit } from './lib/types';
import { defaultUnit, detectUnit } from './lib/units';
import { fmtAgo } from './lib/format';
import { Landing } from './components/Landing';
import { SearchBar } from './components/SearchBar';
import { Home } from './components/Home';
import { Results, type View } from './components/Results';
import { WorkoutModal } from './components/WorkoutModal';
import { Help } from './components/Help';
import { Logo } from './components/Logo';

type Mode = 'loading' | 'landing' | 'demo' | 'live';

function readUrl() {
  const p = new URLSearchParams(location.search);
  return { q: p.get('q') ?? '', view: (p.get('view') as View) || 'workouts', connect: p.get('connect'), demo: p.has('demo') };
}

export function App() {
  const initial = useMemo(readUrl, []);
  const [mode, setMode] = useState<Mode>('loading');
  const [profile, setProfile] = useState<Profile | null>(null);
  const [index, setIndex] = useState<SearchIndex | null>(null);
  const [unit, setUnitState] = useState<Unit>(() => (safeGet('recall.unit') as Unit) || defaultUnit());
  const [input, setInput] = useState(initial.q);
  const [view, setView] = useState<View>(initial.view);
  const [progress, setProgress] = useState<SyncProgress | null>(null);
  const [lastSync, setLastSync] = useState<number | null>(null);
  const [notice, setNotice] = useState<string | null>(
    initial.connect === 'declined'
      ? 'You chose not to connect. Nothing was shared.'
      : initial.connect === 'failed'
        ? 'Connecting to Hevy did not finish. Please try again.'
        : null,
  );
  const [openWorkout, setOpenWorkout] = useState<string | null>(null);
  const [showHelp, setShowHelp] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const syncing = useRef(false);

  const setUnit = (u: Unit) => {
    setUnitState(u);
    safeSet('recall.unit', u);
  };

  const rebuild = useCallback((workouts: HevyWorkout[], templates: HevyExerciseTemplate[]) => {
    const rows = buildRows(workouts, new Map(templates.map((t) => [t.id, t])));
    setIndex(buildIndex(rows));
    // until someone picks a unit themselves, show weights in the unit they log in
    if (!safeGet('recall.unit')) {
      const guess = detectUnit(rows.slice(-600).map((r) => r.weightKg ?? 0));
      if (guess) setUnitState(guess);
    }
  }, []);

  const loadLocal = useCallback(async () => {
    const [ws, ts, meta] = await Promise.all([store.workouts(), store.templates(), store.meta()]);
    if (ws.length) rebuild(ws, ts);
    if (meta.lastSync) setLastSync(Date.parse(meta.lastSync));
    return ws.length;
  }, [rebuild]);

  const runSync = useCallback(
    async (p: Profile) => {
      if (syncing.current) return;
      syncing.current = true;
      try {
        setProgress({ phase: 'workouts', done: 0, total: 0 });
        const { changed } = await sync(p, setProgress);
        if (changed) await loadLocal();
        setLastSync(Date.now());
      } catch (e) {
        if (e instanceof NotConnectedError) {
          setProfile(null);
          setMode('landing');
          setNotice(e.reason === 'reconnect' ? 'Your Hevy connection expired. Connect again to keep searching.' : null);
        } else {
          setNotice(e instanceof Error ? e.message : 'Sync failed. Your saved history is still here.');
        }
      } finally {
        setProgress(null);
        syncing.current = false;
      }
    },
    [loadLocal],
  );

  const startDemo = useCallback(() => {
    rebuild(demoWorkouts(), DEMO_TEMPLATES);
    setMode('demo');
  }, [rebuild]);

  useEffect(() => {
    (async () => {
      if (__DEMO_ONLY__ || initial.demo) {
        startDemo();
        return;
      }
      let p: Profile | null = null;
      try {
        p = await api.me();
      } catch {
        // offline: fall back to what is saved in this browser
        const n = await loadLocal();
        setMode(n ? 'live' : 'landing');
        if (n) setNotice('You are offline. Showing your saved history.');
        return;
      }
      if (!p) {
        setMode('landing');
        return;
      }
      setProfile(p);
      const meta = await store.meta();
      if (meta.userId === p.userId) await loadLocal();
      setMode('live');
      runSync(p);
    })();
    // clear one-time URL flags
    const url = new URL(location.href);
    if (url.searchParams.has('connect')) {
      url.searchParams.delete('connect');
      replaceUrl(url);
    }
  }, []);

  // keep the search in the address bar so it can be bookmarked
  useEffect(() => {
    if (mode === 'loading' || mode === 'landing' || __DEMO_ONLY__) return;
    const url = new URL(location.href);
    if (input.trim()) url.searchParams.set('q', input.trim());
    else url.searchParams.delete('q');
    if (view !== 'workouts') url.searchParams.set('view', view);
    else url.searchParams.delete('view');
    replaceUrl(url);
  }, [input, view, mode]);

  // refresh when the tab comes back into view
  useEffect(() => {
    const onVis = () => {
      if (document.visibilityState === 'visible' && profile && mode === 'live' && lastSync && Date.now() - lastSync > 5 * 60_000) {
        runSync(profile);
      }
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, [profile, mode, lastSync, runSync]);

  const query = useMemo(() => parseQuery(input, { unit }), [input, unit]);
  const result = useMemo(() => (index ? search(index, query) : null), [index, query]);

  const disconnect = async () => {
    setMenuOpen(false);
    if (mode === 'demo') {
      setIndex(null);
      setMode('landing');
      replaceUrl(new URL(location.pathname, location.href));
      return;
    }
    await api.logout();
    await store.clear();
    setIndex(null);
    setProfile(null);
    setInput('');
    setMode('landing');
    setNotice('Disconnected, and your history was removed from this browser. To remove the app from your Hevy account too, open Hevy > Settings > Apps and AI plugins.');
  };

  if (mode === 'loading') {
    return (
      <div class="splash">
        <Logo size={40} />
      </div>
    );
  }

  if (mode === 'landing') {
    return (
      <Landing
        notice={notice}
        onDemo={(q) => {
          startDemo();
          if (q) setInput(q);
        }}
      />
    );
  }

  const firstSync = !index && progress;
  return (
    <div class="app">
      <header class="topbar">
        <a class="brand" href="/" onClick={(e) => { e.preventDefault(); setInput(''); }}>
          <Logo size={26} />
          <span>Recall</span>
          <small>for Hevy</small>
        </a>
        <div class="topbar-right">
          <div class="unit-toggle" role="group" aria-label="Units">
            {(['kg', 'lb'] as Unit[]).map((u) => (
              <button class={unit === u ? 'on' : ''} onClick={() => setUnit(u)}>{u}</button>
            ))}
          </div>
          <button class="ghost icon" title="How to search" onClick={() => setShowHelp(true)}>?</button>
          <div class="account">
            <button class="avatar" onClick={() => setMenuOpen(!menuOpen)} aria-label="Account">
              {mode === 'demo' ? (
                <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="5.5" r="2.8" fill="none" stroke="currentColor" stroke-width="1.5" /><path d="M2.8 13.6c.9-2.4 2.9-3.6 5.2-3.6s4.3 1.2 5.2 3.6" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" /></svg>
              ) : profile?.profilePic ? (
                <img src={profile.profilePic} alt="" referrerpolicy="no-referrer" />
              ) : (
                <span>{(profile?.username ?? '?')[0].toUpperCase()}</span>
              )}
            </button>
            {menuOpen && (
              <div class="menu" onMouseLeave={() => setMenuOpen(false)}>
                <div class="menu-head">
                  {mode === 'demo' ? 'Sample data' : `@${profile?.username}`}
                  {mode === 'live' && <small>{lastSync ? `Synced ${fmtAgo(lastSync)}` : 'Not synced yet'}</small>}
                </div>
                {mode === 'live' && profile && (
                  <button onClick={() => { setMenuOpen(false); runSync(profile); }}>Sync now</button>
                )}
                <a href="/privacy.html" target="_blank">Privacy</a>
                <button class="danger" onClick={disconnect}>
                  {mode === 'demo' ? 'Leave the demo' : 'Disconnect and delete local data'}
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      {mode === 'demo' && (
        <div class="banner">
          {__DEMO_ONLY__ ? (
            <>This preview runs on made-up sample data. The live app searches your own Hevy history.</>
          ) : (
            <>
              You're looking at sample data. <a href="/auth/login">Connect your Hevy account</a> to search your own history.
            </>
          )}
        </div>
      )}
      {notice && (
        <div class="banner warn">
          {notice} <button class="link" onClick={() => setNotice(null)}>Dismiss</button>
        </div>
      )}

      <main class="main">
        {firstSync ? (
          <FirstSync progress={progress!} />
        ) : index ? (
          <>
            <SearchBar input={input} setInput={setInput} query={query} index={index} unit={unit} onHelp={() => setShowHelp(true)} />
            {progress && <SyncPill progress={progress} />}
            {result && !result.empty ? (
              <Results key={input} result={result} query={query} unit={unit} view={view} setView={setView} setInput={setInput} openWorkout={setOpenWorkout} />
            ) : (
              <Home index={index} unit={unit} setInput={setInput} openWorkout={setOpenWorkout} />
            )}
          </>
        ) : (
          <div class="empty-state">
            <h2>No workouts yet</h2>
            <p>Once you log a workout in Hevy, it will show up here.</p>
          </div>
        )}
      </main>

      <footer class="footer">
        Recall is an independent app and is not made or endorsed by Hevy. Your history is kept in this browser only.{' '}
        <a href="/privacy.html" target="_blank">Privacy</a>
      </footer>

      {openWorkout && index && (
        <WorkoutModal workoutId={openWorkout} index={index} unit={unit} onClose={() => setOpenWorkout(null)} setInput={setInput} />
      )}
      {showHelp && <Help onClose={() => setShowHelp(false)} setInput={(s) => { setInput(s); setShowHelp(false); }} />}
    </div>
  );
}

function safeGet(k: string): string | null {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
}

function safeSet(k: string, v: string) {
  try {
    localStorage.setItem(k, v);
  } catch {
    // storage can be unavailable (private mode, embedded previews); the choice just isn't remembered
  }
}

function replaceUrl(url: URL) {
  try {
    history.replaceState(null, '', url);
  } catch {
    // some embedded previews don't allow changing the address
  }
}

function FirstSync({ progress }: { progress: SyncProgress }) {
  const pct = progress.total ? Math.round((progress.done / progress.total) * 100) : 0;
  const label =
    progress.phase === 'exercises'
      ? 'Reading your exercise list'
      : progress.total
        ? `Downloading your workouts: ${Math.min(progress.done * 10, progress.total * 10)} of about ${progress.total * 10}`
        : 'Connecting to Hevy';
  return (
    <div class="first-sync">
      <Logo size={48} />
      <h2>Getting your history ready</h2>
      <p>{label}</p>
      <div class="bar"><div style={{ width: `${pct}%` }} /></div>
      {progress.message && <p class="muted">{progress.message}</p>}
      <p class="muted small">This happens once. After that, Recall only asks Hevy for what changed.</p>
    </div>
  );
}

function SyncPill({ progress }: { progress: SyncProgress }) {
  return (
    <div class="sync-pill">
      <span class="spinner" /> {progress.message ?? (progress.phase === 'updates' ? 'Checking Hevy for new workouts' : 'Syncing with Hevy')}
    </div>
  );
}
