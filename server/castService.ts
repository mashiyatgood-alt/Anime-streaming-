import crypto from 'node:crypto';
import type { Express, Request, Response } from 'express';
import { WebSocketServer, type WebSocket } from 'ws';
import {
  CAST_HEARTBEAT_STALE_MS,
  CAST_SESSION_IDLE_TTL_MS,
  buildPairDeepLinkUrl,
  checkPairRateLimit,
  clampPairingTtlMs,
  constantTimeEqual,
  generateNumericPairingCode,
  generateSessionToken,
  isAllowedStatusTransition,
  isPairingCodeExpired,
  isValidNumericPairingCode,
  normalizeNumericPairingCode,
  recordPairFailure,
  sanitizeDeviceName,
  sanitizeDeviceType,
  toPublicCastSession,
  validateCastCommand,
  validateMediaPayload,
  type CastCommandPayload,
  type CastDevice,
  type CastSessionPublic,
  type CastSessionRecord,
  type CastSessionStatus,
  type CastWsIncomingEvent,
  type CastWsOutgoingEvent,
  type PairRateLimitEntry,
} from '../src/utils/castProtocol.ts';

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

function extractBearerToken(req: Request): string {
  const header = req.headers.authorization || '';
  if (typeof header === 'string' && header.toLowerCase().startsWith('bearer ')) {
    return header.slice(7).trim();
  }
  const alt = req.headers['x-cast-token'];
  if (typeof alt === 'string') return alt.trim();
  return '';
}

function getClientIp(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0].trim();
  }
  return req.socket?.remoteAddress || 'unknown';
}

function getRequestOrigin(req: Request): string {
  const proto = String(req.headers['x-forwarded-proto'] || req.protocol || 'http').split(',')[0].trim();
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || 'localhost:3000').split(',')[0].trim();
  return `${proto}://${host}`;
}

interface CastSocketPeer {
  ws: WebSocket;
  role: 'tv' | 'sender';
  sessionId: string;
  deviceId: string;
  lastSeenMs: number;
}

export interface CastServiceHandle {
  getActiveSessionCount: () => number;
  handleUpgrade: (request: import('node:http').IncomingMessage, socket: import('node:stream').Duplex, head: Buffer) => boolean;
}

export function registerCastService(app: Express): CastServiceHandle {
  const sessions = new Map<string, CastSessionRecord>();
  const pairingIndex = new Map<string, string>(); // pairingCodeHash -> sessionId
  const devices = new Map<string, CastDevice>();
  const rateLimits = new Map<string, PairRateLimitEntry>();
  const peersBySession = new Map<string, Set<CastSocketPeer>>();
  const castWss = new WebSocketServer({ noServer: true });

  const getPresence = (sessionId: string) => {
    const peers = peersBySession.get(sessionId);
    let tvOnline = false;
    let senderOnline = false;
    if (peers) {
      for (const peer of peers) {
        if (peer.ws.readyState === 1) {
          if (peer.role === 'tv') tvOnline = true;
          if (peer.role === 'sender') senderOnline = true;
        }
      }
    }
    return { tvOnline, senderOnline };
  };

  const getPublic = (record: CastSessionRecord, nowMs = Date.now()): CastSessionPublic =>
    toPublicCastSession(record, getPresence(record.id), nowMs);

  const sendJson = (ws: WebSocket, event: CastWsOutgoingEvent) => {
    if (ws.readyState === 1) {
      try {
        ws.send(JSON.stringify(event));
      } catch {
        // Ignore send errors on closing socket
      }
    }
  };

  const broadcastToSession = (
    sessionId: string,
    event: CastWsOutgoingEvent,
    roleFilter?: 'tv' | 'sender' | 'all'
  ) => {
    const peers = peersBySession.get(sessionId);
    if (!peers) return;
    for (const peer of peers) {
      if (roleFilter && roleFilter !== 'all' && peer.role !== roleFilter) continue;
      sendJson(peer.ws, event);
    }
  };

  const allocateUniquePairingCode = (): { code: string; hash: string } => {
    for (let attempt = 0; attempt < 25; attempt += 1) {
      const code = generateNumericPairingCode(6);
      const hash = sha256Hex(code);
      if (!pairingIndex.has(hash)) {
        return { code, hash };
      }
    }
    const fallback = generateNumericPairingCode(6);
    return { code: fallback, hash: sha256Hex(fallback) };
  };

  const removePairingIndexFor = (record: CastSessionRecord) => {
    if (pairingIndex.get(record.pairingCodeHash) === record.id) {
      pairingIndex.delete(record.pairingCodeHash);
    }
  };

  const issueNewPairingCode = (record: CastSessionRecord, ttlMs?: number) => {
    removePairingIndexFor(record);
    const now = Date.now();
    const { code, hash } = allocateUniquePairingCode();
    const safeTtl = clampPairingTtlMs(ttlMs);
    record.pairingCodeHash = hash;
    record.pairingCodeConsumed = false;
    record.pairingExpiresAt = now + safeTtl;
    if (!record.senderDeviceId) {
      record.expiresAt = record.pairingExpiresAt + 60_000;
      record.status = 'waiting';
    }
    record.lastHeartbeat = now;
    pairingIndex.set(hash, record.id);
    return { code, pairingExpiresAt: record.pairingExpiresAt };
  };

  const resolveRole = (record: CastSessionRecord, token: string): 'tv' | 'sender' | null => {
    if (!token) return null;
    const tokenHash = sha256Hex(token);
    if (constantTimeEqual(tokenHash, record.sessionTokenHash)) return 'tv';
    if (record.senderTokenHash && constantTimeEqual(tokenHash, record.senderTokenHash)) return 'sender';
    return null;
  };

  const getAuthorizedSession = (
    sessionId: string | undefined,
    token: string
  ): { record: CastSessionRecord; role: 'tv' | 'sender' } | null => {
    if (!sessionId || !token) return null;
    const record = sessions.get(sessionId);
    if (!record) return null;
    const role = resolveRole(record, token);
    if (!role) return null;
    return { record, role };
  };

  const destroySession = (sessionId: string, reason = 'Session ended') => {
    const record = sessions.get(sessionId);
    if (!record) return;
    record.status = 'disconnected';
    removePairingIndexFor(record);
    broadcastToSession(sessionId, {
      type: 'device:disconnected',
      role: 'tv',
      reason,
    });
    const peers = peersBySession.get(sessionId);
    if (peers) {
      for (const peer of peers) {
        try {
          peer.ws.close();
        } catch {
          // ignore
        }
      }
      peersBySession.delete(sessionId);
    }
    sessions.delete(sessionId);
  };

  const applyCommand = (record: CastSessionRecord, cmd: CastCommandPayload, now = Date.now()) => {
    record.lastHeartbeat = now;
    record.expiresAt = now + CAST_SESSION_IDLE_TTL_MS;
    record.lastError = null;

    switch (cmd.type) {
      case 'load-media': {
        if (cmd.media) {
          record.media = cmd.media;
          record.currentMediaId = cmd.media.mediaId;
          record.currentEpisodeId =
            cmd.media.episodeId ||
            (cmd.media.episodeNumber ? `ep-${cmd.media.episodeNumber}` : cmd.media.chapterNumber ? `ch-${cmd.media.chapterNumber}` : null);
          record.playbackPosition = Math.max(0, cmd.media.position || 0);
          record.duration = Math.max(0, cmd.media.duration || 0);
          record.isPlaying = cmd.media.isPlaying !== false;
          if (cmd.media.subtitleLang !== undefined) {
            record.subtitleLang = cmd.media.subtitleLang;
          }
          if (cmd.media.audioTrackId !== undefined) {
            record.audioTrackId = cmd.media.audioTrackId;
          }
          record.status = record.isPlaying ? 'buffering' : 'paused';
        }
        break;
      }
      case 'play':
        record.isPlaying = true;
        if (isAllowedStatusTransition(record.status, 'playing')) {
          record.status = 'playing';
        }
        break;
      case 'pause':
        record.isPlaying = false;
        if (isAllowedStatusTransition(record.status, 'paused')) {
          record.status = 'paused';
        }
        break;
      case 'seek':
        if (typeof cmd.position === 'number' && Number.isFinite(cmd.position)) {
          record.playbackPosition = Math.max(0, cmd.position);
        }
        break;
      case 'volume':
        if (typeof cmd.volume === 'number' && Number.isFinite(cmd.volume)) {
          record.volume = Math.max(0, Math.min(1, cmd.volume));
          if (record.volume > 0 && record.isMuted) {
            record.isMuted = false;
          }
        }
        break;
      case 'mute':
        if (typeof cmd.muted === 'boolean') {
          record.isMuted = cmd.muted;
        }
        break;
      case 'subtitle':
        record.subtitleLang = cmd.subtitleLang ?? null;
        if (record.media) {
          record.media = { ...record.media, subtitleLang: record.subtitleLang };
        }
        break;
      case 'audio':
        record.audioTrackId = cmd.audioTrackId ?? null;
        if (record.media) {
          record.media = { ...record.media, audioTrackId: record.audioTrackId };
        }
        break;
      case 'fullscreen':
        record.fullscreenRequested = cmd.fullscreen !== false;
        break;
      case 'page':
        if (record.media && typeof cmd.pageNumber === 'number') {
          record.media = { ...record.media, pageNumber: Math.max(1, cmd.pageNumber) };
        }
        break;
      case 'next':
      case 'previous': {
        if (cmd.media) {
          record.media = cmd.media;
          record.currentMediaId = cmd.media.mediaId;
          record.currentEpisodeId =
            cmd.media.episodeId ||
            (cmd.media.episodeNumber ? `ep-${cmd.media.episodeNumber}` : null);
          record.playbackPosition = 0;
          record.isPlaying = true;
          record.status = 'buffering';
        } else if (record.media) {
          const delta = cmd.type === 'next' ? 1 : -1;
          const nextNum = cmd.episodeNumber ?? Math.max(1, (record.media.episodeNumber || 1) + delta);
          record.media = {
            ...record.media,
            episodeNumber: nextNum,
            position: 0,
          };
          record.currentEpisodeId = `ep-${nextNum}`;
          record.playbackPosition = 0;
          record.isPlaying = true;
        }
        break;
      }
      case 'disconnect':
        break;
    }
  };

  const performPairAttempt = (
    rawCode: string,
    rateLimitKey: string,
    meta: { deviceName?: unknown; deviceType?: unknown; userId?: unknown }
  ):
    | { ok: true; session: CastSessionPublic; senderToken: string; device: CastDevice }
    | { ok: false; status: number; error: string; code: string; retryAfterMs?: number } => {
    const now = Date.now();
    const limitState = checkPairRateLimit(rateLimits.get(rateLimitKey), now);
    if (!limitState.allowed) {
      return {
        ok: false,
        status: 429,
        error: 'Too many invalid pairing attempts. Please wait a moment and try again.',
        code: 'RATE_LIMITED',
        retryAfterMs: limitState.retryAfterMs,
      };
    }

    const code = normalizeNumericPairingCode(rawCode);
    if (!isValidNumericPairingCode(code)) {
      rateLimits.set(rateLimitKey, recordPairFailure(rateLimits.get(rateLimitKey), now));
      return {
        ok: false,
        status: 400,
        error: 'Enter a valid 6-digit numeric pairing code.',
        code: 'INVALID_FORMAT',
      };
    }

    const codeHash = sha256Hex(code);
    const sessionId = pairingIndex.get(codeHash);
    const record = sessionId ? sessions.get(sessionId) : undefined;

    if (!record || !constantTimeEqual(record.pairingCodeHash, codeHash)) {
      rateLimits.set(rateLimitKey, recordPairFailure(rateLimits.get(rateLimitKey), now));
      return {
        ok: false,
        status: 404,
        error: 'Pairing code not found. Check the code displayed on your TV.',
        code: 'CODE_NOT_FOUND',
      };
    }

    if (record.status === 'expired' || isPairingCodeExpired(record.pairingExpiresAt, now)) {
      record.status = 'expired';
      removePairingIndexFor(record);
      broadcastToSession(record.id, {
        type: 'session:expired',
        sessionId: record.id,
        reason: 'Pairing code expired. A new code is being generated.',
      }, 'tv');
      return {
        ok: false,
        status: 410,
        error: 'Pairing code has expired. Refresh the TV screen for a new code.',
        code: 'CODE_EXPIRED',
      };
    }

    if (record.pairingCodeConsumed || record.senderDeviceId) {
      return {
        ok: false,
        status: 409,
        error: 'This pairing code has already been used.',
        code: 'CODE_ALREADY_USED',
      };
    }

    // One-time code consumption & sender session token issuance
    rateLimits.delete(rateLimitKey);
    removePairingIndexFor(record);
    const senderToken = generateSessionToken(32);
    const senderDeviceId = `sender-${crypto.randomUUID()}`;
    const device: CastDevice = {
      id: senderDeviceId,
      userId: typeof meta.userId === 'string' ? meta.userId.slice(0, 128) : undefined,
      deviceName: sanitizeDeviceName(meta.deviceName, 'Mobile Remote'),
      deviceType: sanitizeDeviceType(meta.deviceType) === 'unknown' ? 'mobile' : sanitizeDeviceType(meta.deviceType),
      lastConnectedAt: now,
    };
    devices.set(device.id, device);

    record.pairingCodeConsumed = true;
    record.senderTokenHash = sha256Hex(senderToken);
    record.senderDeviceId = device.id;
    record.senderDeviceName = device.deviceName;
    record.senderDeviceType = device.deviceType;
    record.status = 'paired';
    record.lastHeartbeat = now;
    record.expiresAt = now + CAST_SESSION_IDLE_TTL_MS;

    const pub = getPublic(record, now);
    broadcastToSession(record.id, { type: 'pairing:success', session: pub, role: 'tv' }, 'tv');
    broadcastToSession(record.id, { type: 'device:connected', role: 'sender', device, session: pub }, 'tv');
    return { ok: true, session: pub, senderToken, device };
  };

  // Periodic cleanup & expiry sweeper (every 15 seconds)
  const sweeper = setInterval(() => {
    const now = Date.now();
    for (const [id, record] of sessions.entries()) {
      if (!record.senderDeviceId && isPairingCodeExpired(record.pairingExpiresAt, now)) {
        if (record.status !== 'expired') {
          record.status = 'expired';
          removePairingIndexFor(record);
          broadcastToSession(id, {
            type: 'session:expired',
            sessionId: id,
            reason: 'Pairing code expired',
          }, 'tv');
        }
        // Keep record briefly (60s) so TV can call /regenerate with its tvToken
        if (now > record.pairingExpiresAt + 60_000) {
          destroySession(id, 'Session expired');
        }
        continue;
      }

      if (now > record.expiresAt || (record.senderDeviceId && now - record.lastHeartbeat > CAST_SESSION_IDLE_TTL_MS)) {
        destroySession(id, 'Session timed out');
      }
    }

    // Prune stale rate-limit windows
    for (const [key, entry] of rateLimits.entries()) {
      if (now - entry.windowStartMs > 10 * 60 * 1000 && now > entry.lockedUntilMs) {
        rateLimits.delete(key);
      }
    }
  }, 15_000);
  if (typeof sweeper.unref === 'function') {
    sweeper.unref();
  }

  // ==================== REST ENDPOINTS ====================

  // 1. POST /api/cast/create — TV Receiver creates a new pairing session
  app.post('/api/cast/create', (req: Request, res: Response) => {
    const now = Date.now();
    const body = req.body || {};
    const sessionId = `cast-${crypto.randomUUID()}`;
    const tvToken = generateSessionToken(32);
    const tvDeviceId = `tv-${crypto.randomUUID()}`;
    const tvDeviceName = sanitizeDeviceName(body.deviceName, 'Soraka Smart TV');
    const ttlMs = clampPairingTtlMs(body.ttlMs);
    const { code, hash } = allocateUniquePairingCode();

    const tvDevice: CastDevice = {
      id: tvDeviceId,
      userId: typeof body.userId === 'string' ? body.userId.slice(0, 128) : undefined,
      deviceName: tvDeviceName,
      deviceType: 'tv',
      lastConnectedAt: now,
    };
    devices.set(tvDevice.id, tvDevice);

    const record: CastSessionRecord = {
      id: sessionId,
      sessionTokenHash: sha256Hex(tvToken),
      senderTokenHash: null,
      pairingCodeHash: hash,
      pairingCodeConsumed: false,
      tvDeviceId,
      tvDeviceName,
      senderDeviceId: null,
      senderDeviceName: null,
      senderDeviceType: null,
      status: 'waiting',
      currentMediaId: null,
      currentEpisodeId: null,
      playbackPosition: 0,
      duration: 0,
      isPlaying: false,
      volume: 1,
      isMuted: false,
      subtitleLang: null,
      audioTrackId: null,
      fullscreenRequested: false,
      media: null,
      createdAt: now,
      expiresAt: now + ttlMs + 60_000,
      pairingExpiresAt: now + ttlMs,
      lastHeartbeat: now,
      lastError: null,
    };

    sessions.set(sessionId, record);
    pairingIndex.set(hash, sessionId);

    const pairingUrl = buildPairDeepLinkUrl(getRequestOrigin(req), code);
    res.status(201).json({
      sessionId,
      tvToken,
      pairingCode: code,
      pairingExpiresAt: record.pairingExpiresAt,
      pairingUrl,
      ttlMs,
      session: getPublic(record, now),
    });
  });

  // 2. POST /api/cast/regenerate — Authenticated TV rotates expired/used pairing code
  app.post('/api/cast/regenerate', (req: Request, res: Response) => {
    const sessionId = String(req.body?.sessionId || req.query.sessionId || '');
    const token = extractBearerToken(req);
    const auth = getAuthorizedSession(sessionId, token);
    if (!auth || auth.role !== 'tv') {
      res.status(401).json({ error: 'Authorized TV token required' });
      return;
    }
    const { record } = auth;
    const ttlMs = clampPairingTtlMs(req.body?.ttlMs);
    const { code, pairingExpiresAt } = issueNewPairingCode(record, ttlMs);
    const pairingUrl = buildPairDeepLinkUrl(getRequestOrigin(req), code);
    const pub = getPublic(record);
    broadcastToSession(record.id, {
      type: 'session:regenerated',
      sessionId: record.id,
      pairingCode: code,
      pairingExpiresAt,
      session: pub,
    }, 'tv');
    res.json({
      sessionId: record.id,
      pairingCode: code,
      pairingExpiresAt,
      pairingUrl,
      session: pub,
    });
  });

  // 3. POST /api/cast/pair — Mobile/Web Sender pairs with a 6-digit code
  app.post('/api/cast/pair', (req: Request, res: Response) => {
    const body = req.body || {};
    const ip = getClientIp(req);
    const rawCode = String(body.pairingCode || body.code || '');
    const result = performPairAttempt(rawCode, `ip:${ip}`, {
      deviceName: body.deviceName,
      deviceType: body.deviceType,
      userId: body.userId,
    });

    if (!result.ok) {
      if (result.retryAfterMs) {
        res.setHeader('Retry-After', String(Math.ceil(result.retryAfterMs / 1000)));
      }
      res.status(result.status).json({
        error: result.error,
        code: result.code,
        retryAfterMs: result.retryAfterMs,
      });
      return;
    }

    res.json({
      sessionId: result.session.id,
      senderToken: result.senderToken,
      device: result.device,
      session: result.session,
    });
  });

  // 4. GET /api/cast/status — Authenticated connection status check
  app.get('/api/cast/status', (req: Request, res: Response) => {
    const sessionId = String(req.query.sessionId || '');
    const token = extractBearerToken(req);
    const auth = getAuthorizedSession(sessionId, token);
    if (!auth) {
      res.status(401).json({ error: 'Invalid or expired cast session token' });
      return;
    }
    const now = Date.now();
    const presence = getPresence(auth.record.id);
    const isStale = now - auth.record.lastHeartbeat > CAST_HEARTBEAT_STALE_MS;
    res.json({
      sessionId: auth.record.id,
      role: auth.role,
      status: auth.record.status,
      isPaired: Boolean(auth.record.senderDeviceId && auth.record.senderTokenHash),
      tvOnline: presence.tvOnline,
      senderOnline: presence.senderOnline,
      isStale,
      tvDeviceName: auth.record.tvDeviceName,
      senderDeviceName: auth.record.senderDeviceName,
      pairingExpiresAt: auth.record.pairingExpiresAt,
      lastHeartbeat: auth.record.lastHeartbeat,
      serverTimeMs: now,
    });
  });

  // 5. GET /api/cast/session — Full authorized session snapshot
  app.get('/api/cast/session', (req: Request, res: Response) => {
    const sessionId = String(req.query.sessionId || '');
    const token = extractBearerToken(req);
    const auth = getAuthorizedSession(sessionId, token);
    if (!auth) {
      res.status(401).json({ error: 'Invalid or expired cast session token' });
      return;
    }
    res.json({ role: auth.role, session: getPublic(auth.record) });
  });

  // 6. POST /api/cast/command — Validated playback control HTTP fallback & REST API
  app.post('/api/cast/command', (req: Request, res: Response) => {
    const sessionId = String(req.body?.sessionId || '');
    const token = extractBearerToken(req);
    const auth = getAuthorizedSession(sessionId, token);
    if (!auth) {
      res.status(401).json({ error: 'Invalid or expired cast session token' });
      return;
    }
    const rawCommand = req.body?.command || req.body;
    const validated = validateCastCommand(rawCommand);
    if (!validated.ok) {
      res.status(400).json({ error: validated.error });
      return;
    }

    const { record } = auth;
    if (record.status === 'expired' || record.status === 'disconnected') {
      res.status(410).json({ error: 'Cast session is no longer active' });
      return;
    }

    if (validated.command.type === 'disconnect') {
      if (auth.role === 'sender') {
        const oldName = record.senderDeviceName || 'Mobile Remote';
        record.senderTokenHash = null;
        record.senderDeviceId = null;
        record.senderDeviceName = null;
        record.senderDeviceType = null;
        const rotated = issueNewPairingCode(record);
        const pub = getPublic(record);
        broadcastToSession(record.id, {
          type: 'device:disconnected',
          role: 'sender',
          reason: `${oldName} disconnected`,
          session: pub,
        });
        broadcastToSession(record.id, {
          type: 'session:regenerated',
          sessionId: record.id,
          pairingCode: rotated.code,
          pairingExpiresAt: rotated.pairingExpiresAt,
          session: pub,
        }, 'tv');
        res.json({ ok: true, disconnected: true, session: pub });
        return;
      }
      destroySession(record.id, 'TV ended the cast session');
      res.json({ ok: true, disconnected: true });
      return;
    }

    const now = Date.now();
    applyCommand(record, validated.command, now);
    const pub = getPublic(record, now);
    broadcastToSession(record.id, {
      type: 'playback:update',
      command: validated.command.type,
      payload: validated.command as unknown as Record<string, unknown>,
      session: pub,
      issuedAtMs: now,
    });
    res.json({ ok: true, session: pub });
  });

  // 7. POST /api/cast/disconnect — Safe disconnect for sender or TV
  app.post('/api/cast/disconnect', (req: Request, res: Response) => {
    const sessionId = String(req.body?.sessionId || '');
    const token = extractBearerToken(req);
    const auth = getAuthorizedSession(sessionId, token);
    if (!auth) {
      res.status(401).json({ error: 'Invalid or expired cast session token' });
      return;
    }
    const { record, role } = auth;
    const endAll = Boolean(req.body?.endSession) || role === 'tv';

    if (endAll) {
      destroySession(record.id, role === 'tv' ? 'TV closed cast session' : 'Session ended by sender');
      res.json({ ok: true, ended: true });
      return;
    }

    const oldSenderName = record.senderDeviceName || 'Mobile Remote';
    record.senderTokenHash = null;
    record.senderDeviceId = null;
    record.senderDeviceName = null;
    record.senderDeviceType = null;
    record.lastHeartbeat = Date.now();

    const regenerate = req.body?.regenerate !== false;
    let newCode: string | undefined;
    let pairingExpiresAt: number | undefined;
    if (regenerate) {
      const next = issueNewPairingCode(record);
      newCode = next.code;
      pairingExpiresAt = next.pairingExpiresAt;
    } else {
      record.status = 'waiting';
    }

    const pub = getPublic(record);
    broadcastToSession(record.id, {
      type: 'device:disconnected',
      role: 'sender',
      reason: `${oldSenderName} disconnected`,
      session: pub,
    });
    if (newCode && pairingExpiresAt) {
      broadcastToSession(record.id, {
        type: 'session:regenerated',
        sessionId: record.id,
        pairingCode: newCode,
        pairingExpiresAt,
        session: pub,
      }, 'tv');
    }

    res.json({ ok: true, ended: false, session: pub });
  });

  // 8. POST /api/cast/heartbeat — Keep session alive & detect expiry
  app.post('/api/cast/heartbeat', (req: Request, res: Response) => {
    const sessionId = String(req.body?.sessionId || '');
    const token = extractBearerToken(req);
    const auth = getAuthorizedSession(sessionId, token);
    if (!auth) {
      res.status(401).json({ error: 'Invalid or expired cast session token' });
      return;
    }
    const now = Date.now();
    const { record } = auth;
    if (!record.senderDeviceId && isPairingCodeExpired(record.pairingExpiresAt, now)) {
      record.status = 'expired';
      removePairingIndexFor(record);
      res.status(410).json({ error: 'Pairing code expired', status: 'expired' });
      return;
    }
    record.lastHeartbeat = now;
    if (record.senderDeviceId) {
      record.expiresAt = now + CAST_SESSION_IDLE_TTL_MS;
    }
    res.json({ ok: true, status: record.status, serverTimeMs: now });
  });

  // ==================== REAL-TIME WEBSOCKET HUB (/ws/cast) ====================

  castWss.on('connection', (ws: WebSocket, req: import('node:http').IncomingMessage) => {
    let attachedPeer: CastSocketPeer | null = null;
    const ip = String(req.headers['x-forwarded-for'] || req.socket?.remoteAddress || 'unknown').split(',')[0].trim();

    const detachPeer = () => {
      if (!attachedPeer) return;
      const peers = peersBySession.get(attachedPeer.sessionId);
      if (peers) {
        peers.delete(attachedPeer);
        if (peers.size === 0) peersBySession.delete(attachedPeer.sessionId);
      }
      const record = sessions.get(attachedPeer.sessionId);
      if (record) {
        broadcastToSession(record.id, {
          type: 'device:disconnected',
          role: attachedPeer.role,
          reason: attachedPeer.role === 'tv' ? 'TV connection interrupted' : 'Remote connection interrupted',
          session: getPublic(record),
        }, attachedPeer.role === 'tv' ? 'sender' : 'tv');
      }
      attachedPeer = null;
    };

    const attachPeer = (sessionId: string, role: 'tv' | 'sender', deviceId: string) => {
      if (attachedPeer) detachPeer();
      const peer: CastSocketPeer = {
        ws,
        role,
        sessionId,
        deviceId,
        lastSeenMs: Date.now(),
      };
      let peers = peersBySession.get(sessionId);
      if (!peers) {
        peers = new Set();
        peersBySession.set(sessionId, peers);
      }
      peers.add(peer);
      attachedPeer = peer;
    };

    ws.on('message', (rawBuf) => {
      let msg: CastWsIncomingEvent;
      try {
        msg = JSON.parse(String(rawBuf)) as CastWsIncomingEvent;
      } catch {
        sendJson(ws, { type: 'session:error', error: 'Malformed JSON payload' });
        return;
      }
      if (!msg || typeof msg.type !== 'string') return;
      const now = Date.now();

      // --- TV Events ---
      if (msg.type === 'tv:register') {
        const auth = getAuthorizedSession(msg.sessionId, msg.token);
        if (!auth || auth.role !== 'tv') {
          sendJson(ws, { type: 'session:error', error: 'Unauthorized TV registration', code: 'UNAUTHORIZED' });
          ws.close();
          return;
        }
        const { record } = auth;
        if (msg.deviceName) {
          record.tvDeviceName = sanitizeDeviceName(msg.deviceName, record.tvDeviceName);
        }
        record.lastHeartbeat = now;
        attachPeer(record.id, 'tv', record.tvDeviceId);
        const pub = getPublic(record, now);
        sendJson(ws, { type: 'playback:state', session: pub });
        if (record.senderDeviceId) {
          broadcastToSession(record.id, { type: 'playback:state', session: pub }, 'sender');
        }
        return;
      }

      // --- Sender Pairing / Re-Auth Events ---
      if (msg.type === 'sender:pair') {
        const res = performPairAttempt(msg.pairingCode, `ws:${ip}`, {
          deviceName: msg.deviceName,
          deviceType: msg.deviceType,
          userId: msg.userId,
        });
        if (!res.ok) {
          sendJson(ws, {
            type: 'pairing:failed',
            error: res.error,
            code: res.code,
            retryAfterMs: res.retryAfterMs,
          });
          return;
        }
        attachPeer(res.session.id, 'sender', res.device.id);
        sendJson(ws, {
          type: 'pairing:success',
          session: res.session,
          senderToken: res.senderToken,
          role: 'sender',
        });
        return;
      }

      if (msg.type === 'sender:auth') {
        const auth = getAuthorizedSession(msg.sessionId, msg.token);
        if (!auth || auth.role !== 'sender') {
          sendJson(ws, { type: 'session:error', error: 'Unauthorized sender reconnect', code: 'UNAUTHORIZED' });
          return;
        }
        const { record } = auth;
        record.lastHeartbeat = now;
        attachPeer(record.id, 'sender', record.senderDeviceId || 'sender');
        const pub = getPublic(record, now);
        sendJson(ws, { type: 'playback:state', session: pub });
        broadcastToSession(record.id, { type: 'playback:state', session: pub }, 'tv');
        return;
      }

      // Require authenticated socket peer for all subsequent events
      if (!attachedPeer) {
        sendJson(ws, { type: 'session:error', error: 'Socket not authenticated', code: 'UNAUTHORIZED' });
        return;
      }
      const record = sessions.get(attachedPeer.sessionId);
      if (!record) {
        sendJson(ws, { type: 'session:expired', sessionId: attachedPeer.sessionId, reason: 'Session no longer exists' });
        detachPeer();
        return;
      }
      attachedPeer.lastSeenMs = now;
      record.lastHeartbeat = now;

      if (attachedPeer.role === 'tv') {
        if (msg.type === 'tv:heartbeat') {
          if (!record.senderDeviceId && isPairingCodeExpired(record.pairingExpiresAt, now)) {
            record.status = 'expired';
            removePairingIndexFor(record);
            sendJson(ws, { type: 'session:expired', sessionId: record.id, reason: 'Pairing code expired' });
          } else {
            sendJson(ws, { type: 'playback:state', session: getPublic(record, now) });
          }
          return;
        }

        if (msg.type === 'tv:ready') {
          sendJson(ws, { type: 'playback:state', session: getPublic(record, now) });
          return;
        }

        if (msg.type === 'tv:playback-state') {
          const nextStatus = msg.status as CastSessionStatus;
          if (isAllowedStatusTransition(record.status, nextStatus)) {
            record.status = nextStatus;
          }
          if (typeof msg.isPlaying === 'boolean') record.isPlaying = msg.isPlaying;
          if (typeof msg.position === 'number' && Number.isFinite(msg.position)) {
            record.playbackPosition = Math.max(0, msg.position);
          }
          if (typeof msg.duration === 'number' && Number.isFinite(msg.duration)) {
            record.duration = Math.max(0, msg.duration);
          }
          if (typeof msg.volume === 'number' && Number.isFinite(msg.volume)) {
            record.volume = Math.max(0, Math.min(1, msg.volume));
          }
          if (typeof msg.isMuted === 'boolean') record.isMuted = msg.isMuted;
          if (msg.subtitleLang !== undefined) record.subtitleLang = msg.subtitleLang;
          if (msg.audioTrackId !== undefined) record.audioTrackId = msg.audioTrackId;
          record.lastError = typeof msg.error === 'string' ? msg.error.slice(0, 200) : null;
          broadcastToSession(record.id, { type: 'playback:state', session: getPublic(record, now) }, 'sender');
          return;
        }

        if (msg.type === 'tv:playback-progress') {
          if (typeof msg.position === 'number' && Number.isFinite(msg.position)) {
            record.playbackPosition = Math.max(0, msg.position);
          }
          if (typeof msg.duration === 'number' && Number.isFinite(msg.duration)) {
            record.duration = Math.max(0, msg.duration);
          }
          if (typeof msg.isPlaying === 'boolean') {
            record.isPlaying = msg.isPlaying;
          }
          broadcastToSession(record.id, { type: 'playback:state', session: getPublic(record, now) }, 'sender');
          return;
        }
        return;
      }

      // Sender commands
      if (msg.type === 'sender:disconnect') {
        const oldName = record.senderDeviceName || 'Mobile Remote';
        record.senderTokenHash = null;
        record.senderDeviceId = null;
        record.senderDeviceName = null;
        record.senderDeviceType = null;
        const rotated = msg.regenerate !== false ? issueNewPairingCode(record) : null;
        if (!rotated) record.status = 'waiting';
        const pub = getPublic(record, now);
        broadcastToSession(record.id, {
          type: 'device:disconnected',
          role: 'sender',
          reason: `${oldName} disconnected`,
          session: pub,
        });
        if (rotated) {
          broadcastToSession(record.id, {
            type: 'session:regenerated',
            sessionId: record.id,
            pairingCode: rotated.code,
            pairingExpiresAt: rotated.pairingExpiresAt,
            session: pub,
          }, 'tv');
        }
        detachPeer();
        return;
      }

      const commandMap: Record<string, CastCommandPayload | null> = {
        'sender:play': { type: 'play' },
        'sender:pause': { type: 'pause' },
        'sender:seek': msg.type === 'sender:seek' ? { type: 'seek', position: msg.position } : null,
        'sender:volume': msg.type === 'sender:volume' ? { type: 'volume', volume: msg.volume } : null,
        'sender:mute': msg.type === 'sender:mute' ? { type: 'mute', muted: msg.muted } : null,
        'sender:subtitle': msg.type === 'sender:subtitle' ? { type: 'subtitle', subtitleLang: msg.subtitleLang } : null,
        'sender:audio': msg.type === 'sender:audio' ? { type: 'audio', audioTrackId: msg.audioTrackId } : null,
        'sender:fullscreen': msg.type === 'sender:fullscreen' ? { type: 'fullscreen', fullscreen: msg.fullscreen } : null,
        'sender:page': msg.type === 'sender:page' ? { type: 'page', pageNumber: msg.pageNumber } : null,
        'sender:next': msg.type === 'sender:next' ? { type: 'next', media: msg.media } : null,
        'sender:previous': msg.type === 'sender:previous' ? { type: 'previous', media: msg.media } : null,
        'sender:load-media': msg.type === 'sender:load-media' ? { type: 'load-media', media: msg.media } : null,
      };

      const candidate = commandMap[msg.type];
      if (!candidate) return;
      if (candidate.type === 'load-media' && candidate.media) {
        const mv = validateMediaPayload(candidate.media);
        if (!mv.ok) {
          sendJson(ws, { type: 'session:error', error: mv.error });
          return;
        }
        candidate.media = mv.media;
      }
      const validated = validateCastCommand(candidate);
      if (!validated.ok) {
        sendJson(ws, { type: 'session:error', error: validated.error });
        return;
      }

      applyCommand(record, validated.command, now);
      const pub = getPublic(record, now);
      broadcastToSession(record.id, {
        type: 'playback:update',
        command: validated.command.type,
        payload: validated.command as unknown as Record<string, unknown>,
        session: pub,
        issuedAtMs: now,
      });
    });

    ws.on('close', () => {
      detachPeer();
    });
    ws.on('error', () => {
      detachPeer();
    });
  });

  return {
    getActiveSessionCount: () => sessions.size,
    handleUpgrade: (request, socket, head) => {
      try {
        const reqUrl = new URL(request.url || '/', 'http://localhost');
        if (reqUrl.pathname === '/ws/cast') {
          castWss.handleUpgrade(request, socket, head, (ws) => {
            castWss.emit('connection', ws, request);
          });
          return true;
        }
      } catch {
        // Ignore malformed URL
      }
      return false;
    },
  };
}
