import { api } from './api';
import { store } from './db';
import type { HevyWorkout, Profile } from './types';

export interface SyncProgress {
  phase: 'exercises' | 'workouts' | 'updates' | 'done';
  done: number;
  total: number;
  message?: string;
}

const WEEK = 7 * 86_400_000;

/**
 * First run: downloads every workout (10 per request, Hevy's maximum).
 * Later runs: only asks Hevy what changed since the last sync.
 */
export async function sync(profile: Profile, onProgress: (p: SyncProgress) => void): Promise<{ changed: boolean }> {
  const meta = await store.meta();
  if (meta.userId && meta.userId !== profile.userId) await store.clear();
  if (!meta.userId || meta.userId !== profile.userId) await store.setMeta({ userId: profile.userId });

  const startedAt = new Date().toISOString();
  const onWait = (message: string) => onProgress({ phase: 'workouts', done: 0, total: 0, message });
  let changed = false;

  if (!meta.templatesAt || Date.now() - meta.templatesAt > WEEK || meta.userId !== profile.userId) {
    onProgress({ phase: 'exercises', done: 0, total: 1 });
    let page = 1;
    let pages = 1;
    do {
      const res = await api.templates(page, onWait);
      pages = res.page_count || 1;
      await store.putTemplates(res.exercise_templates ?? []);
      onProgress({ phase: 'exercises', done: page, total: pages });
      page++;
    } while (page <= pages);
    await store.setMeta({ templatesAt: Date.now() });
    changed = true;
  }

  const fresh = await store.meta();
  if (!fresh.lastSync) {
    const first = await api.workouts(1, onWait);
    await store.putWorkouts(first.workouts ?? []);
    const pages = first.page_count || 1;
    let done = 1;
    onProgress({ phase: 'workouts', done, total: pages });
    // a few requests at a time keeps the first sync quick without straining Hevy
    const queue = Array.from({ length: Math.max(0, pages - 1) }, (_, i) => i + 2);
    const worker = async () => {
      for (let p = queue.shift(); p !== undefined; p = queue.shift()) {
        const res = await api.workouts(p, onWait);
        await store.putWorkouts(res.workouts ?? []);
        onProgress({ phase: 'workouts', done: ++done, total: pages });
      }
    };
    await Promise.all([worker(), worker(), worker()]);
    changed = true;
  } else {
    // a small overlap so a workout saved during the last sync is not missed
    const since = new Date(Date.parse(fresh.lastSync) - 10 * 60_000).toISOString();
    let page = 1;
    let pages = 1;
    // events come newest first: the first event seen for a workout is its current state
    const latest = new Map<string, HevyWorkout | null>();
    do {
      const res = await api.events(since, page, onWait);
      pages = res.page_count || 1;
      for (const e of res.events ?? []) {
        const id = e.type === 'updated' ? e.workout.id : e.id;
        if (!latest.has(id)) latest.set(id, e.type === 'updated' ? e.workout : null);
      }
      onProgress({ phase: 'updates', done: page, total: pages });
      page++;
    } while (page <= pages);
    const updated = [...latest.values()].filter((w): w is HevyWorkout => w !== null);
    const deleted = [...latest.entries()].filter(([, w]) => w === null).map(([id]) => id);
    if (updated.length) await store.putWorkouts(updated);
    if (deleted.length) await store.deleteWorkouts(deleted);
    changed ||= updated.length > 0 || deleted.length > 0;
  }

  await store.setMeta({ lastSync: startedAt });
  onProgress({ phase: 'done', done: 1, total: 1 });
  return { changed };
}
