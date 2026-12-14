import { isSuperAdminEmail } from '../data/subscriptions';

export interface SorakaAuthUser {
  uid: string;
  email: string | null;
  displayName: string | null;
  photoURL: string | null;
  providerId: string;
  isLocalSession?: boolean;
}

interface StoredLocalAccount {
  uid: string;
  email: string;
  displayName: string;
  photoURL: string | null;
  salt: string;
  passwordHash: string;
  provider: 'password' | 'device-google';
  createdAtMs: number;
}

const ACCOUNTS_STORAGE_KEY = 'soraka_local_accounts_v1';
const SESSION_STORAGE_KEY = 'soraka_local_session_v1';
const AUTO_LOGIN_OPT_OUT_KEY = 'soraka_auto_login_optout_v1';

export function normalizeAuthEmail(raw: string): string {
  return String(raw || '').trim().toLowerCase();
}

export function isValidAuthEmail(raw: string): boolean {
  const email = normalizeAuthEmail(raw);
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email);
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function generateSalt(): string {
  const bytes = new Uint8Array(16);
  if (typeof globalThis !== 'undefined' && globalThis.crypto?.getRandomValues) {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  return bytesToHex(bytes);
}

export async function hashAccountPassword(password: string, salt: string): Promise<string> {
  const payload = `soraka-v1:${salt}:${password}`;
  if (typeof globalThis !== 'undefined' && globalThis.crypto?.subtle) {
    const data = new TextEncoder().encode(payload);
    const digest = await globalThis.crypto.subtle.digest('SHA-256', data);
    return bytesToHex(new Uint8Array(digest));
  }
  // Deterministic fallback hash only if Web Crypto subtle is unavailable
  let h1 = 0xdeadbeef ^ salt.length;
  let h2 = 0x41c6ce57 ^ password.length;
  for (let i = 0; i < payload.length; i++) {
    const ch = payload.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (
    (h2 >>> 0).toString(16).padStart(8, '0') +
    (h1 >>> 0).toString(16).padStart(8, '0')
  );
}

export function deriveStableUid(email: string, prefix = 'local'): string {
  const norm = normalizeAuthEmail(email);
  let hash = 2166136261;
  for (let i = 0; i < norm.length; i++) {
    hash ^= norm.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const slug = norm.replace(/[^a-z0-9]/g, '').slice(0, 14) || 'user';
  return `${prefix}_${slug}_${(hash >>> 0).toString(36)}`;
}

function getStorage(customStorage?: Storage): Storage | null {
  if (customStorage) return customStorage;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    // ignore storage access error
  }
  return null;
}

function readStoredAccounts(storage?: Storage): Record<string, StoredLocalAccount> {
  const store = getStorage(storage);
  if (!store) return {};
  try {
    const raw = store.getItem(ACCOUNTS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeStoredAccounts(accounts: Record<string, StoredLocalAccount>, storage?: Storage): void {
  const store = getStorage(storage);
  if (!store) return;
  try {
    store.setItem(ACCOUNTS_STORAGE_KEY, JSON.stringify(accounts));
  } catch {
    // ignore quota error
  }
}

export function loadLocalAuthSession(storage?: Storage): SorakaAuthUser | null {
  const store = getStorage(storage);
  if (!store) return null;
  try {
    const raw = store.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed.uid !== 'string' || typeof parsed.email !== 'string') {
      return null;
    }
    return {
      uid: parsed.uid,
      email: parsed.email,
      displayName: typeof parsed.displayName === 'string' ? parsed.displayName : null,
      photoURL: typeof parsed.photoURL === 'string' ? parsed.photoURL : null,
      providerId: typeof parsed.providerId === 'string' ? parsed.providerId : 'password',
      isLocalSession: true,
    };
  } catch {
    return null;
  }
}

export function saveLocalAuthSession(session: SorakaAuthUser, storage?: Storage): void {
  const store = getStorage(storage);
  if (!store) return;
  try {
    store.setItem(
      SESSION_STORAGE_KEY,
      JSON.stringify({
        uid: session.uid,
        email: session.email,
        displayName: session.displayName,
        photoURL: session.photoURL,
        providerId: session.providerId,
        isLocalSession: true,
      })
    );
    store.removeItem(AUTO_LOGIN_OPT_OUT_KEY);
  } catch {
    // ignore quota error
  }
}

export function clearLocalAuthSession(markOptOut = true, storage?: Storage): void {
  const store = getStorage(storage);
  if (!store) return;
  try {
    store.removeItem(SESSION_STORAGE_KEY);
    if (markOptOut) {
      store.setItem(AUTO_LOGIN_OPT_OUT_KEY, '1');
    }
  } catch {
    // ignore error
  }
}

export function isAutoLoginOptedOut(storage?: Storage): boolean {
  const store = getStorage(storage);
  if (!store) return false;
  try {
    return store.getItem(AUTO_LOGIN_OPT_OUT_KEY) === '1';
  } catch {
    return false;
  }
}

export function clearAutoLoginOptOut(storage?: Storage): void {
  const store = getStorage(storage);
  if (!store) return;
  try {
    store.removeItem(AUTO_LOGIN_OPT_OUT_KEY);
  } catch {
    // ignore error
  }
}

export async function createLocalEmailAccount(
  rawEmail: string,
  password: string,
  displayName: string,
  storage?: Storage
): Promise<SorakaAuthUser> {
  const email = normalizeAuthEmail(rawEmail);
  if (!isValidAuthEmail(email)) {
    throw new Error('Please enter a valid email address.');
  }
  if (isSuperAdminEmail(email)) {
    throw new Error('This email belongs to a protected admin account. Please sign in with Google.');
  }
  if (typeof password !== 'string' || password.length < 6) {
    throw new Error('Password must be at least 6 characters.');
  }

  const accounts = readStoredAccounts(storage);
  if (accounts[email] && accounts[email].provider === 'password') {
    throw new Error('An account with this email already exists. Please sign in instead.');
  }

  const salt = generateSalt();
  const passwordHash = await hashAccountPassword(password, salt);
  const cleanName = displayName.trim() || email.split('@')[0] || 'Soraka Viewer';
  const uid = deriveStableUid(email, 'local');

  accounts[email] = {
    uid,
    email,
    displayName: cleanName,
    photoURL: null,
    salt,
    passwordHash,
    provider: 'password',
    createdAtMs: Date.now(),
  };
  writeStoredAccounts(accounts, storage);

  const session: SorakaAuthUser = {
    uid,
    email,
    displayName: cleanName,
    photoURL: null,
    providerId: 'password',
    isLocalSession: true,
  };
  saveLocalAuthSession(session, storage);
  return session;
}

export async function signInLocalEmailAccount(
  rawEmail: string,
  password: string,
  storage?: Storage
): Promise<SorakaAuthUser> {
  const email = normalizeAuthEmail(rawEmail);
  if (!isValidAuthEmail(email)) {
    throw new Error('Please enter a valid email address.');
  }
  if (isSuperAdminEmail(email)) {
    throw new Error('Admin accounts must sign in with verified Google Sign-In.');
  }
  if (!password) {
    throw new Error('Please enter your password.');
  }

  const accounts = readStoredAccounts(storage);
  const record = accounts[email];
  if (!record || record.provider !== 'password') {
    throw new Error('No account found for this email. Tap "Create Account" to register first.');
  }

  const candidateHash = await hashAccountPassword(password, record.salt);
  if (candidateHash !== record.passwordHash) {
    throw new Error('Invalid email or password. Please verify your credentials.');
  }

  const session: SorakaAuthUser = {
    uid: record.uid,
    email: record.email,
    displayName: record.displayName,
    photoURL: record.photoURL,
    providerId: 'password',
    isLocalSession: true,
  };
  saveLocalAuthSession(session, storage);
  return session;
}

export function createDeviceGoogleSession(
  rawEmail: string,
  displayName?: string | null,
  photoURL?: string | null,
  storage?: Storage
): SorakaAuthUser {
  const email = normalizeAuthEmail(rawEmail);
  if (!isValidAuthEmail(email)) {
    throw new Error('Invalid Google account email on device.');
  }
  const cleanName = (displayName || '').trim() || email.split('@')[0] || 'Soraka Viewer';
  const session: SorakaAuthUser = {
    uid: deriveStableUid(email, 'google_dev'),
    email,
    displayName: cleanName,
    photoURL: photoURL || null,
    providerId: 'google.com',
    isLocalSession: true,
  };
  saveLocalAuthSession(session, storage);
  return session;
}
