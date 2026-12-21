/**
 * Recall for Hevy: the small server part.
 *
 * It does three things and keeps nothing:
 *  1. Runs the Hevy OAuth flow, because the client secret must stay on a server.
 *  2. Keeps the user's tokens in an encrypted, HttpOnly cookie on their own browser.
 *  3. Forwards a short allowlist of read-only Hevy API calls with that user's token.
 *
 * No database, no logs of workout data. Everything the app shows is cached in the
 * user's own browser (IndexedDB) and can be wiped from the app's settings.
 */

import { openSession, sealSession, type Session } from './session';

export interface Env {
  ASSETS: Fetcher;
  HEVY_CLIENT_ID: string;
  HEVY_CLIENT_SECRET: string;
  SESSION_SECRET: string;
  PUBLIC_URL?: string;
}

const HEVY_AUTHORIZE = 'https://hevy.com/oauth/authorize';
const HEVY_TOKEN = 'https://hevy.com/api/token';
const HEVY_API = 'https://api.hevyapp.com';

const SESSION_COOKIE = 'recall_session';
const STATE_COOKIE = 'recall_oauth_state';
const SESSION_MAX_AGE = 60 * 60 * 24 * 90; // 90 days; Hevy may expire the refresh token sooner.

/** Read-only endpoints the app needs. Anything else is refused. */
const ALLOWED_PATHS = [
  /^v1\/workouts$/,
  /^v1\/workouts\/count$/,
  /^v1\/workouts\/events$/,
  /^v1\/workouts\/[0-9a-f-]{36}$/i,
  /^v1\/exercise_templates$/,
];
const ALLOWED_QUERY = new Set(['page', 'pageSize', 'since']);

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    try {
      if (url.pathname === '/auth/login' && request.method === 'GET') return login(url, env);
      if (url.pathname === '/auth/callback' && request.method === 'GET') return await callback(request, url, env);
      if (url.pathname === '/auth/logout' && request.method === 'POST') return logout(request);
      if (url.pathname === '/api/me' && request.method === 'GET') return await me(request, env);
      if (url.pathname.startsWith('/api/hevy/') && request.method === 'GET') return await proxy(request, url, env);
      if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/auth/')) {
        return json({ error: 'not_found' }, 404);
      }
      return env.ASSETS.fetch(request);
    } catch (err) {
      console.error('request failed', url.pathname, err instanceof Error ? err.message : 'unknown');
      return json({ error: 'server_error' }, 500);
    }
  },
} satisfies ExportedHandler<Env>;

function baseUrl(url: URL, env: Env): string {
  return (env.PUBLIC_URL || url.origin).replace(/\/$/, '');
}

function login(url: URL, env: Env): Response {
  const state = randomToken();
  const authorize = new URL(HEVY_AUTHORIZE);
  authorize.searchParams.set('client_id', env.HEVY_CLIENT_ID);
  authorize.searchParams.set('redirect_uri', `${baseUrl(url, env)}/auth/callback`);
  authorize.searchParams.set('state', state);
  return new Response(null, {
    status: 302,
    headers: {
      Location: authorize.toString(),
      'Set-Cookie': cookie(STATE_COOKIE, state, 600, url),
      'Cache-Control': 'no-store',
    },
  });
}

async function callback(request: Request, url: URL, env: Env): Promise<Response> {
  const home = `${baseUrl(url, env)}/`;
  const cookies = parseCookies(request);
  const state = url.searchParams.get('state');
  const clearState = cookie(STATE_COOKIE, '', 0, url);

  if (url.searchParams.get('error')) {
    return redirect(`${home}?connect=declined`, [clearState]);
  }
  if (!state || !cookies[STATE_COOKIE] || !timingSafeEqual(state, cookies[STATE_COOKIE])) {
    return redirect(`${home}?connect=failed`, [clearState]);
  }
  const code = url.searchParams.get('code');
  if (!code) return redirect(`${home}?connect=failed`, [clearState]);

  // Matches Hevy's documented exchange: grant_type, code, client_id, client_secret.
  const token = await tokenRequest(env, { grant_type: 'authorization_code', code });
  if (!token) return redirect(`${home}?connect=failed`, [clearState]);

  const session: Session = {
    at: token.access_token,
    rt: token.refresh_token,
    exp: Date.now() + (token.expires_in ?? 3600) * 1000,
    uid: token.user_id ?? '',
    username: token.username ?? '',
    pic: token.profile_pic ?? null,
  };
  const sealed = await sealSession(session, env.SESSION_SECRET);
  return redirect(`${home}?connect=ok`, [clearState, cookie(SESSION_COOKIE, sealed, SESSION_MAX_AGE, url)]);
}

function logout(request: Request): Response {
  const url = new URL(request.url);
  return json({ ok: true }, 200, [cookie(SESSION_COOKIE, '', 0, url)]);
}

async function me(request: Request, env: Env): Promise<Response> {
  const session = await readSession(request, env);
  // 200 either way, so a signed-out visit doesn't log an error in the browser console
  if (!session) return json({ connected: false });
  return json({ connected: true, userId: session.uid, username: session.username, profilePic: session.pic });
}

async function proxy(request: Request, url: URL, env: Env): Promise<Response> {
  const path = url.pathname.slice('/api/hevy/'.length);
  if (!ALLOWED_PATHS.some((re) => re.test(path))) return json({ error: 'not_allowed' }, 403);

  let session = await readSession(request, env);
  if (!session) return json({ error: 'not_connected' }, 401);

  const setCookies: string[] = [];
  const refresh = async (): Promise<boolean> => {
    const next = await refreshSession(session!, env);
    if (!next) return false;
    session = next;
    setCookies.push(cookie(SESSION_COOKIE, await sealSession(next, env.SESSION_SECRET), SESSION_MAX_AGE, url));
    return true;
  };

  if (session.exp - Date.now() < 60_000 && !(await refresh())) {
    return json({ error: 'reconnect' }, 401, [cookie(SESSION_COOKIE, '', 0, url)]);
  }

  const upstream = new URL(`${HEVY_API}/${path}`);
  for (const [k, v] of url.searchParams) if (ALLOWED_QUERY.has(k)) upstream.searchParams.set(k, v);

  const call = () =>
    fetch(upstream.toString(), {
      headers: { Authorization: `Bearer ${session!.at}`, Accept: 'application/json' },
    });

  let res = await call();
  if (res.status === 401 && (await refresh())) res = await call();
  if (res.status === 401) return json({ error: 'reconnect' }, 401, [cookie(SESSION_COOKIE, '', 0, url)]);

  const headers = new Headers({
    'Content-Type': res.headers.get('Content-Type') ?? 'application/json',
    'Cache-Control': 'no-store',
  });
  for (const c of setCookies) headers.append('Set-Cookie', c);
  return new Response(res.body, { status: res.status, headers });
}

async function readSession(request: Request, env: Env): Promise<Session | null> {
  const raw = parseCookies(request)[SESSION_COOKIE];
  if (!raw) return null;
  return openSession(raw, env.SESSION_SECRET);
}

async function refreshSession(session: Session, env: Env): Promise<Session | null> {
  const token = await tokenRequest(env, { grant_type: 'refresh_token', refresh_token: session.rt });
  if (!token) return null;
  return {
    ...session,
    at: token.access_token,
    rt: token.refresh_token ?? session.rt,
    exp: Date.now() + (token.expires_in ?? 3600) * 1000,
  };
}

interface TokenResponse {
  access_token: string;
  refresh_token: string;
  expires_in?: number;
  user_id?: string;
  username?: string;
  profile_pic?: string | null;
}

async function tokenRequest(env: Env, params: Record<string, string>): Promise<TokenResponse | null> {
  const body = new URLSearchParams({
    ...params,
    client_id: env.HEVY_CLIENT_ID,
    client_secret: env.HEVY_CLIENT_SECRET,
  });
  const res = await fetch(HEVY_TOKEN, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
    body,
  });
  if (!res.ok) {
    console.warn('token request failed', params.grant_type, res.status);
    return null;
  }
  const data = (await res.json()) as TokenResponse;
  return data.access_token ? data : null;
}

// ---------- small helpers ----------

function json(data: unknown, status = 200, cookies: string[] = []): Response {
  const headers = new Headers({ 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  for (const c of cookies) headers.append('Set-Cookie', c);
  return new Response(JSON.stringify(data), { status, headers });
}

function redirect(location: string, cookies: string[]): Response {
  const headers = new Headers({ Location: location, 'Cache-Control': 'no-store' });
  for (const c of cookies) headers.append('Set-Cookie', c);
  return new Response(null, { status: 302, headers });
}

function cookie(name: string, value: string, maxAge: number, url: URL): string {
  const secure = url.protocol === 'https:' ? '; Secure' : '';
  return `${name}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure}`;
}

function parseCookies(request: Request): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of (request.headers.get('Cookie') ?? '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = part.slice(i + 1).trim();
  }
  return out;
}

function randomToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
