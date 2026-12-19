import type { Env } from './types';

const encoder = new TextEncoder();
const decoder = new TextDecoder();

// Ephemeral fallback secret per Worker isolate when SESSION_SECRET is unset
let ephemeralSecret: Uint8Array | null = null;

function getEphemeralSecret(): Uint8Array {
  if (!ephemeralSecret) {
    ephemeralSecret = crypto.getRandomValues(new Uint8Array(32));
  }
  return ephemeralSecret;
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function fromBase64Url(str: string): Uint8Array {
  const padded = str.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((str.length + 3) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function constantTimeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    toArrayBuffer(encoder.encode(password)),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const iterations = 100_000;
  const derived = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: toArrayBuffer(salt), iterations },
    keyMaterial,
    256
  );
  return `pbkdf2$${iterations}$${toBase64Url(salt)}$${toBase64Url(new Uint8Array(derived))}`;
}

export async function verifyPasswordHash(password: string, stored: string): Promise<boolean> {
  const parts = stored.split('$');
  if (parts.length !== 4 || parts[0] !== 'pbkdf2') return false;
  const iterations = Number(parts[1]);
  if (!Number.isFinite(iterations) || iterations < 10_000 || iterations > 500_000) return false;
  const salt = fromBase64Url(parts[2]);
  const expected = fromBase64Url(parts[3]);
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    toArrayBuffer(encoder.encode(password)),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const derived = new Uint8Array(
    await crypto.subtle.deriveBits(
      { name: 'PBKDF2', hash: 'SHA-256', salt: toArrayBuffer(salt), iterations },
      keyMaterial,
      expected.length * 8
    )
  );
  return constantTimeEqual(derived, expected);
}

export async function verifyPlainSecret(input: string, configured: string): Promise<boolean> {
  const [aHash, bHash] = await Promise.all([
    crypto.subtle.digest('SHA-256', toArrayBuffer(encoder.encode(input))),
    crypto.subtle.digest('SHA-256', toArrayBuffer(encoder.encode(configured))),
  ]);
  return constantTimeEqual(new Uint8Array(aHash), new Uint8Array(bHash));
}

async function getHmacKey(env: Env): Promise<CryptoKey> {
  const secretBytes =
    env.SESSION_SECRET && env.SESSION_SECRET.trim().length >= 16
      ? encoder.encode(env.SESSION_SECRET.trim())
      : getEphemeralSecret();
  return crypto.subtle.importKey(
    'raw',
    toArrayBuffer(secretBytes),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify']
  );
}

export interface SessionPayload {
  role: 'admin';
  email: string;
  via: 'password' | 'cf_access';
  exp: number;
}

export async function createSessionToken(env: Env, email: string): Promise<string> {
  const payload: SessionPayload = {
    role: 'admin',
    email,
    via: 'password',
    exp: Math.floor(Date.now() / 1000) + 60 * 60 * 12, // 12 hours
  };
  const headerB64 = toBase64Url(encoder.encode(JSON.stringify({ alg: 'HS256', typ: 'JWT' })));
  const payloadB64 = toBase64Url(encoder.encode(JSON.stringify(payload)));
  const signingInput = `${headerB64}.${payloadB64}`;
  const key = await getHmacKey(env);
  const sig = new Uint8Array(
    await crypto.subtle.sign('HMAC', key, toArrayBuffer(encoder.encode(signingInput)))
  );
  return `${signingInput}.${toBase64Url(sig)}`;
}

export async function verifySessionToken(env: Env, token: string): Promise<SessionPayload | null> {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const signingInput = `${parts[0]}.${parts[1]}`;
    const sig = fromBase64Url(parts[2]);
    const key = await getHmacKey(env);
    const valid = await crypto.subtle.verify(
      'HMAC',
      key,
      toArrayBuffer(sig),
      toArrayBuffer(encoder.encode(signingInput))
    );
    if (!valid) return null;
    const payload = JSON.parse(decoder.decode(fromBase64Url(parts[1]))) as SessionPayload;
    if (payload.role !== 'admin' || typeof payload.exp !== 'number') return null;
    if (payload.exp < Math.floor(Date.now() / 1000)) return null;
    return payload;
  } catch {
    return null;
  }
}

// Cached JWKS for Cloudflare Access JWT verification
let cachedJwks: { teamDomain: string; keys: Array<JsonWebKey & { kid?: string }>; expiresAt: number } | null = null;

export async function verifyCloudflareAccessJwt(
  env: Env,
  jwt: string
): Promise<SessionPayload | null> {
  const teamDomain = (env.CF_ACCESS_TEAM_DOMAIN || '').trim().replace(/^https?:\/\//, '').replace(/\/+$/, '');
  const expectedAud = (env.CF_ACCESS_AUD || '').trim();
  const allowedEmail = (env.ADMIN_EMAIL || '').trim().toLowerCase();
  if (!teamDomain || !expectedAud || !allowedEmail) return null;

  try {
    const parts = jwt.split('.');
    if (parts.length !== 3) return null;
    const header = JSON.parse(decoder.decode(fromBase64Url(parts[0]))) as { kid?: string; alg?: string };
    const payload = JSON.parse(decoder.decode(fromBase64Url(parts[1]))) as {
      aud?: string | string[];
      iss?: string;
      exp?: number;
      email?: string;
    };

    if (header.alg !== 'RS256' || !header.kid) return null;
    if (typeof payload.exp !== 'number' || payload.exp < Math.floor(Date.now() / 1000)) return null;
    const expectedIss = `https://${teamDomain}`;
    if (payload.iss !== expectedIss) return null;

    const audList = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
    if (!audList.includes(expectedAud)) return null;

    if (!payload.email || payload.email.toLowerCase() !== allowedEmail) return null;

    if (!cachedJwks || cachedJwks.teamDomain !== teamDomain || Date.now() > cachedJwks.expiresAt) {
      const certsRes = await fetch(`${expectedIss}/cdn-cgi/access/certs`);
      if (!certsRes.ok) return null;
      const certsJson = (await certsRes.json()) as { keys?: Array<JsonWebKey & { kid?: string }> };
      if (!Array.isArray(certsJson.keys)) return null;
      cachedJwks = {
        teamDomain,
        keys: certsJson.keys,
        expiresAt: Date.now() + 10 * 60 * 1000,
      };
    }

    const jwk = cachedJwks.keys.find((k) => k.kid === header.kid);
    if (!jwk) return null;
    const pubKey = await crypto.subtle.importKey(
      'jwk',
      jwk,
      { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
      false,
      ['verify']
    );
    const sigOk = await crypto.subtle.verify(
      'RSASSA-PKCS1-v1_5',
      pubKey,
      toArrayBuffer(fromBase64Url(parts[2])),
      toArrayBuffer(encoder.encode(`${parts[0]}.${parts[1]}`))
    );
    if (!sigOk) return null;

    return {
      role: 'admin',
      email: payload.email,
      via: 'cf_access',
      exp: payload.exp,
    };
  } catch {
    return null;
  }
}

export async function authenticateAdminRequest(
  env: Env,
  req: Request
): Promise<SessionPayload | null> {
  // 1. Check Cloudflare Zero Trust Access JWT header first
  const cfJwt = req.headers.get('Cf-Access-Jwt-Assertion');
  if (cfJwt) {
    const cfSession = await verifyCloudflareAccessJwt(env, cfJwt);
    if (cfSession) return cfSession;
  }

  // 2. Check Authorization: Bearer <token>
  const authHeader = req.headers.get('Authorization') || '';
  if (authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    if (token) {
      return verifySessionToken(env, token);
    }
  }
  return null;
}

export async function verifyTurnstileToken(
  env: Env,
  token: string | undefined
): Promise<{ ok: boolean; error?: string }> {
  const secret = (env.TURNSTILE_SECRET_KEY || '').trim();
  if (!secret) {
    // Turnstile not configured yet — allow submissions
    return { ok: true };
  }
  if (!token || !token.trim()) {
    return { ok: false, error: 'กรุณายืนยันตัวตนป้องกันบอท (Turnstile) ก่อนส่งเบาะแส' };
  }
  try {
    const form = new URLSearchParams();
    form.set('secret', secret);
    form.set('response', token.trim());
    const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      body: form,
    });
    const data = (await res.json()) as { success?: boolean };
    if (!data.success) {
      return { ok: false, error: 'การตรวจสอบป้องกันบอท (Turnstile) ไม่ผ่าน กรุณาลองใหม่' };
    }
    return { ok: true };
  } catch {
    return { ok: false, error: 'ไม่สามารถตรวจสอบ Turnstile ได้ชั่วคราว' };
  }
}
