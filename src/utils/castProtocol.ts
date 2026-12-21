import type { MediaType } from '../types/media';

export const CAST_PAIRING_CODE_LENGTH = 6;
export const CAST_MIN_PAIRING_TTL_MS = 2 * 60 * 1000; // 2 minutes
export const CAST_DEFAULT_PAIRING_TTL_MS = 3 * 60 * 1000; // 3 minutes
export const CAST_MAX_PAIRING_TTL_MS = 5 * 60 * 1000; // 5 minutes
export const CAST_SESSION_IDLE_TTL_MS = 4 * 60 * 60 * 1000; // 4 hours while connected
export const CAST_HEARTBEAT_STALE_MS = 90 * 1000; // 90 seconds
export const CAST_PAIR_RATE_LIMIT_MAX_ATTEMPTS = 6;
export const CAST_PAIR_RATE_LIMIT_WINDOW_MS = 60 * 1000; // 1 minute
export const CAST_PAIR_LOCKOUT_MS = 2 * 60 * 1000; // 2 minutes lockout after repeated failures

export type CastSessionStatus =
  | 'waiting'
  | 'paired'
  | 'buffering'
  | 'playing'
  | 'paused'
  | 'ended'
  | 'disconnected'
  | 'expired'
  | 'error';

export type CastDeviceType = 'tv' | 'mobile' | 'tablet' | 'desktop' | 'chromecast' | 'unknown';

export type CastStreamKind = 'video' | 'hls' | 'dash' | 'iframe' | 'youtube' | 'cinema';

export interface CastSubtitleTrack {
  id: string;
  label: string;
  lang: string;
  url?: string;
}

export interface CastAudioTrack {
  id: string;
  label: string;
  lang: string;
  hlsTrackId?: number;
}

export interface CastDevice {
  id: string;
  userId?: string;
  deviceName: string;
  deviceType: CastDeviceType;
  lastConnectedAt: number;
}

export interface CastMediaPayload {
  mediaId: string;
  title: string;
  mediaType: MediaType;
  coverUrl: string;
  bannerUrl?: string;
  episodeId?: string;
  episodeNumber?: number;
  episodeTitle?: string;
  totalEpisodes?: number;
  chapterNumber?: number;
  chapterTitle?: string;
  pageNumber?: number;
  pageUrls?: string[];
  streamUrl?: string;
  streamKind?: CastStreamKind;
  youtubeVideoId?: string;
  position?: number;
  duration?: number;
  isPlaying?: boolean;
  subtitleLang?: string | null;
  audioTrackId?: string | null;
  availableSubtitles?: CastSubtitleTrack[];
  availableAudioTracks?: CastAudioTrack[];
}

/**
 * Server-side authoritative representation of a CastSession.
 * Sensitive hashes are NEVER serialized to clients.
 */
export interface CastSessionRecord {
  id: string;
  sessionTokenHash: string; // TV receiver token hash
  senderTokenHash: string | null; // Paired mobile/web sender token hash
  pairingCodeHash: string;
  pairingCodeConsumed: boolean;
  tvDeviceId: string;
  tvDeviceName: string;
  senderDeviceId: string | null;
  senderDeviceName: string | null;
  senderDeviceType: CastDeviceType | null;
  status: CastSessionStatus;
  currentMediaId: string | null;
  currentEpisodeId: string | null;
  playbackPosition: number;
  duration: number;
  isPlaying: boolean;
  volume: number;
  isMuted: boolean;
  subtitleLang: string | null;
  audioTrackId: string | null;
  fullscreenRequested: boolean;
  media: CastMediaPayload | null;
  createdAt: number;
  expiresAt: number; // Pairing code expiry while waiting; extended session expiry once paired
  pairingExpiresAt: number;
  lastHeartbeat: number;
  lastError: string | null;
}

/**
 * Sanitized public snapshot returned to authorized TV / sender clients.
 */
export interface CastSessionPublic {
  id: string;
  tvDeviceId: string;
  tvDeviceName: string;
  senderDeviceId: string | null;
  senderDeviceName: string | null;
  senderDeviceType: CastDeviceType | null;
  status: CastSessionStatus;
  currentMediaId: string | null;
  currentEpisodeId: string | null;
  playbackPosition: number;
  duration: number;
  isPlaying: boolean;
  volume: number;
  isMuted: boolean;
  subtitleLang: string | null;
  audioTrackId: string | null;
  fullscreenRequested: boolean;
  media: CastMediaPayload | null;
  createdAt: number;
  expiresAt: number;
  pairingExpiresAt: number;
  lastHeartbeat: number;
  lastError: string | null;
  isPaired: boolean;
  tvOnline: boolean;
  senderOnline: boolean;
  serverTimeMs: number;
}

export type CastCommandType =
  | 'load-media'
  | 'play'
  | 'pause'
  | 'seek'
  | 'volume'
  | 'mute'
  | 'next'
  | 'previous'
  | 'subtitle'
  | 'audio'
  | 'fullscreen'
  | 'page'
  | 'disconnect';

export interface CastCommandPayload {
  type: CastCommandType;
  position?: number;
  volume?: number;
  muted?: boolean;
  subtitleLang?: string | null;
  audioTrackId?: string | null;
  fullscreen?: boolean;
  pageNumber?: number;
  episodeNumber?: number;
  media?: CastMediaPayload;
  reason?: string;
}

export type CastWsIncomingEvent =
  | { type: 'tv:register'; sessionId: string; token: string; deviceName?: string }
  | { type: 'tv:heartbeat'; sessionId: string }
  | { type: 'tv:ready'; sessionId: string; capabilities?: string[] }
  | {
      type: 'tv:playback-state';
      sessionId: string;
      status: CastSessionStatus;
      isPlaying?: boolean;
      position?: number;
      duration?: number;
      volume?: number;
      isMuted?: boolean;
      subtitleLang?: string | null;
      audioTrackId?: string | null;
      error?: string | null;
    }
  | {
      type: 'tv:playback-progress';
      sessionId: string;
      position: number;
      duration?: number;
      isPlaying?: boolean;
    }
  | {
      type: 'sender:pair';
      pairingCode: string;
      deviceName?: string;
      deviceType?: CastDeviceType;
      userId?: string;
    }
  | { type: 'sender:auth'; sessionId: string; token: string }
  | { type: 'sender:play'; sessionId: string }
  | { type: 'sender:pause'; sessionId: string }
  | { type: 'sender:seek'; sessionId: string; position: number }
  | { type: 'sender:volume'; sessionId: string; volume: number }
  | { type: 'sender:mute'; sessionId: string; muted: boolean }
  | { type: 'sender:next'; sessionId: string; media?: CastMediaPayload }
  | { type: 'sender:previous'; sessionId: string; media?: CastMediaPayload }
  | { type: 'sender:subtitle'; sessionId: string; subtitleLang: string | null }
  | { type: 'sender:audio'; sessionId: string; audioTrackId: string | null }
  | { type: 'sender:fullscreen'; sessionId: string; fullscreen?: boolean }
  | { type: 'sender:page'; sessionId: string; pageNumber: number }
  | { type: 'sender:load-media'; sessionId: string; media: CastMediaPayload }
  | { type: 'sender:disconnect'; sessionId: string; regenerate?: boolean };

export type CastWsOutgoingEvent =
  | {
      type: 'pairing:success';
      session: CastSessionPublic;
      senderToken?: string;
      role: 'tv' | 'sender';
    }
  | { type: 'pairing:failed'; error: string; code?: string; retryAfterMs?: number }
  | { type: 'device:connected'; role: 'tv' | 'sender'; device: CastDevice; session: CastSessionPublic }
  | {
      type: 'device:disconnected';
      role: 'tv' | 'sender';
      reason?: string;
      session?: CastSessionPublic;
    }
  | {
      type: 'playback:update';
      command: CastCommandType;
      payload?: Record<string, unknown>;
      session: CastSessionPublic;
      issuedAtMs: number;
    }
  | { type: 'playback:state'; session: CastSessionPublic }
  | {
      type: 'session:regenerated';
      sessionId: string;
      pairingCode: string;
      pairingExpiresAt: number;
      session: CastSessionPublic;
    }
  | { type: 'session:expired'; sessionId: string; reason: string }
  | { type: 'session:error'; error: string; code?: string };

export function clampPairingTtlMs(requestedMs?: number): number {
  if (typeof requestedMs !== 'number' || !Number.isFinite(requestedMs)) {
    return CAST_DEFAULT_PAIRING_TTL_MS;
  }
  return Math.max(CAST_MIN_PAIRING_TTL_MS, Math.min(CAST_MAX_PAIRING_TTL_MS, Math.floor(requestedMs)));
}

/**
 * Generates a cryptographically strong 6-digit numeric pairing code (000000–999999).
 * Uses globalThis.crypto.getRandomValues so it works identically in Node 20+ and browsers.
 */
export function generateNumericPairingCode(
  length = CAST_PAIRING_CODE_LENGTH,
  rng?: () => number
): string {
  const safeLen = Math.max(6, Math.min(8, Math.floor(length)));
  if (rng) {
    let out = '';
    for (let i = 0; i < safeLen; i += 1) {
      const digit = Math.floor(Math.abs(rng()) * 10) % 10;
      out += String(digit);
    }
    return out;
  }
  const cryptoObj = globalThis.crypto;
  if (!cryptoObj || typeof cryptoObj.getRandomValues !== 'function') {
    throw new Error('Secure Web Crypto API unavailable for pairing code generation');
  }
  const bytes = new Uint8Array(safeLen * 2);
  cryptoObj.getRandomValues(bytes);
  let out = '';
  let idx = 0;
  // Rejection sampling removes modulo bias (accept 0..249 only)
  while (out.length < safeLen) {
    if (idx >= bytes.length) {
      cryptoObj.getRandomValues(bytes);
      idx = 0;
    }
    const val = bytes[idx++];
    if (val < 250) {
      out += String(val % 10);
    }
  }
  return out;
}

/**
 * Generates a cryptographically random opaque session token (base64url/hex).
 */
export function generateSessionToken(byteLength = 32): string {
  const cryptoObj = globalThis.crypto;
  if (!cryptoObj || typeof cryptoObj.getRandomValues !== 'function') {
    throw new Error('Secure Web Crypto API unavailable for session token generation');
  }
  const buf = new Uint8Array(byteLength);
  cryptoObj.getRandomValues(buf);
  let hex = '';
  for (let i = 0; i < buf.length; i += 1) {
    hex += buf[i].toString(16).padStart(2, '0');
  }
  return hex;
}

export function normalizeNumericPairingCode(raw?: string | null): string {
  return String(raw || '').replace(/\D/g, '').slice(0, 8);
}

export function isValidNumericPairingCode(raw?: string | null): boolean {
  const clean = normalizeNumericPairingCode(raw);
  return clean.length === CAST_PAIRING_CODE_LENGTH;
}

export function formatNumericPairingCode(raw?: string | null): string {
  const clean = normalizeNumericPairingCode(raw);
  if (clean.length <= 3) return clean;
  return `${clean.slice(0, 3)} ${clean.slice(3, 6)}${clean.length > 6 ? ` ${clean.slice(6)}` : ''}`;
}

export function buildPairDeepLinkUrl(origin: string, pairingCode: string): string {
  const cleanOrigin = origin.replace(/\/+$/, '');
  const cleanCode = normalizeNumericPairingCode(pairingCode);
  return `${cleanOrigin}/?pair=${encodeURIComponent(cleanCode)}`;
}

export function isPairingCodeExpired(pairingExpiresAt: number, nowMs = Date.now()): boolean {
  return nowMs >= pairingExpiresAt;
}

export function computeRemainingSeconds(expiresAt: number, nowMs = Date.now()): number {
  return Math.max(0, Math.ceil((expiresAt - nowMs) / 1000));
}

export function formatCountdownMmSs(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

/**
 * Constant-time string comparison to avoid timing side channels when checking hashes/tokens.
 */
export function constantTimeEqual(a: string, b: string): boolean {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export function sanitizeDeviceName(raw?: unknown, fallback = 'Soraka Device'): string {
  const cleaned = String(raw ?? '')
    .replace(/[\u0000-\u001f\u007f<>]/g, '')
    .trim()
    .slice(0, 64);
  return cleaned || fallback;
}

export function sanitizeDeviceType(raw?: unknown): CastDeviceType {
  if (
    raw === 'tv' ||
    raw === 'mobile' ||
    raw === 'tablet' ||
    raw === 'desktop' ||
    raw === 'chromecast'
  ) {
    return raw;
  }
  return 'unknown';
}

export function isSafeCastMediaUrl(raw?: unknown): boolean {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (!trimmed) return false;
  // Allow same-origin relative proxy routes like /api/video-proxy?url=...
  if (trimmed.startsWith('/')) {
    return !trimmed.startsWith('//');
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function detectStreamKindFromUrl(url?: string, explicitKind?: string): CastStreamKind {
  if (
    explicitKind === 'video' ||
    explicitKind === 'hls' ||
    explicitKind === 'dash' ||
    explicitKind === 'iframe' ||
    explicitKind === 'youtube' ||
    explicitKind === 'cinema'
  ) {
    return explicitKind;
  }
  if (!url) return 'video';
  const lower = url.toLowerCase();
  if (lower.includes('.m3u8')) return 'hls';
  if (lower.includes('.mpd')) return 'dash';
  return 'video';
}

export function validateMediaPayload(raw: unknown): { ok: true; media: CastMediaPayload } | { ok: false; error: string } {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, error: 'Media payload must be an object' };
  }
  const obj = raw as Record<string, unknown>;
  const mediaId = String(obj.mediaId ?? '').trim().slice(0, 128);
  const title = String(obj.title ?? '').trim().slice(0, 180);
  if (!mediaId || !title) {
    return { ok: false, error: 'mediaId and title are required' };
  }

  let streamUrl: string | undefined;
  if (obj.streamUrl !== undefined && obj.streamUrl !== null && String(obj.streamUrl).trim() !== '') {
    if (!isSafeCastMediaUrl(obj.streamUrl)) {
      return { ok: false, error: 'Invalid or unsafe streamUrl protocol' };
    }
    streamUrl = String(obj.streamUrl).trim().slice(0, 4096);
  }

  let coverUrl = '';
  if (typeof obj.coverUrl === 'string' && isSafeCastMediaUrl(obj.coverUrl)) {
    coverUrl = obj.coverUrl.trim().slice(0, 2048);
  }

  let bannerUrl: string | undefined;
  if (typeof obj.bannerUrl === 'string' && isSafeCastMediaUrl(obj.bannerUrl)) {
    bannerUrl = obj.bannerUrl.trim().slice(0, 2048);
  }

  const pageUrls = Array.isArray(obj.pageUrls)
    ? obj.pageUrls.filter((u): u is string => isSafeCastMediaUrl(u)).slice(0, 120)
    : undefined;

  const availableSubtitles: CastSubtitleTrack[] | undefined = Array.isArray(obj.availableSubtitles)
    ? obj.availableSubtitles
        .filter((t): t is Record<string, unknown> => Boolean(t && typeof t === 'object'))
        .slice(0, 24)
        .map((t, i) => ({
          id: String(t.id ?? `sub-${i}`).slice(0, 64),
          label: String(t.label ?? t.lang ?? `Subtitle ${i + 1}`).slice(0, 64),
          lang: String(t.lang ?? 'en').slice(0, 16),
          url: typeof t.url === 'string' && isSafeCastMediaUrl(t.url) ? t.url.slice(0, 2048) : undefined,
        }))
    : undefined;

  const availableAudioTracks: CastAudioTrack[] | undefined = Array.isArray(obj.availableAudioTracks)
    ? obj.availableAudioTracks
        .filter((t): t is Record<string, unknown> => Boolean(t && typeof t === 'object'))
        .slice(0, 16)
        .map((t, i) => ({
          id: String(t.id ?? `audio-${i}`).slice(0, 64),
          label: String(t.label ?? t.lang ?? `Audio ${i + 1}`).slice(0, 64),
          lang: String(t.lang ?? 'ja').slice(0, 16),
          hlsTrackId:
            typeof t.hlsTrackId === 'number' && Number.isFinite(t.hlsTrackId)
              ? Math.floor(t.hlsTrackId)
              : undefined,
        }))
    : undefined;

  const youtubeVideoId =
    typeof obj.youtubeVideoId === 'string' && /^[a-zA-Z0-9_-]{6,20}$/.test(obj.youtubeVideoId.trim())
      ? obj.youtubeVideoId.trim()
      : undefined;

  const position =
    typeof obj.position === 'number' && Number.isFinite(obj.position)
      ? Math.max(0, obj.position)
      : 0;
  const duration =
    typeof obj.duration === 'number' && Number.isFinite(obj.duration)
      ? Math.max(0, obj.duration)
      : 0;

  return {
    ok: true,
    media: {
      mediaId,
      title,
      mediaType: (typeof obj.mediaType === 'string' ? obj.mediaType : 'Anime') as MediaType,
      coverUrl,
      bannerUrl,
      episodeId: typeof obj.episodeId === 'string' ? obj.episodeId.slice(0, 128) : undefined,
      episodeNumber:
        typeof obj.episodeNumber === 'number' && Number.isFinite(obj.episodeNumber)
          ? Math.max(1, Math.floor(obj.episodeNumber))
          : undefined,
      episodeTitle: typeof obj.episodeTitle === 'string' ? obj.episodeTitle.slice(0, 180) : undefined,
      totalEpisodes:
        typeof obj.totalEpisodes === 'number' && Number.isFinite(obj.totalEpisodes)
          ? Math.max(1, Math.floor(obj.totalEpisodes))
          : undefined,
      chapterNumber:
        typeof obj.chapterNumber === 'number' && Number.isFinite(obj.chapterNumber)
          ? Math.max(1, Math.floor(obj.chapterNumber))
          : undefined,
      chapterTitle: typeof obj.chapterTitle === 'string' ? obj.chapterTitle.slice(0, 180) : undefined,
      pageNumber:
        typeof obj.pageNumber === 'number' && Number.isFinite(obj.pageNumber)
          ? Math.max(1, Math.floor(obj.pageNumber))
          : undefined,
      pageUrls,
      streamUrl,
      streamKind: detectStreamKindFromUrl(streamUrl, typeof obj.streamKind === 'string' ? obj.streamKind : undefined),
      youtubeVideoId,
      position,
      duration,
      isPlaying: typeof obj.isPlaying === 'boolean' ? obj.isPlaying : true,
      subtitleLang:
        obj.subtitleLang === null
          ? null
          : typeof obj.subtitleLang === 'string'
            ? obj.subtitleLang.slice(0, 16)
            : null,
      audioTrackId:
        obj.audioTrackId === null
          ? null
          : typeof obj.audioTrackId === 'string'
            ? obj.audioTrackId.slice(0, 64)
            : null,
      availableSubtitles,
      availableAudioTracks,
    },
  };
}

const VALID_COMMANDS = new Set<CastCommandType>([
  'load-media',
  'play',
  'pause',
  'seek',
  'volume',
  'mute',
  'next',
  'previous',
  'subtitle',
  'audio',
  'fullscreen',
  'page',
  'disconnect',
]);

export function validateCastCommand(
  raw: unknown
): { ok: true; command: CastCommandPayload } | { ok: false; error: string } {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, error: 'Command payload must be an object' };
  }
  const obj = raw as Record<string, unknown>;
  const type = obj.type as CastCommandType;
  if (!VALID_COMMANDS.has(type)) {
    return { ok: false, error: `Unsupported cast command: ${String(obj.type)}` };
  }

  if (type === 'seek') {
    const pos = Number(obj.position);
    if (!Number.isFinite(pos) || pos < 0) {
      return { ok: false, error: 'Seek position must be a non-negative number' };
    }
    return { ok: true, command: { type, position: Math.floor(pos * 100) / 100 } };
  }

  if (type === 'volume') {
    const vol = Number(obj.volume);
    if (!Number.isFinite(vol)) {
      return { ok: false, error: 'Volume must be a finite number between 0 and 1' };
    }
    return { ok: true, command: { type, volume: Math.max(0, Math.min(1, vol)) } };
  }

  if (type === 'mute') {
    if (typeof obj.muted !== 'boolean') {
      return { ok: false, error: 'Mute command requires boolean muted field' };
    }
    return { ok: true, command: { type, muted: obj.muted } };
  }

  if (type === 'subtitle') {
    const sub = obj.subtitleLang === null || obj.subtitleLang === '' ? null : String(obj.subtitleLang ?? '').trim().slice(0, 16);
    return { ok: true, command: { type, subtitleLang: sub || null } };
  }

  if (type === 'audio') {
    const track = obj.audioTrackId === null || obj.audioTrackId === '' ? null : String(obj.audioTrackId ?? '').trim().slice(0, 64);
    return { ok: true, command: { type, audioTrackId: track || null } };
  }

  if (type === 'fullscreen') {
    return { ok: true, command: { type, fullscreen: obj.fullscreen !== false } };
  }

  if (type === 'page') {
    const pageNum = Math.floor(Number(obj.pageNumber));
    if (!Number.isFinite(pageNum) || pageNum < 1) {
      return { ok: false, error: 'pageNumber must be >= 1' };
    }
    return { ok: true, command: { type, pageNumber: pageNum } };
  }

  if (type === 'load-media' || ((type === 'next' || type === 'previous') && obj.media)) {
    const validated = validateMediaPayload(obj.media);
    if (!validated.ok) return validated;
    return { ok: true, command: { type, media: validated.media } };
  }

  if (type === 'next' || type === 'previous') {
    const episodeNumber =
      typeof obj.episodeNumber === 'number' && Number.isFinite(obj.episodeNumber) && obj.episodeNumber >= 1
        ? Math.floor(obj.episodeNumber)
        : undefined;
    return { ok: true, command: { type, episodeNumber } };
  }

  return {
    ok: true,
    command: {
      type,
      reason: typeof obj.reason === 'string' ? obj.reason.slice(0, 120) : undefined,
    },
  };
}

export interface PairRateLimitEntry {
  attempts: number;
  windowStartMs: number;
  lockedUntilMs: number;
}

export function checkPairRateLimit(
  entry: PairRateLimitEntry | undefined,
  nowMs = Date.now(),
  maxAttempts = CAST_PAIR_RATE_LIMIT_MAX_ATTEMPTS,
  windowMs = CAST_PAIR_RATE_LIMIT_WINDOW_MS
): { allowed: true } | { allowed: false; retryAfterMs: number } {
  if (!entry) return { allowed: true };
  if (entry.lockedUntilMs > nowMs) {
    return { allowed: false, retryAfterMs: entry.lockedUntilMs - nowMs };
  }
  if (nowMs - entry.windowStartMs > windowMs) {
    return { allowed: true };
  }
  if (entry.attempts >= maxAttempts) {
    return { allowed: false, retryAfterMs: windowMs - (nowMs - entry.windowStartMs) };
  }
  return { allowed: true };
}

export function recordPairFailure(
  entry: PairRateLimitEntry | undefined,
  nowMs = Date.now(),
  maxAttempts = CAST_PAIR_RATE_LIMIT_MAX_ATTEMPTS,
  windowMs = CAST_PAIR_RATE_LIMIT_WINDOW_MS,
  lockoutMs = CAST_PAIR_LOCKOUT_MS
): PairRateLimitEntry {
  if (!entry || nowMs - entry.windowStartMs > windowMs) {
    return {
      attempts: 1,
      windowStartMs: nowMs,
      lockedUntilMs: 0,
    };
  }
  const attempts = entry.attempts + 1;
  return {
    attempts,
    windowStartMs: entry.windowStartMs,
    lockedUntilMs: attempts >= maxAttempts ? nowMs + lockoutMs : entry.lockedUntilMs,
  };
}

export function isAllowedStatusTransition(from: CastSessionStatus, to: CastSessionStatus): boolean {
  if (from === to) return true;
  if (from === 'expired' || from === 'disconnected') return false;
  if (to === 'expired' || to === 'disconnected' || to === 'error') return true;
  const allowed: Record<CastSessionStatus, CastSessionStatus[]> = {
    waiting: ['paired', 'playing', 'paused', 'buffering'],
    paired: ['buffering', 'playing', 'paused', 'ended', 'waiting'],
    buffering: ['playing', 'paused', 'ended', 'paired'],
    playing: ['paused', 'buffering', 'ended', 'paired'],
    paused: ['playing', 'buffering', 'ended', 'paired'],
    ended: ['buffering', 'playing', 'paused', 'paired'],
    error: ['waiting', 'paired', 'buffering', 'playing', 'paused'],
    disconnected: [],
    expired: [],
  };
  return allowed[from]?.includes(to) ?? false;
}

export function toPublicCastSession(
  record: CastSessionRecord,
  presence: { tvOnline: boolean; senderOnline: boolean },
  nowMs = Date.now()
): CastSessionPublic {
  return {
    id: record.id,
    tvDeviceId: record.tvDeviceId,
    tvDeviceName: record.tvDeviceName,
    senderDeviceId: record.senderDeviceId,
    senderDeviceName: record.senderDeviceName,
    senderDeviceType: record.senderDeviceType,
    status: record.status,
    currentMediaId: record.currentMediaId,
    currentEpisodeId: record.currentEpisodeId,
    playbackPosition: record.playbackPosition,
    duration: record.duration,
    isPlaying: record.isPlaying,
    volume: record.volume,
    isMuted: record.isMuted,
    subtitleLang: record.subtitleLang,
    audioTrackId: record.audioTrackId,
    fullscreenRequested: record.fullscreenRequested,
    media: record.media,
    createdAt: record.createdAt,
    expiresAt: record.expiresAt,
    pairingExpiresAt: record.pairingExpiresAt,
    lastHeartbeat: record.lastHeartbeat,
    lastError: record.lastError,
    isPaired: Boolean(record.senderDeviceId && record.senderTokenHash),
    tvOnline: presence.tvOnline,
    senderOnline: presence.senderOnline,
    serverTimeMs: nowMs,
  };
}
