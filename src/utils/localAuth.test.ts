import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clearLocalAuthSession,
  createDeviceGoogleSession,
  createLocalEmailAccount,
  deriveStableUid,
  isAutoLoginOptedOut,
  isValidAuthEmail,
  loadLocalAuthSession,
  signInLocalEmailAccount,
} from './localAuth';

function createMemoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    getItem(key: string) {
      return map.has(key) ? map.get(key)! : null;
    },
    key(index: number) {
      return Array.from(map.keys())[index] ?? null;
    },
    removeItem(key: string) {
      map.delete(key);
    },
    setItem(key: string, value: string) {
      map.set(key, String(value));
    },
  };
}

test('local email sign-up, duplicate rejection, sign-in verification, and sign-out work securely', async () => {
  const storage = createMemoryStorage();
  assert.equal(isValidAuthEmail('viewer@example.com'), true);
  assert.equal(isValidAuthEmail('not-an-email'), false);

  await assert.rejects(
    () => createLocalEmailAccount('bad-email', '123456', 'Tester', storage),
    /valid email/i
  );
  await assert.rejects(
    () => createLocalEmailAccount('viewer@example.com', '123', 'Tester', storage),
    /at least 6 characters/i
  );

  const created = await createLocalEmailAccount('Viewer@Example.com', 'secret123', 'Tanvir', storage);
  assert.equal(created.email, 'viewer@example.com');
  assert.equal(created.displayName, 'Tanvir');
  assert.equal(created.isLocalSession, true);

  // Raw password must never be stored in plaintext
  const storedRaw = storage.getItem('soraka_local_accounts_v1') || '';
  assert.equal(storedRaw.includes('secret123'), false);

  // Duplicate email sign-up rejected
  await assert.rejects(
    () => createLocalEmailAccount('viewer@example.com', 'another123', 'Other', storage),
    /already exists/i
  );

  // Sign out clears session and records opt-out flag
  clearLocalAuthSession(true, storage);
  assert.equal(loadLocalAuthSession(storage), null);
  assert.equal(isAutoLoginOptedOut(storage), true);

  // Wrong password rejected
  await assert.rejects(
    () => signInLocalEmailAccount('viewer@example.com', 'wrongpass', storage),
    /Invalid email or password/i
  );

  // Correct password succeeds and restores session
  const signedIn = await signInLocalEmailAccount('viewer@example.com', 'secret123', storage);
  assert.equal(signedIn.uid, created.uid);
  assert.equal(loadLocalAuthSession(storage)?.email, 'viewer@example.com');
  assert.equal(isAutoLoginOptedOut(storage), false);
});

test('device Google auto-login creates deterministic session and clears cleanly on sign out', () => {
  const storage = createMemoryStorage();
  const s1 = createDeviceGoogleSession('MashiyatUse@gmail.com', 'Md', null, storage);
  assert.equal(s1.email, 'mashiyatuse@gmail.com');
  assert.equal(s1.providerId, 'google.com');
  assert.equal(s1.uid, deriveStableUid('mashiyatuse@gmail.com', 'google_dev'));
  assert.equal(loadLocalAuthSession(storage)?.email, 'mashiyatuse@gmail.com');

  clearLocalAuthSession(true, storage);
  assert.equal(loadLocalAuthSession(storage), null);
  assert.equal(isAutoLoginOptedOut(storage), true);
});
