import { openDB, type IDBPDatabase } from 'idb';
import type { HevyExerciseTemplate, HevyWorkout } from './types';

/**
 * Everything is cached in this browser only (IndexedDB), so searches are instant
 * and work offline. "Disconnect" in settings wipes it.
 */
interface Meta {
  userId?: string;
  lastSync?: string; // ISO time the last completed sync started
  templatesAt?: number;
}

let dbp: Promise<IDBPDatabase> | null = null;

function db() {
  dbp ??= openDB('recall-for-hevy', 1, {
    upgrade(d) {
      d.createObjectStore('workouts', { keyPath: 'id' });
      d.createObjectStore('templates', { keyPath: 'id' });
      d.createObjectStore('meta');
    },
  });
  return dbp;
}

export const store = {
  async meta(): Promise<Meta> {
    return ((await (await db()).get('meta', 'meta')) as Meta) ?? {};
  },
  async setMeta(patch: Meta): Promise<void> {
    const d = await db();
    const cur = ((await d.get('meta', 'meta')) as Meta) ?? {};
    await d.put('meta', { ...cur, ...patch }, 'meta');
  },
  async workouts(): Promise<HevyWorkout[]> {
    return (await db()).getAll('workouts');
  },
  async templates(): Promise<HevyExerciseTemplate[]> {
    return (await db()).getAll('templates');
  },
  async putWorkouts(ws: HevyWorkout[]): Promise<void> {
    const tx = (await db()).transaction('workouts', 'readwrite');
    await Promise.all([...ws.map((w) => tx.store.put(w)), tx.done]);
  },
  async deleteWorkouts(ids: string[]): Promise<void> {
    const tx = (await db()).transaction('workouts', 'readwrite');
    await Promise.all([...ids.map((id) => tx.store.delete(id)), tx.done]);
  },
  async putTemplates(ts: HevyExerciseTemplate[]): Promise<void> {
    const tx = (await db()).transaction('templates', 'readwrite');
    await Promise.all([...ts.map((t) => tx.store.put(t)), tx.done]);
  },
  async clear(): Promise<void> {
    const d = await db();
    await Promise.all([d.clear('workouts'), d.clear('templates'), d.clear('meta')]);
  },
};
