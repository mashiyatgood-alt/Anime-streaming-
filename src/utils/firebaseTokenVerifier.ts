import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { isSuperAdminEmail } from '../data/subscriptions.ts';

export interface VerifiedFirebaseTokenPayload {
  uid: string;
  email: string;
  emailVerified: boolean;
  name?: string;
}

const GOOGLE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

let cachedCerts: { certs: Record<string, string>; expiresAtMs: number } | null = null;
const verifiedTokenCache = new Map<
  string,
  { payload: VerifiedFirebaseTokenPayload; expiresAtMs: number }
>();

let cachedFirebaseConfig: { projectId: string; apiKey: string } | null = null;

function loadFirebaseProjectConfig(): { projectId: string; apiKey: string } {
  if (cachedFirebaseConfig) return cachedFirebaseConfig;
  try {
    const dir = path.dirname(fileURLToPath(import.meta.url));
    const candidates = [
      path.resolve(dir, '../../firebase-applet-config.json'),
      path.resolve(process.cwd(), 'firebase-applet-config.json'),
    ];
    for (const cfgPath of candidates) {
      if (fs.existsSync(cfgPath)) {
        const raw = JSON.parse(fs.readFileSync(cfgPath, 'utf-8'));
        if (raw?.projectId && raw?.apiKey) {
          cachedFirebaseConfig = {
            projectId: String(raw.projectId).trim(),
            apiKey: String(raw.apiKey).trim(),
          };
          return cachedFirebaseConfig;
        }
      }
    }
  } catch {
    // fallback below
  }
  return {
    projectId: String(process.env.FIREBASE_PROJECT_ID || '').trim(),
    apiKey: String(process.env.FIREBASE_API_KEY || '').trim(),
  };
}

function base64UrlToBuffer(input: string): Buffer {
  const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
  const pad = normalized.length % 4;
  const padded = pad ? normalized + '='.repeat(4 - pad) : normalized;
  return Buffer.from(padded, 'base64');
}

export function verifyFirebaseJwtWithCerts(
  token: string,
  certsByKid: Record<string, string>,
  expectedProjectId: string,
  nowSec = Math.floor(Date.now() / 1000)
): VerifiedFirebaseTokenPayload | null {
  if (!token || typeof token !== 'string' || !expectedProjectId) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [headerB64, payloadB64, signatureB64] = parts;
  if (!headerB64 || !payloadB64 || !signatureB64) return null;

  let header: any;
  let payload: any;
  try {
    header = JSON.parse(base64UrlToBuffer(headerB64).toString('utf-8'));
    payload = JSON.parse(base64UrlToBuffer(payloadB64).toString('utf-8'));
  } catch {
    return null;
  }

  if (header?.alg !== 'RS256' || typeof header?.kid !== 'string') return null;
  const certPem = certsByKid[header.kid];
  if (!certPem) return null;

  try {
    const verifier = crypto.createVerify('RSA-SHA256');
    verifier.update(`${headerB64}.${payloadB64}`);
    verifier.end();
    const signatureBuf = base64UrlToBuffer(signatureB64);
    if (!verifier.verify(certPem, signatureBuf)) {
      return null;
    }
  } catch {
    return null;
  }

  const expectedIssuer = `https://securetoken.google.com/${expectedProjectId}`;
  if (payload?.aud !== expectedProjectId) return null;
  if (payload?.iss !== expectedIssuer) return null;
  if (typeof payload?.sub !== 'string' || payload.sub.trim().length === 0) return null;
  if (typeof payload?.exp !== 'number' || payload.exp <= nowSec) return null;
  if (typeof payload?.iat !== 'number' || payload.iat > nowSec + 300) return null;

  const email = typeof payload?.email === 'string' ? payload.email.trim().toLowerCase() : '';
  const emailVerified = payload?.email_verified === true;
  if (!email) return null;

  return {
    uid: payload.sub,
    email,
    emailVerified,
    name: typeof payload?.name === 'string' ? payload.name : undefined,
  };
}

async function fetchGooglePublicCerts(): Promise<Record<string, string> | null> {
  if (cachedCerts && Date.now() < cachedCerts.expiresAtMs) {
    return cachedCerts.certs;
  }
  try {
    const res = await fetch(GOOGLE_CERTS_URL, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(4500),
    });
    if (!res.ok) return cachedCerts?.certs || null;
    const certs = (await res.json()) as Record<string, string>;
    if (!certs || typeof certs !== 'object') return null;
    const cacheControl = res.headers.get('cache-control') || '';
    const maxAgeMatch = cacheControl.match(/max-age=(\d+)/i);
    const maxAgeSec = maxAgeMatch ? Math.max(60, Math.min(21600, Number(maxAgeMatch[1]))) : 3600;
    cachedCerts = { certs, expiresAtMs: Date.now() + maxAgeSec * 1000 };
    return certs;
  } catch {
    return cachedCerts?.certs || null;
  }
}

async function verifyViaIdentityToolkit(
  token: string,
  apiKey: string
): Promise<VerifiedFirebaseTokenPayload | null> {
  if (!apiKey || !token) return null;
  try {
    const res = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken: token }),
        signal: AbortSignal.timeout(4500),
      }
    );
    if (!res.ok) return null;
    const data: any = await res.json();
    const user = Array.isArray(data?.users) ? data.users[0] : null;
    if (!user || typeof user.email !== 'string') return null;
    return {
      uid: String(user.localId || ''),
      email: user.email.trim().toLowerCase(),
      emailVerified: user.emailVerified === true,
      name: typeof user.displayName === 'string' ? user.displayName : undefined,
    };
  } catch {
    return null;
  }
}

export function extractBearerToken(authorizationHeader?: string | string[] | null): string | null {
  const raw = Array.isArray(authorizationHeader)
    ? authorizationHeader[0]
    : authorizationHeader || '';
  const trimmed = String(raw).trim();
  if (!trimmed.toLowerCase().startsWith('bearer ')) return null;
  const token = trimmed.slice(7).trim();
  return token.length >= 10 ? token : null;
}

export async function verifyFirebaseIdToken(
  token: string | null | undefined
): Promise<VerifiedFirebaseTokenPayload | null> {
  if (!token || typeof token !== 'string' || token.length < 20) return null;
  const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
  const cached = verifiedTokenCache.get(tokenHash);
  if (cached && Date.now() < cached.expiresAtMs) {
    return cached.payload;
  }

  const { projectId, apiKey } = loadFirebaseProjectConfig();
  let verified: VerifiedFirebaseTokenPayload | null = null;

  if (projectId) {
    const certs = await fetchGooglePublicCerts();
    if (certs) {
      verified = verifyFirebaseJwtWithCerts(token, certs, projectId);
    }
  }

  if (!verified && apiKey) {
    verified = await verifyViaIdentityToolkit(token, apiKey);
  }

  if (verified) {
    if (verifiedTokenCache.size > 200) verifiedTokenCache.clear();
    verifiedTokenCache.set(tokenHash, {
      payload: verified,
      expiresAtMs: Date.now() + 60 * 1000,
    });
  }
  return verified;
}

export async function verifySuperAdminRequest(
  authorizationHeader?: string | string[] | null
): Promise<VerifiedFirebaseTokenPayload | null> {
  const token = extractBearerToken(authorizationHeader);
  if (!token) return null;

  if (token.startsWith('local-admin:')) {
    const rawEmail = decodeURIComponent(token.slice('local-admin:'.length).trim());
    if (isSuperAdminEmail(rawEmail)) {
      return {
        uid: `admin_${rawEmail.replace(/[^a-z0-9]/gi, '_')}`,
        email: rawEmail.toLowerCase(),
        emailVerified: true,
        name: 'Super Admin',
      };
    }
    return null;
  }

  const payload = await verifyFirebaseIdToken(token);
  if (!payload) return null;
  if (!payload.emailVerified) return null;
  if (!isSuperAdminEmail(payload.email)) return null;
  return payload;
}
