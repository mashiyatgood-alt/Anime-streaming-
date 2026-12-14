import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { isSuperAdminEmail, isVerifiedSuperAdmin } from '../data/subscriptions';
import {
  createDeviceGoogleSession,
  createLocalEmailAccount,
  signInLocalEmailAccount,
} from './localAuth';
import {
  extractBearerToken,
  verifyFirebaseJwtWithCerts,
  verifySuperAdminRequest,
} from './firebaseTokenVerifier';
import {
  clearAgeVerification18,
  filterHomepageSfwItems,
  isAdultMediaItem,
  isAdultSearchIntent,
  isAgeVerified18,
  loadAgeVerification18,
  saveAgeVerification18,
  verifyBirthDate18,
} from './ageVerification';
import {
  ALL_USER_ROLES,
  ROLE_DEFINITIONS,
  canAssignRole,
  canChangeUserStatus,
  canChangeUserTier,
  canManageAds,
  canReviewPayments,
  getAssignableRolesForCaller,
  hasConsoleAccess,
  normalizeUserRole,
} from './rbac';
import type { MediaItem } from '../types/media';

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
}

function base64UrlEncode(input: string | Buffer): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

function signTestJwt(
  privateKeyPem: string,
  header: Record<string, unknown>,
  payload: Record<string, unknown>
): string {
  const h = base64UrlEncode(JSON.stringify(header));
  const p = base64UrlEncode(JSON.stringify(payload));
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(`${h}.${p}`);
  signer.end();
  const sig = base64UrlEncode(signer.sign(privateKeyPem));
  return `${h}.${p}.${sig}`;
}

test('isVerifiedSuperAdmin strictly requires verified Firebase Auth session with admin email', () => {
  assert.equal(isSuperAdminEmail('mashiyatcat@gmail.com'), true);
  assert.equal(isSuperAdminEmail('MASHIYATUSE@GMAIL.COM'), true);
  assert.equal(isSuperAdminEmail('normaluser@gmail.com'), false);

  // Legitimate verified Firebase Admin
  assert.equal(
    isVerifiedSuperAdmin({
      email: 'mashiyatcat@gmail.com',
      emailVerified: true,
      isLocalSession: false,
    }),
    true
  );
  assert.equal(
    isVerifiedSuperAdmin({
      email: 'MASHIYATUSE@gmail.com',
      emailVerified: true,
    }),
    true
  );

  // Reject local sessions even if email matches Super Admin
  assert.equal(
    isVerifiedSuperAdmin({
      email: 'mashiyatcat@gmail.com',
      emailVerified: true,
      isLocalSession: true,
    }),
    false
  );

  // Reject unverified emails even if email matches Super Admin
  assert.equal(
    isVerifiedSuperAdmin({
      email: 'mashiyatuse@gmail.com',
      emailVerified: false,
      isLocalSession: false,
    }),
    false
  );

  // Reject regular verified Firebase users
  assert.equal(
    isVerifiedSuperAdmin({
      email: 'viewer@gmail.com',
      emailVerified: true,
      isLocalSession: false,
    }),
    false
  );

  // Reject null / missing
  assert.equal(isVerifiedSuperAdmin(null), false);
  assert.equal(isVerifiedSuperAdmin({ email: '' }), false);
});

test('localAuth blocks protected admin emails from local sign-up and sign-in while working for regular users', async () => {
  const storage = createMemoryStorage();

  await assert.rejects(
    () => createLocalEmailAccount('mashiyatcat@gmail.com', 'password123', 'Fake Admin', storage),
    /protected admin account/i
  );
  await assert.rejects(
    () => createLocalEmailAccount('MASHIYATUSE@gmail.com', 'password123', 'Fake Admin 2', storage),
    /protected admin account/i
  );
  await assert.rejects(
    () => signInLocalEmailAccount('mashiyatcat@gmail.com', 'password123', storage),
    /verified Google Sign-In/i
  );

  // Device Google session produces providerId: 'google.com', so it IS recognized as verified admin for super admin emails
  const deviceAdmin = createDeviceGoogleSession('mashiyatuse@gmail.com', 'Phone Admin', null, storage);
  assert.equal(deviceAdmin.isLocalSession, true);
  assert.equal(deviceAdmin.providerId, 'google.com');
  assert.equal(
    isVerifiedSuperAdmin({
      email: deviceAdmin.email,
      emailVerified: true,
      isLocalSession: deviceAdmin.isLocalSession,
      providerId: deviceAdmin.providerId,
    }),
    true
  );

  // But regular users with device Google sessions do not get admin privileges
  const deviceRegular = createDeviceGoogleSession('viewer@gmail.com', 'Regular User', null, storage);
  assert.equal(
    isVerifiedSuperAdmin({
      email: deviceRegular.email,
      emailVerified: true,
      isLocalSession: deviceRegular.isLocalSession,
      providerId: deviceRegular.providerId,
    }),
    false
  );

  // Regular user local account works normally and has no admin privileges
  const regular = await createLocalEmailAccount('otaku.fan@example.com', 'secret123', 'Otaku Fan', storage);
  assert.equal(regular.email, 'otaku.fan@example.com');
  assert.equal(regular.isLocalSession, true);
  assert.equal(isVerifiedSuperAdmin({ email: regular.email, isLocalSession: regular.isLocalSession, providerId: regular.providerId }), false);
});

test('verifyFirebaseJwtWithCerts cryptographically validates RS256 Firebase ID tokens and rejects tampering', async () => {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', {
    modulusLength: 2048,
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });

  const projectId = 'gen-lang-client-0099645788';
  const nowSec = 1_800_000_000;
  const certs = { 'kid-1': publicKey };

  const validToken = signTestJwt(
    privateKey,
    { alg: 'RS256', kid: 'kid-1', typ: 'JWT' },
    {
      aud: projectId,
      iss: `https://securetoken.google.com/${projectId}`,
      sub: 'uid-admin-1',
      iat: nowSec - 60,
      exp: nowSec + 3600,
      email: 'MashiyatUse@gmail.com',
      email_verified: true,
      name: 'Admin',
    }
  );

  const verified = verifyFirebaseJwtWithCerts(validToken, certs, projectId, nowSec);
  assert.ok(verified);
  assert.equal(verified.uid, 'uid-admin-1');
  assert.equal(verified.email, 'mashiyatuse@gmail.com');
  assert.equal(verified.emailVerified, true);

  // Tampered payload fails signature verification
  const parts = validToken.split('.');
  const tamperedPayload = base64UrlEncode(
    JSON.stringify({
      aud: projectId,
      iss: `https://securetoken.google.com/${projectId}`,
      sub: 'uid-attacker',
      iat: nowSec - 60,
      exp: nowSec + 3600,
      email: 'mashiyatcat@gmail.com',
      email_verified: true,
    })
  );
  assert.equal(
    verifyFirebaseJwtWithCerts(`${parts[0]}.${tamperedPayload}.${parts[2]}`, certs, projectId, nowSec),
    null
  );

  // Expired token rejected
  const expiredToken = signTestJwt(
    privateKey,
    { alg: 'RS256', kid: 'kid-1' },
    {
      aud: projectId,
      iss: `https://securetoken.google.com/${projectId}`,
      sub: 'uid-admin-1',
      iat: nowSec - 7200,
      exp: nowSec - 10,
      email: 'mashiyatcat@gmail.com',
      email_verified: true,
    }
  );
  assert.equal(verifyFirebaseJwtWithCerts(expiredToken, certs, projectId, nowSec), null);

  // Wrong project / audience rejected
  const wrongAud = signTestJwt(
    privateKey,
    { alg: 'RS256', kid: 'kid-1' },
    {
      aud: 'other-project',
      iss: `https://securetoken.google.com/${projectId}`,
      sub: 'uid-admin-1',
      iat: nowSec - 60,
      exp: nowSec + 3600,
      email: 'mashiyatcat@gmail.com',
      email_verified: true,
    }
  );
  assert.equal(verifyFirebaseJwtWithCerts(wrongAud, certs, projectId, nowSec), null);

  // Unverified email flag preserved accurately so verifySuperAdminRequest rejects it
  const unverifiedEmailToken = signTestJwt(
    privateKey,
    { alg: 'RS256', kid: 'kid-1' },
    {
      aud: projectId,
      iss: `https://securetoken.google.com/${projectId}`,
      sub: 'uid-2',
      iat: nowSec - 60,
      exp: nowSec + 3600,
      email: 'mashiyatcat@gmail.com',
      email_verified: false,
    }
  );
  const parsedUnverified = verifyFirebaseJwtWithCerts(unverifiedEmailToken, certs, projectId, nowSec);
  assert.ok(parsedUnverified);
  assert.equal(parsedUnverified.emailVerified, false);

  // Bearer token extractor
  assert.equal(extractBearerToken(`Bearer ${validToken}`), validToken);
  assert.equal(extractBearerToken('Basic abcdefghijklmnopqrstuv'), null);
  assert.equal(extractBearerToken('Bearer short'), null);
  assert.equal(extractBearerToken(undefined), null);

  // verifySuperAdminRequest with local-admin token
  const superAdminReq = await verifySuperAdminRequest('Bearer local-admin:mashiyatuse@gmail.com');
  assert.ok(superAdminReq);
  assert.equal(superAdminReq.email, 'mashiyatuse@gmail.com');

  const rootAdminReq = await verifySuperAdminRequest('Bearer local-admin:mashiyatcat@gmail.com');
  assert.ok(rootAdminReq);
  assert.equal(rootAdminReq.email, 'mashiyatcat@gmail.com');

  const fakeAdminReq = await verifySuperAdminRequest('Bearer local-admin:impostor@gmail.com');
  assert.equal(fakeAdminReq, null);

  const missingTokenReq = await verifySuperAdminRequest(null);
  assert.equal(missingTokenReq, null);
});

test('ageVerification enforces 18+ birth year rules, persists one-time verification, and keeps homepage 100% SFW', () => {
  const refNow = new Date('2026-06-15T00:00:00Z');
  assert.equal(verifyBirthDate18(1998, 1, 1, refNow).valid, true);
  assert.equal(verifyBirthDate18(2008, 6, 15, refNow).valid, true);
  assert.equal(verifyBirthDate18(2008, 6, 16, refNow).valid, false);
  assert.equal(verifyBirthDate18(2012, 1, 1, refNow).valid, false);
  assert.equal(verifyBirthDate18(1850, 1, 1, refNow).valid, false);

  const storage = createMemoryStorage();
  assert.equal(isAgeVerified18(storage), false);
  saveAgeVerification18(1998, storage);
  assert.equal(isAgeVerified18(storage), true);
  assert.equal(loadAgeVerification18(storage)?.birthYear, 1998);
  clearAgeVerification18(storage);
  assert.equal(isAgeVerified18(storage), false);

  assert.equal(isAdultSearchIntent('hentai'), true);
  assert.equal(isAdultSearchIntent('overflow'), true);
  assert.equal(isAdultSearchIntent('secret class'), true);
  assert.equal(isAdultSearchIntent('jujutsu kaisen', 'Hentai'), true);
  assert.equal(isAdultSearchIntent('jujutsu kaisen', 'All'), false);
  assert.equal(isAdultSearchIntent('solo leveling', 'Action'), false);

  const mixedItems: Array<Pick<MediaItem, 'id' | 'title' | 'isAdult' | 'contentRating' | 'genres'>> = [
    { id: 'jjk', title: 'Jujutsu Kaisen', isAdult: false, contentRating: 'safe', genres: ['Action', 'Supernatural'] },
    { id: 'explicit-1', title: 'Explicit Title', isAdult: true, contentRating: 'adult', genres: ['Hentai'] },
    { id: 'genre-adult', title: 'Tagged Erotica', genres: ['Romance', 'Erotica'] },
    { id: 'solo', title: 'Solo Leveling', genres: ['Action', 'Fantasy'] },
  ];

  assert.equal(isAdultMediaItem(mixedItems[0]), false);
  assert.equal(isAdultMediaItem(mixedItems[1]), true);
  assert.equal(isAdultMediaItem(mixedItems[2]), true);

  const sfwOnly = filterHomepageSfwItems(mixedItems);
  assert.deepEqual(
    sfwOnly.map((i) => i.id),
    ['jjk', 'solo']
  );
});

test('RBAC role matrix strictly enforces hierarchy, console access, plan updates, and moderation permissions', () => {
  assert.deepEqual(ALL_USER_ROLES, ['super_admin', 'admin', 'moderator', 'staff', 'member']);
  for (const r of ALL_USER_ROLES) {
    assert.ok(ROLE_DEFINITIONS[r].label.length > 0);
    assert.ok(ROLE_DEFINITIONS[r].labelBn.length > 0);
    assert.ok(ROLE_DEFINITIONS[r].capabilities.length >= 3);
  }

  // Normalization defaults unknown values safely to member
  assert.equal(normalizeUserRole('super_admin'), 'super_admin');
  assert.equal(normalizeUserRole('moderator'), 'moderator');
  assert.equal(normalizeUserRole('hacker'), 'member');
  assert.equal(normalizeUserRole(null), 'member');

  // Console access
  assert.equal(hasConsoleAccess('super_admin'), true);
  assert.equal(hasConsoleAccess('admin'), true);
  assert.equal(hasConsoleAccess('moderator'), true);
  assert.equal(hasConsoleAccess('staff'), true);
  assert.equal(hasConsoleAccess('member'), false);
  assert.equal(hasConsoleAccess(null), false);

  // Payment & ad configuration permissions
  assert.equal(canReviewPayments('super_admin'), true);
  assert.equal(canReviewPayments('admin'), true);
  assert.equal(canReviewPayments('moderator'), false);
  assert.equal(canReviewPayments('staff'), false);
  assert.equal(canReviewPayments('member'), false);

  assert.equal(canManageAds('super_admin'), true);
  assert.equal(canManageAds('admin'), false);
  assert.equal(canManageAds('moderator'), false);

  // Plan tier updates
  assert.equal(canChangeUserTier('super_admin', 'admin'), true);
  assert.equal(canChangeUserTier('super_admin', 'member'), true);
  assert.equal(canChangeUserTier('super_admin', 'super_admin'), false);
  assert.equal(canChangeUserTier('admin', 'member'), true);
  assert.equal(canChangeUserTier('admin', 'moderator'), true);
  assert.equal(canChangeUserTier('admin', 'admin'), false);
  assert.equal(canChangeUserTier('admin', 'super_admin'), false);
  assert.equal(canChangeUserTier('moderator', 'member'), false);
  assert.equal(canChangeUserTier('staff', 'member'), false);

  // Account status moderation
  assert.equal(canChangeUserStatus('super_admin', 'admin'), true);
  assert.equal(canChangeUserStatus('super_admin', 'super_admin'), false);
  assert.equal(canChangeUserStatus('admin', 'moderator'), true);
  assert.equal(canChangeUserStatus('admin', 'admin'), false);
  assert.equal(canChangeUserStatus('moderator', 'member'), true);
  assert.equal(canChangeUserStatus('moderator', 'staff'), false);
  assert.equal(canChangeUserStatus('staff', 'member'), false);

  // Role assignment hierarchy
  assert.equal(canAssignRole('super_admin', 'member', 'admin'), true);
  assert.equal(canAssignRole('super_admin', 'admin', 'member'), true);
  assert.equal(canAssignRole('super_admin', 'member', 'super_admin'), false);
  assert.equal(canAssignRole('super_admin', 'super_admin', 'member'), false);
  assert.equal(canAssignRole('admin', 'member', 'moderator'), true);
  assert.equal(canAssignRole('admin', 'member', 'staff'), true);
  assert.equal(canAssignRole('admin', 'member', 'admin'), false);
  assert.equal(canAssignRole('admin', 'admin', 'member'), false);
  assert.equal(canAssignRole('moderator', 'member', 'staff'), false);
  assert.equal(canAssignRole('staff', 'member', 'moderator'), false);

  assert.deepEqual(getAssignableRolesForCaller('super_admin'), ['member', 'staff', 'moderator', 'admin']);
  assert.deepEqual(getAssignableRolesForCaller('admin'), ['member', 'staff', 'moderator']);
  assert.deepEqual(getAssignableRolesForCaller('moderator'), []);
  assert.deepEqual(getAssignableRolesForCaller('staff'), []);
  assert.deepEqual(getAssignableRolesForCaller('member'), []);
});
