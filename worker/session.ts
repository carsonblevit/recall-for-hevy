/** Encrypts the session (Hevy tokens) into a cookie value with AES-GCM. */

export interface Session {
  at: string; // access token
  rt: string; // refresh token (single use, rotates)
  exp: number; // access token expiry, epoch ms
  uid: string;
  username: string;
  pic: string | null;
}

const keyCache = new Map<string, Promise<CryptoKey>>();

function key(secret: string): Promise<CryptoKey> {
  let k = keyCache.get(secret);
  if (!k) {
    k = crypto.subtle
      .digest('SHA-256', new TextEncoder().encode(`recall-session-v1:${secret}`))
      .then((raw) => crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']));
    keyCache.set(secret, k);
  }
  return k;
}

const b64u = {
  enc(bytes: Uint8Array): string {
    let s = '';
    for (const b of bytes) s += String.fromCharCode(b);
    return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  },
  dec(text: string): Uint8Array<ArrayBuffer> {
    const s = atob(text.replace(/-/g, '+').replace(/_/g, '/'));
    const out = new Uint8Array(new ArrayBuffer(s.length));
    for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
    return out;
  },
};

export async function sealSession(session: Session, secret: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const plain = new TextEncoder().encode(JSON.stringify(session));
  const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await key(secret), plain));
  return `v1.${b64u.enc(iv)}.${b64u.enc(cipher)}`;
}

export async function openSession(value: string, secret: string): Promise<Session | null> {
  try {
    const [v, ivText, cipherText] = value.split('.');
    if (v !== 'v1' || !ivText || !cipherText) return null;
    const plain = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: b64u.dec(ivText) },
      await key(secret),
      b64u.dec(cipherText),
    );
    const s = JSON.parse(new TextDecoder().decode(plain)) as Session;
    return s && typeof s.at === 'string' && typeof s.rt === 'string' ? s : null;
  } catch {
    return null;
  }
}
