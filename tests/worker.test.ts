import { afterEach, describe, expect, it, vi } from 'vitest';
import worker, { type Env } from '../worker/index';

const env = {
  HEVY_CLIENT_ID: 'cid',
  HEVY_CLIENT_SECRET: 'secret',
  SESSION_SECRET: 'test-session-secret',
  ASSETS: { fetch: async () => new Response('asset') },
} as unknown as Env;

const base = 'https://recall.example';
const cookieOf = (res: Response, name: string) => {
  const all = res.headers.getSetCookie?.() ?? [res.headers.get('set-cookie') ?? ''];
  const c = all.find((s) => s.startsWith(`${name}=`));
  return c ? c.split(';')[0].slice(name.length + 1) : undefined;
};

afterEach(() => vi.unstubAllGlobals());

async function connect(tokenBody: Record<string, unknown>) {
  const login = await worker.fetch(new Request(`${base}/auth/login`), env);
  const loc = new URL(login.headers.get('location')!);
  expect(loc.origin + loc.pathname).toBe('https://hevy.com/oauth/authorize');
  expect(loc.searchParams.get('redirect_uri')).toBe(`${base}/auth/callback`);
  const state = loc.searchParams.get('state')!;
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    expect(url).toBe('https://hevy.com/api/token');
    const body = new URLSearchParams(init!.body as string);
    expect(body.get('grant_type')).toBe('authorization_code');
    expect(body.get('code')).toBe('the-code');
    expect(body.get('client_secret')).toBe('secret');
    return new Response(JSON.stringify(tokenBody), { status: 200 });
  });
  vi.stubGlobal('fetch', fetchMock);
  const cb = await worker.fetch(
    new Request(`${base}/auth/callback?code=the-code&state=${state}`, { headers: { Cookie: `recall_oauth_state=${state}` } }),
    env,
  );
  expect(cb.headers.get('location')).toBe(`${base}/?connect=ok`);
  return cookieOf(cb, 'recall_session')!;
}

describe('worker', () => {
  it('rejects a callback with the wrong state', async () => {
    const res = await worker.fetch(new Request(`${base}/auth/callback?code=x&state=a`, { headers: { Cookie: 'recall_oauth_state=b' } }), env);
    expect(res.headers.get('location')).toContain('connect=failed');
  });

  it('connects, reports the profile and proxies allowed reads with the bearer token', async () => {
    const session = await connect({ access_token: 'AT1', refresh_token: 'RT1', expires_in: 3600, user_id: 'u1', username: 'jane', profile_pic: null });
    expect(session.startsWith('v1.')).toBe(true);
    expect(session).not.toContain('AT1');

    const me = await worker.fetch(new Request(`${base}/api/me`, { headers: { Cookie: `recall_session=${session}` } }), env);
    expect(await me.json()).toEqual({ connected: true, userId: 'u1', username: 'jane', profilePic: null });

    const api = vi.fn(async (url: string, init?: RequestInit) => {
      expect(url).toBe('https://api.hevyapp.com/v1/workouts?page=2&pageSize=10');
      expect((init!.headers as Record<string, string>).Authorization).toBe('Bearer AT1');
      return new Response('{"page":2,"page_count":3,"workouts":[]}', { status: 200, headers: { 'Content-Type': 'application/json' } });
    });
    vi.stubGlobal('fetch', api);
    const res = await worker.fetch(
      new Request(`${base}/api/hevy/v1/workouts?page=2&pageSize=10&evil=1`, { headers: { Cookie: `recall_session=${session}` } }),
      env,
    );
    expect(res.status).toBe(200);
    expect(api).toHaveBeenCalledTimes(1);

    const blocked = await worker.fetch(new Request(`${base}/api/hevy/v1/routines`, { headers: { Cookie: `recall_session=${session}` } }), env);
    expect(blocked.status).toBe(403);
  });

  it('refreshes an expired token and saves the rotated refresh token', async () => {
    const session = await connect({ access_token: 'OLD', refresh_token: 'RT1', expires_in: 0, user_id: 'u1', username: 'jane' });
    const calls: string[] = [];
    vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
      calls.push(url);
      if (url === 'https://hevy.com/api/token') {
        const body = new URLSearchParams(init!.body as string);
        expect(body.get('grant_type')).toBe('refresh_token');
        expect(body.get('refresh_token')).toBe('RT1');
        return new Response(JSON.stringify({ access_token: 'NEW', refresh_token: 'RT2', expires_in: 3600 }));
      }
      expect((init!.headers as Record<string, string>).Authorization).toBe('Bearer NEW');
      return new Response('{}');
    });
    const res = await worker.fetch(new Request(`${base}/api/hevy/v1/workouts/count`, { headers: { Cookie: `recall_session=${session}` } }), env);
    expect(res.status).toBe(200);
    expect(calls).toEqual(['https://hevy.com/api/token', 'https://api.hevyapp.com/v1/workouts/count']);
    const next = cookieOf(res, 'recall_session');
    expect(next && next !== session).toBe(true);
  });

  it('asks to reconnect when the refresh is refused', async () => {
    const session = await connect({ access_token: 'OLD', refresh_token: 'RT1', expires_in: 0, user_id: 'u1', username: 'jane' });
    vi.stubGlobal('fetch', async () => new Response('{"error":"invalid_grant"}', { status: 400 }));
    const res = await worker.fetch(new Request(`${base}/api/hevy/v1/workouts`, { headers: { Cookie: `recall_session=${session}` } }), env);
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: 'reconnect' });
  });

  it('ignores a tampered session cookie', async () => {
    const res = await worker.fetch(new Request(`${base}/api/me`, { headers: { Cookie: 'recall_session=v1.AAAA.BBBB' } }), env);
    expect(await res.json()).toEqual({ connected: false });
  });
});
