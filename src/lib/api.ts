import type { EventsPage, Profile, TemplatesPage, WorkoutsPage } from './types';

export class NotConnectedError extends Error {
  constructor(public reason: 'not_connected' | 'reconnect' = 'not_connected') {
    super(reason);
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** GET a Hevy API path through this app's server, which adds the user's token. */
async function hevy<T>(path: string, params: Record<string, string | number>, onWait?: (s: string) => void): Promise<T> {
  const qs = new URLSearchParams(Object.entries(params).map(([k, v]) => [k, String(v)]));
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(`/api/hevy/${path}?${qs}`, { credentials: 'same-origin' });
    if (res.status === 401) {
      const body = (await res.json().catch(() => ({}))) as { error?: string };
      throw new NotConnectedError(body.error === 'reconnect' ? 'reconnect' : 'not_connected');
    }
    if (res.status === 429 || res.status >= 500) {
      if (attempt >= 6) throw new Error(`Hevy is busy (HTTP ${res.status}). Please try again in a few minutes.`);
      // Hevy's limits are fixed 5-minute windows and send no Retry-After header.
      const wait = res.status === 429 ? 30_000 : 2_000 * (attempt + 1);
      onWait?.(res.status === 429 ? 'Hevy asked for a short pause, resuming in 30 seconds' : 'Hevy did not answer, trying again');
      await sleep(wait);
      continue;
    }
    if (!res.ok) throw new Error(`Hevy returned HTTP ${res.status} for ${path}`);
    return (await res.json()) as T;
  }
}

export const api = {
  async me(): Promise<Profile | null> {
    const res = await fetch('/api/me', { credentials: 'same-origin' });
    if (res.status === 401) return null;
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const body = (await res.json()) as Profile & { connected?: boolean };
    if (body.connected === false) return null;
    return { userId: body.userId, username: body.username, profilePic: body.profilePic };
  },
  async logout(): Promise<void> {
    await fetch('/auth/logout', { method: 'POST', credentials: 'same-origin' });
  },
  workouts: (page: number, onWait?: (s: string) => void) =>
    hevy<WorkoutsPage>('v1/workouts', { page, pageSize: 10 }, onWait),
  events: (since: string, page: number, onWait?: (s: string) => void) =>
    hevy<EventsPage>('v1/workouts/events', { since, page, pageSize: 10 }, onWait),
  templates: (page: number, onWait?: (s: string) => void) =>
    hevy<TemplatesPage>('v1/exercise_templates', { page, pageSize: 100 }, onWait),
};
