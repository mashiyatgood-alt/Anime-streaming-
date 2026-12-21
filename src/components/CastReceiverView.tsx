import { useCallback, useEffect, useRef, useState } from 'react';
import Hls from 'hls.js';
import {
  ArrowLeft,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Loader2,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  QrCode,
  RefreshCw,
  RotateCcw,
  RotateCw,
  Smartphone,
  Subtitles,
  Tv,
  Unplug,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
} from 'lucide-react';
import {
  buildPairDeepLinkUrl,
  computeRemainingSeconds,
  formatCountdownMmSs,
  formatNumericPairingCode,
  type CastSessionPublic,
  type CastSessionStatus,
  type CastWsOutgoingEvent,
} from '../utils/castProtocol';
import { formatCastCodeDisplay, type CastSessionState } from '../utils/castSession';
import { buildYoutubeEmbedUrl } from '../utils/episodeHelpers';
import sorakaBrandLogo from '../assets/soraka-brand-logo.png';
import { isReadableMediaType } from '../utils/progress';
import { MediaPoster } from './MediaPoster';
import { QrCodeSvg } from './QrCodeSvg';

interface CastReceiverViewProps {
  code?: string;
  tvDisplayMode?: boolean;
  onActivateCode?: (code: string) => void;
  onExit: () => void;
}

function getCastWsUrl(): string {
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${window.location.host}/ws/cast`;
}

export function CastReceiverView({
  code,
  tvDisplayMode = false,
  onExit,
}: CastReceiverViewProps) {
  // Legacy ?cast=CODE room viewer mode (backward-compatible)
  if (code) {
    return <LegacyCastRoomReceiver code={code} onExit={onExit} />;
  }
  return <SmartTvCastReceiver tvDisplayMode={tvDisplayMode} onExit={onExit} />;
}

/* =========================================================================
 * Modern 10-Foot Smart TV Receiver (/cast & ?tv=1) — 6-digit PIN + WS Hub
 * ========================================================================= */
function SmartTvCastReceiver({ onExit }: { tvDisplayMode: boolean; onExit: () => void }) {
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [tvToken, setTvToken] = useState<string | null>(null);
  const [pairingCode, setPairingCode] = useState<string>('');
  const [pairingExpiresAt, setPairingExpiresAt] = useState<number>(0);
  const [pairingUrl, setPairingUrl] = useState<string>('');
  const [session, setSession] = useState<CastSessionPublic | null>(null);
  const [wsState, setWsState] = useState<'connecting' | 'connected' | 'reconnecting' | 'error'>('connecting');
  const [remainingSecs, setRemainingSecs] = useState<number>(180);
  const [regenerating, setRegenerating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  // Playback states
  const [isBuffering, setIsBuffering] = useState(false);
  const [playbackError, setPlaybackError] = useState<string | null>(null);
  const [localTime, setLocalTime] = useState(0);
  const [localDuration, setLocalDuration] = useState(0);
  const [localPlaying, setLocalPlaying] = useState(false);
  const [localVolume, setLocalVolume] = useState(1);
  const [localMuted, setLocalMuted] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showHud, setShowHud] = useState(true);
  const [retrySeed, setRetrySeed] = useState(0);
  const [dashNotice, setDashNotice] = useState<string | null>(null);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const hlsRef = useRef<Hls | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const sessionIdRef = useRef<string | null>(null);
  const tvTokenRef = useRef<string | null>(null);
  const hudTimerRef = useRef<number | null>(null);
  const lastProgressSentRef = useRef<number>(0);
  const reconnectAttemptRef = useRef<number>(0);
  const unmountedRef = useRef<boolean>(false);

  sessionIdRef.current = sessionId;
  tvTokenRef.current = tvToken;

  const sendWs = useCallback((payload: Record<string, unknown>) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      try {
        ws.send(JSON.stringify(payload));
      } catch {
        // ignore transient close
      }
    }
  }, []);

  const reportPlaybackState = useCallback(
    (status: CastSessionStatus, extra?: Record<string, unknown>) => {
      if (!sessionIdRef.current) return;
      sendWs({
        type: 'tv:playback-state',
        sessionId: sessionIdRef.current,
        status,
        ...extra,
      });
    },
    [sendWs]
  );

  // Create initial TV pairing session on mount
  const createTvSession = useCallback(async () => {
    setCreateError(null);
    setWsState('connecting');
    try {
      const res = await fetch('/api/cast/create', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          deviceName: 'Soraka Smart TV',
          ttlMs: 3 * 60 * 1000,
        }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || 'Could not start TV receiver session.');
      }
      const data = await res.json();
      if (unmountedRef.current) return;
      setSessionId(data.sessionId);
      setTvToken(data.tvToken);
      setPairingCode(data.pairingCode);
      setPairingExpiresAt(data.pairingExpiresAt);
      setPairingUrl(data.pairingUrl || buildPairDeepLinkUrl(window.location.origin, data.pairingCode));
      setSession(data.session);
      setRemainingSecs(computeRemainingSeconds(data.pairingExpiresAt));
    } catch (err) {
      if (!unmountedRef.current) {
        setCreateError(err instanceof Error ? err.message : 'Unable to reach cast server.');
        setWsState('error');
      }
    }
  }, []);

  useEffect(() => {
    unmountedRef.current = false;
    void createTvSession();
    return () => {
      unmountedRef.current = true;
    };
  }, [createTvSession]);

  // Regenerate expired pairing code using authenticated tvToken
  const handleRegenerateCode = useCallback(async () => {
    if (!sessionIdRef.current || !tvTokenRef.current || regenerating) return;
    setRegenerating(true);
    try {
      const res = await fetch('/api/cast/regenerate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${tvTokenRef.current}`,
        },
        body: JSON.stringify({
          sessionId: sessionIdRef.current,
          ttlMs: 3 * 60 * 1000,
        }),
      });
      if (res.status === 401 || res.status === 404 || res.status === 410) {
        // Session expired and swept — cleanly create a new one
        await createTvSession();
        return;
      }
      if (!res.ok) return;
      const data = await res.json();
      if (unmountedRef.current) return;
      setPairingCode(data.pairingCode);
      setPairingExpiresAt(data.pairingExpiresAt);
      setPairingUrl(data.pairingUrl || buildPairDeepLinkUrl(window.location.origin, data.pairingCode));
      setRemainingSecs(computeRemainingSeconds(data.pairingExpiresAt));
      if (data.session) setSession(data.session);
    } finally {
      if (!unmountedRef.current) setRegenerating(false);
    }
  }, [createTvSession, regenerating]);

  // Handle incoming server playback commands on the TV video element
  const applyRemoteCommand = useCallback(
    (command: string, payload: Record<string, unknown> | undefined, nextSession: CastSessionPublic) => {
      const video = videoRef.current;
      switch (command) {
        case 'play':
          setLocalPlaying(true);
          if (video) {
            video.play().catch(() => {
              // Autoplay policies may require muted fallback on some TVs
            });
          }
          break;
        case 'pause':
          setLocalPlaying(false);
          if (video) video.pause();
          break;
        case 'seek': {
          const pos = typeof payload?.position === 'number' ? payload.position : nextSession.playbackPosition;
          if (video && Number.isFinite(pos)) {
            video.currentTime = Math.max(0, pos);
            setLocalTime(video.currentTime);
          }
          break;
        }
        case 'volume': {
          const vol = typeof payload?.volume === 'number' ? payload.volume : nextSession.volume;
          const clamped = Math.max(0, Math.min(1, vol));
          setLocalVolume(clamped);
          if (video) {
            video.volume = clamped;
            if (clamped > 0) {
              video.muted = false;
              setLocalMuted(false);
            }
          }
          break;
        }
        case 'mute': {
          const muted = Boolean(payload?.muted ?? nextSession.isMuted);
          setLocalMuted(muted);
          if (video) video.muted = muted;
          break;
        }
        case 'audio': {
          const targetId = nextSession.audioTrackId;
          const hls = hlsRef.current;
          if (hls && Array.isArray(hls.audioTracks) && hls.audioTracks.length > 0 && targetId) {
            const foundIdx = hls.audioTracks.findIndex(
              (t, idx) => String(idx) === targetId || `hls-${idx}` === targetId || t.lang === targetId
            );
            if (foundIdx >= 0) {
              hls.audioTrack = foundIdx;
            }
          }
          break;
        }
        case 'fullscreen': {
          const wantFull = payload?.fullscreen !== false;
          if (wantFull && stageRef.current && !document.fullscreenElement) {
            stageRef.current.requestFullscreen?.().catch(() => {});
          } else if (!wantFull && document.fullscreenElement) {
            document.exitFullscreen?.().catch(() => {});
          }
          break;
        }
        case 'load-media':
        case 'next':
        case 'previous':
          setPlaybackError(null);
          setDashNotice(null);
          setShowHud(true);
          break;
      }
    },
    []
  );

  // Real-time WebSocket connection (/ws/cast) with auto-reconnect & heartbeat
  useEffect(() => {
    if (!sessionId || !tvToken) return;
    let disposed = false;
    let reconnectTimer: number | null = null;
    let heartbeatTimer: number | null = null;

    const connect = () => {
      if (disposed) return;
      setWsState(reconnectAttemptRef.current === 0 ? 'connecting' : 'reconnecting');
      const ws = new WebSocket(getCastWsUrl());
      wsRef.current = ws;

      ws.onopen = () => {
        if (disposed) {
          ws.close();
          return;
        }
        reconnectAttemptRef.current = 0;
        setWsState('connected');
        ws.send(
          JSON.stringify({
            type: 'tv:register',
            sessionId,
            token: tvToken,
            deviceName: 'Soraka Smart TV',
          })
        );
        ws.send(
          JSON.stringify({
            type: 'tv:ready',
            sessionId,
            capabilities: ['hls', 'mp4', 'webvtt', 'remote-control', 'manga'],
          })
        );
        if (heartbeatTimer) window.clearInterval(heartbeatTimer);
        heartbeatTimer = window.setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: 'tv:heartbeat', sessionId }));
          }
        }, 20_000);
      };

      ws.onmessage = (event) => {
        let msg: CastWsOutgoingEvent;
        try {
          msg = JSON.parse(String(event.data)) as CastWsOutgoingEvent;
        } catch {
          return;
        }
        if (msg.type === 'pairing:success' || msg.type === 'device:connected' || msg.type === 'playback:state') {
          setSession(msg.session);
          if (msg.session.isPaired) {
            setShowHud(true);
          }
        } else if (msg.type === 'playback:update') {
          setSession(msg.session);
          applyRemoteCommand(msg.command, msg.payload, msg.session);
        } else if (msg.type === 'session:regenerated') {
          setPairingCode(msg.pairingCode);
          setPairingExpiresAt(msg.pairingExpiresAt);
          setPairingUrl(buildPairDeepLinkUrl(window.location.origin, msg.pairingCode));
          setRemainingSecs(computeRemainingSeconds(msg.pairingExpiresAt));
          setSession(msg.session);
        } else if (msg.type === 'device:disconnected') {
          if (msg.session) setSession(msg.session);
        } else if (msg.type === 'session:expired') {
          void handleRegenerateCode();
        } else if (msg.type === 'session:error' && msg.code === 'UNAUTHORIZED') {
          setWsState('error');
          void createTvSession();
        }
      };

      ws.onclose = () => {
        if (heartbeatTimer) {
          window.clearInterval(heartbeatTimer);
          heartbeatTimer = null;
        }
        if (disposed) return;
        reconnectAttemptRef.current += 1;
        const delay = Math.min(10_000, 1000 * Math.pow(1.6, Math.min(reconnectAttemptRef.current, 5)));
        setWsState('reconnecting');
        reconnectTimer = window.setTimeout(connect, delay);
      };

      ws.onerror = () => {
        // onclose handles retry
      };
    };

    connect();

    return () => {
      disposed = true;
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      if (heartbeatTimer) window.clearInterval(heartbeatTimer);
      if (wsRef.current) {
        try {
          wsRef.current.close();
        } catch {
          // ignore
        }
        wsRef.current = null;
      }
    };
  }, [applyRemoteCommand, createTvSession, handleRegenerateCode, sessionId, tvToken]);

  // Countdown timer for pairing code & auto-regeneration on expiry
  useEffect(() => {
    if (!pairingExpiresAt || session?.isPaired) return;
    const tick = () => {
      const rem = computeRemainingSeconds(pairingExpiresAt);
      setRemainingSecs(rem);
      if (rem <= 0 && !regenerating) {
        void handleRegenerateCode();
      }
    };
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [handleRegenerateCode, pairingExpiresAt, regenerating, session?.isPaired]);

  // Attach HLS / direct HTML5 video stream whenever active media changes
  const activeMedia = session?.media || null;
  const activeStreamUrl = activeMedia?.streamUrl || '';
  const isManga = activeMedia ? isReadableMediaType(activeMedia.mediaType) : false;

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !activeStreamUrl || isManga) return;

    setPlaybackError(null);
    setDashNotice(null);
    setIsBuffering(true);

    if (hlsRef.current) {
      hlsRef.current.destroy();
      hlsRef.current = null;
    }

    const lower = activeStreamUrl.toLowerCase();
    const isHls = lower.includes('.m3u8') || activeMedia?.streamKind === 'hls';
    const isDash = lower.includes('.mpd') || activeMedia?.streamKind === 'dash';

    if (isDash) {
      setDashNotice('MPEG-DASH stream detected. Using native browser playback where supported.');
      video.src = activeStreamUrl;
    } else if (isHls && Hls.isSupported()) {
      const hls = new Hls({
        enableWorker: true,
        lowLatencyMode: false,
        maxBufferLength: 35,
        maxMaxBufferLength: 90,
        backBufferLength: 30,
      });
      hlsRef.current = hls;
      hls.loadSource(activeStreamUrl);
      hls.attachMedia(video);

      hls.on(Hls.Events.MANIFEST_PARSED, () => {
        setIsBuffering(false);
        if (activeMedia?.position && activeMedia.position > 1) {
          video.currentTime = activeMedia.position;
        }
        if (activeMedia?.isPlaying !== false) {
          video.play().catch(() => {});
        }
      });

      hls.on(Hls.Events.ERROR, (_evt, data) => {
        if (!data.fatal) return;
        if (data.type === Hls.ErrorTypes.NETWORK_ERROR) {
          hls.startLoad();
        } else if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
          hls.recoverMediaError();
        } else {
          setPlaybackError('Stream playback encountered an error. Tap Retry to reload.');
          setIsBuffering(false);
          reportPlaybackState('error', { error: 'HLS fatal playback error' });
        }
      });
    } else {
      video.src = activeStreamUrl;
    }

    if (session?.volume !== undefined) video.volume = Math.max(0, Math.min(1, session.volume));
    if (session?.isMuted !== undefined) video.muted = session.isMuted;

    return () => {
      if (hlsRef.current) {
        hlsRef.current.destroy();
        hlsRef.current = null;
      }
    };
  }, [activeStreamUrl, isManga, retrySeed, activeMedia?.streamKind, reportPlaybackState]);

  // Keep subtitle <track> selection synchronized with remote commands
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !video.textTracks) return;
    const wanted = session?.subtitleLang || null;
    for (let i = 0; i < video.textTracks.length; i += 1) {
      const track = video.textTracks[i];
      if (!wanted) {
        track.mode = 'disabled';
      } else {
        track.mode = track.language === wanted ? 'showing' : 'disabled';
      }
    }
  }, [session?.subtitleLang, activeMedia?.availableSubtitles]);

  // Track fullscreen changes
  useEffect(() => {
    const onFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  // Auto-hide HUD while playing
  const bumpHud = useCallback(() => {
    setShowHud(true);
    if (hudTimerRef.current) window.clearTimeout(hudTimerRef.current);
    hudTimerRef.current = window.setTimeout(() => {
      if (videoRef.current && !videoRef.current.paused) {
        setShowHud(false);
      }
    }, 4500);
  }, []);

  // Keyboard & TV Remote navigation
  useEffect(() => {
    if (!session?.isPaired || !activeMedia || isManga) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const video = videoRef.current;
      bumpHud();
      if (e.key === ' ' || e.key === 'Enter') {
        const tag = (e.target as HTMLElement)?.tagName;
        if (tag === 'BUTTON' || tag === 'A') return;
        e.preventDefault();
        if (!video) return;
        if (video.paused) video.play().catch(() => {});
        else video.pause();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        if (video) video.currentTime = Math.min(video.duration || Infinity, video.currentTime + 10);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        if (video) video.currentTime = Math.max(0, video.currentTime - 10);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        if (video) {
          const nextVol = Math.min(1, video.volume + 0.1);
          video.volume = nextVol;
          setLocalVolume(nextVol);
          reportPlaybackState(video.paused ? 'paused' : 'playing', { volume: nextVol, isMuted: false });
        }
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        if (video) {
          const nextVol = Math.max(0, video.volume - 0.1);
          video.volume = nextVol;
          setLocalVolume(nextVol);
          reportPlaybackState(video.paused ? 'paused' : 'playing', { volume: nextVol });
        }
      } else if (e.key.toLowerCase() === 'm') {
        if (video) {
          video.muted = !video.muted;
          setLocalMuted(video.muted);
          reportPlaybackState(video.paused ? 'paused' : 'playing', { isMuted: video.muted });
        }
      } else if (e.key.toLowerCase() === 'f') {
        if (document.fullscreenElement) {
          document.exitFullscreen?.().catch(() => {});
        } else {
          stageRef.current?.requestFullscreen?.().catch(() => {});
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeMedia, bumpHud, isManga, reportPlaybackState, session?.isPaired]);

  const handleDisconnectPairedDevice = async () => {
    if (!sessionId || !tvToken) return;
    try {
      await fetch('/api/cast/disconnect', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${tvToken}`,
        },
        body: JSON.stringify({ sessionId, endSession: true }),
      });
    } catch {
      // ignore
    }
    setSession(null);
    await createTvSession();
  };

  const handleExit = async () => {
    if (sessionId && tvToken) {
      fetch('/api/cast/disconnect', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${tvToken}`,
        },
        body: JSON.stringify({ sessionId, endSession: true }),
      }).catch(() => {});
    }
    onExit();
  };

  // ==================== SCREEN 1: 10-FOOT PAIRING SCREEN ====================
  if (!session?.isPaired) {
    return (
      <div className="min-h-screen bg-[#050508] text-white flex flex-col justify-between p-6 sm:p-10 lg:p-14 relative overflow-hidden">
        <div aria-hidden="true" className="fixed inset-0 pointer-events-none">
          <div className="absolute top-1/4 left-1/2 -translate-x-1/2 w-[820px] h-[620px] rounded-full bg-gradient-to-tr from-[#7c3aed]/20 via-[#a855f7]/15 to-[#d946ef]/12 blur-[150px]" />
        </div>

        <header className="relative z-10 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <img
              src={sorakaBrandLogo}
              alt="soraka.tv"
              loading="eager"
              onError={(e) => {
                const img = e.currentTarget;
                if (!img.dataset.fallbackTried) {
                  img.dataset.fallbackTried = '1';
                  img.src = '/pwa-192x192.png';
                }
              }}
              className="h-10 sm:h-12 w-auto object-contain"
            />
            <span
              data-testid="tv-ws-status"
              className={`px-3 py-1 rounded-lg border text-xs font-bold flex items-center gap-1.5 ${
                wsState === 'connected'
                  ? 'bg-emerald-500/10 border-emerald-400/35 text-emerald-300'
                  : wsState === 'error'
                    ? 'bg-rose-500/10 border-rose-400/35 text-rose-300'
                    : 'bg-[#19112b] border-[#a855f7]/40 text-[#e9d5ff]'
              }`}
            >
              {wsState === 'connected' ? (
                <Wifi className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
              ) : (
                <WifiOff className="w-3.5 h-3.5 text-amber-300" aria-hidden="true" />
              )}
              <span>
                {wsState === 'connected'
                  ? 'Live Receiver Ready'
                  : wsState === 'reconnecting'
                    ? 'Reconnecting…'
                    : wsState === 'error'
                      ? 'Connection Error'
                      : 'Connecting…'}
              </span>
            </span>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => void handleRegenerateCode()}
              disabled={regenerating || !sessionId}
              className="px-4 py-2.5 rounded-xl bg-white/5 hover:bg-white/15 focus-visible:outline-2 focus-visible:outline-[#d946ef] focus-visible:outline-offset-2 border border-white/10 text-xs sm:text-sm font-semibold flex items-center gap-2 min-h-[44px] disabled:opacity-50"
            >
              <RefreshCw className={`w-4 h-4 text-[#c084fc] ${regenerating ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">New Code</span>
            </button>
            <button
              type="button"
              onClick={() => void handleExit()}
              className="px-4 py-2.5 rounded-xl bg-white/5 hover:bg-white/15 focus-visible:outline-2 focus-visible:outline-[#d946ef] focus-visible:outline-offset-2 border border-white/10 text-xs sm:text-sm font-semibold flex items-center gap-2 min-h-[44px]"
            >
              <ArrowLeft className="w-4 h-4 text-[#c084fc]" />
              <span>Exit TV</span>
            </button>
          </div>
        </header>

        <main className="relative z-10 max-w-5xl w-full mx-auto my-auto py-8">
          {createError ? (
            <div className="max-w-lg mx-auto rounded-3xl bg-[#0e0b16] border border-rose-500/40 p-8 text-center space-y-4">
              <WifiOff className="w-10 h-10 text-rose-400 mx-auto" />
              <h1 className="font-display text-2xl font-black">Unable to Start TV Receiver</h1>
              <p className="text-sm text-[#CBD0DA]">{createError}</p>
              <button
                type="button"
                onClick={() => void createTvSession()}
                className="soraka-btn-primary px-6 py-3 rounded-xl text-sm font-bold inline-flex items-center gap-2"
              >
                <RefreshCw className="w-4 h-4" />
                <span>Retry Connection</span>
              </button>
            </div>
          ) : (
            <div className="rounded-3xl bg-[#0e0b16]/95 border border-[#a855f7]/40 p-7 sm:p-11 lg:p-12 shadow-[0_30px_90px_rgba(0,0,0,0.88)] grid grid-cols-1 md:grid-cols-[1.2fr_auto] gap-10 items-center">
              <div className="space-y-5 text-center md:text-left">
                <div className="inline-flex items-center gap-2 text-xs font-extrabold uppercase tracking-[0.18em] text-[#d946ef]">
                  <Tv className="w-4 h-4" aria-hidden="true" />
                  <span>Smart TV Receiver · /cast</span>
                </div>

                <h1 className="font-display text-3xl sm:text-4xl lg:text-5xl font-black text-white tracking-tight leading-tight">
                  Connect Your Phone
                </h1>

                <p className="text-sm sm:text-base text-[#CBD0DA] leading-relaxed max-w-xl mx-auto md:mx-0">
                  Open <span className="text-white font-semibold">soraka.tv</span> on your phone or tablet, tap the{' '}
                  <span className="text-[#f0abfc] font-semibold">Cast</span> button, and enter the 6-digit code below — or scan the QR code to pair instantly.
                </p>

                <div className="flex flex-col sm:flex-row items-center gap-4 pt-1 justify-center md:justify-start">
                  <div className="px-7 py-5 rounded-2xl bg-[#050508] border border-[#a855f7]/55 shadow-[0_0_32px_rgba(168,85,247,0.22)]">
                    <span className="block text-[10px] uppercase tracking-[0.2em] text-[#9BA1AE] font-bold mb-1.5">
                      6-Digit Pairing Code
                    </span>
                    <span
                      data-testid="tv-pairing-code"
                      className="text-4xl sm:text-5xl lg:text-6xl font-mono-nums font-black tracking-[0.18em] text-white select-all"
                    >
                      {pairingCode ? formatNumericPairingCode(pairingCode) : '••• •••'}
                    </span>
                  </div>

                  <div className="flex flex-col items-center sm:items-start gap-1 text-xs">
                    <span className="text-[#9BA1AE] uppercase tracking-wider font-bold text-[10px]">
                      Expires In
                    </span>
                    <span
                      data-testid="tv-code-timer"
                      className={`text-2xl font-mono-nums font-extrabold ${
                        remainingSecs <= 20 ? 'text-amber-300' : 'text-[#e9d5ff]'
                      }`}
                    >
                      {formatCountdownMmSs(remainingSecs)}
                    </span>
                    <span className="text-[11px] text-[#9BA1AE]">Auto-refreshes</span>
                  </div>
                </div>

                <ol className="text-xs sm:text-sm text-[#9BA1AE] space-y-1.5 pt-2 max-w-md mx-auto md:mx-0 text-left list-decimal list-inside">
                  <li>Tap <span className="text-white font-semibold">Cast</span> on any anime or header bar</li>
                  <li>Choose <span className="text-white font-semibold">Pair with TV Code</span> or scan QR</li>
                  <li>Control playback, subtitles &amp; episodes live</li>
                </ol>
              </div>

              <div className="flex flex-col items-center gap-3.5">
                {pairingUrl ? (
                  <QrCodeSvg
                    value={pairingUrl}
                    size={196}
                    label={`QR code to pair with TV code ${pairingCode}`}
                  />
                ) : (
                  <div className="w-[216px] h-[216px] rounded-2xl bg-[#161224] flex items-center justify-center border border-white/10">
                    <Loader2 className="w-8 h-8 animate-spin text-[#d946ef]" />
                  </div>
                )}
                <span className="text-xs text-[#c084fc] font-semibold flex items-center gap-1.5">
                  <QrCode className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Scan with Phone Camera</span>
                </span>
              </div>
            </div>
          )}
        </main>

        <footer className="relative z-10 flex flex-wrap items-center justify-between gap-2 text-xs text-[#9BA1AE] border-t border-white/[0.06] pt-4">
          <span>soraka.tv Smart TV Receiver · Encrypted Session Pairing</span>
          <span>Use Arrow keys &amp; Enter for TV remote navigation</span>
        </footer>
      </div>
    );
  }

  // ==================== SCREEN 2: PAIRED — WAITING FOR MEDIA ====================
  if (!activeMedia) {
    return (
      <div className="min-h-screen bg-[#050508] text-white flex flex-col justify-between p-6 sm:p-10">
        <header className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <img src={sorakaBrandLogo} alt="soraka.tv" className="h-9 w-auto object-contain" />
            <span className="px-3 py-1 rounded-lg bg-emerald-500/15 border border-emerald-400/40 text-xs font-bold text-emerald-300 flex items-center gap-1.5">
              <Smartphone className="w-3.5 h-3.5" />
              <span>Paired: {session.senderDeviceName || 'Mobile Remote'}</span>
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void handleDisconnectPairedDevice()}
              className="px-4 py-2.5 rounded-xl bg-white/5 hover:bg-white/15 border border-white/10 text-xs font-semibold flex items-center gap-2 min-h-[42px]"
            >
              <Unplug className="w-4 h-4 text-rose-400" />
              <span>Disconnect</span>
            </button>
            <button
              type="button"
              onClick={() => void handleExit()}
              className="px-4 py-2.5 rounded-xl bg-white/5 hover:bg-white/15 border border-white/10 text-xs font-semibold flex items-center gap-2 min-h-[42px]"
            >
              <ArrowLeft className="w-4 h-4 text-[#c084fc]" />
              <span>Exit TV</span>
            </button>
          </div>
        </header>

        <main className="max-w-xl mx-auto text-center space-y-5 my-auto">
          <div className="w-20 h-20 mx-auto rounded-3xl bg-[#161124] border border-[#a855f7]/45 flex items-center justify-center shadow-[0_0_40px_rgba(168,85,247,0.3)]">
            <Tv className="w-10 h-10 text-[#d946ef]" />
          </div>
          <h1 className="font-display text-3xl sm:text-4xl font-black text-white">
            Connected &amp; Ready
          </h1>
          <p className="text-sm sm:text-base text-[#CBD0DA] leading-relaxed">
            <span className="text-white font-semibold">{session.senderDeviceName || 'Your phone'}</span> is connected to this TV. Select any anime episode or manga chapter and tap{' '}
            <span className="text-[#f0abfc] font-semibold">Cast to TV</span> to start playing here.
          </p>
        </main>

        <footer className="text-center text-xs text-[#9BA1AE]">
          Real-time WebSocket link: {wsState === 'connected' ? 'Active' : 'Reconnecting…'}
        </footer>
      </div>
    );
  }

  // ==================== SCREEN 3: FULL-SCREEN TV PLAYBACK ====================
  const currentPage = activeMedia.pageNumber || 1;
  const pageUrls = activeMedia.pageUrls || [];
  const activePageUrl = pageUrls[currentPage - 1] || pageUrls[0] || '';
  const progressPct = localDuration > 0 ? Math.min(100, (localTime / localDuration) * 100) : 0;

  return (
    <div
      ref={stageRef}
      onMouseMove={bumpHud}
      onClick={bumpHud}
      className="min-h-screen w-full bg-black text-white relative overflow-hidden flex flex-col"
    >
      {/* Top Floating HUD */}
      <header
        className={`absolute top-0 inset-x-0 z-30 px-5 sm:px-8 py-4 bg-gradient-to-b from-black/90 via-black/60 to-transparent flex flex-wrap items-center justify-between gap-3 transition-opacity duration-300 ${
          showHud || !localPlaying ? 'opacity-100' : 'opacity-0 pointer-events-none'
        }`}
      >
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => void handleExit()}
            aria-label="Exit TV playback"
            className="px-3.5 py-2 rounded-xl bg-black/60 hover:bg-white/15 border border-white/15 text-xs font-semibold flex items-center gap-1.5 min-h-[42px] focus-visible:outline-2 focus-visible:outline-[#d946ef]"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Exit</span>
          </button>
          <div className="min-w-0">
            <h1 className="font-display text-base sm:text-xl font-black text-white truncate">
              {activeMedia.title}
            </h1>
            <p className="text-xs text-[#e9d5ff] truncate">
              {isManga
                ? `Chapter ${activeMedia.chapterNumber || 1} · Page ${currentPage}`
                : `Episode ${activeMedia.episodeNumber || 1}${activeMedia.episodeTitle ? ` — ${activeMedia.episodeTitle}` : ''}`}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span className="px-3 py-1.5 rounded-xl bg-black/60 border border-emerald-400/35 text-xs font-semibold text-emerald-300 flex items-center gap-1.5">
            {wsState === 'connected' ? (
              <Wifi className="w-3.5 h-3.5 text-emerald-400" />
            ) : (
              <WifiOff className="w-3.5 h-3.5 text-amber-300" />
            )}
            <span className="hidden sm:inline">{session.senderDeviceName || 'Remote Connected'}</span>
          </span>
          <button
            type="button"
            onClick={() => void handleDisconnectPairedDevice()}
            aria-label="Disconnect remote device"
            className="px-3 py-2 rounded-xl bg-black/60 hover:bg-rose-500/20 border border-white/15 text-xs font-semibold text-rose-200 flex items-center gap-1.5 min-h-[42px]"
          >
            <Unplug className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Disconnect</span>
          </button>
        </div>
      </header>

      {/* Main Viewport */}
      {isManga ? (
        <main className="flex-1 flex flex-col items-center justify-center p-4 pt-20 pb-24 bg-[#050508]">
          {activePageUrl ? (
            <MediaPoster
              src={activePageUrl}
              alt={`${activeMedia.title} Page ${currentPage}`}
              title={`${activeMedia.title} · Page ${currentPage}`}
              mediaType={activeMedia.mediaType}
              className="max-h-[82vh] w-auto object-contain rounded-xl shadow-2xl"
            />
          ) : (
            <MediaPoster
              src={activeMedia.coverUrl}
              alt={activeMedia.title}
              title={activeMedia.title}
              mediaType={activeMedia.mediaType}
              className="max-h-[70vh] w-auto object-contain rounded-xl"
            />
          )}
        </main>
      ) : activeStreamUrl ? (
        <main className="flex-1 relative bg-black flex items-center justify-center">
          <video
            ref={videoRef}
            playsInline
            autoPlay={activeMedia.isPlaying !== false}
            crossOrigin="anonymous"
            className="w-full h-screen object-contain bg-black"
            onPlay={() => {
              setLocalPlaying(true);
              setIsBuffering(false);
              reportPlaybackState('playing', {
                isPlaying: true,
                position: videoRef.current?.currentTime || 0,
                duration: videoRef.current?.duration || 0,
              });
            }}
            onPause={() => {
              setLocalPlaying(false);
              setShowHud(true);
              reportPlaybackState('paused', {
                isPlaying: false,
                position: videoRef.current?.currentTime || 0,
                duration: videoRef.current?.duration || 0,
              });
            }}
            onWaiting={() => {
              setIsBuffering(true);
              reportPlaybackState('buffering', { isPlaying: false });
            }}
            onPlaying={() => {
              setIsBuffering(false);
              setPlaybackError(null);
            }}
            onLoadedMetadata={(e) => {
              const v = e.currentTarget;
              setLocalDuration(Number.isFinite(v.duration) ? v.duration : 0);
              if (activeMedia.position && activeMedia.position > 1 && v.currentTime < 1) {
                v.currentTime = activeMedia.position;
              }
            }}
            onTimeUpdate={(e) => {
              const v = e.currentTarget;
              setLocalTime(v.currentTime);
              if (Number.isFinite(v.duration)) setLocalDuration(v.duration);
              const now = Date.now();
              if (now - lastProgressSentRef.current >= 1500) {
                lastProgressSentRef.current = now;
                sendWs({
                  type: 'tv:playback-progress',
                  sessionId: session.id,
                  position: v.currentTime,
                  duration: Number.isFinite(v.duration) ? v.duration : 0,
                  isPlaying: !v.paused,
                });
              }
            }}
            onEnded={() => {
              setLocalPlaying(false);
              setShowHud(true);
              reportPlaybackState('ended', { isPlaying: false });
            }}
            onError={() => {
              setIsBuffering(false);
              setPlaybackError('This stream could not be decoded on this TV browser.');
              reportPlaybackState('error', { error: 'Video element error' });
            }}
          >
            {(activeMedia.availableSubtitles || []).map((sub) =>
              sub.url ? (
                <track
                  key={sub.id}
                  kind="subtitles"
                  src={sub.url}
                  srcLang={sub.lang}
                  label={sub.label}
                  default={session.subtitleLang === sub.lang}
                />
              ) : null
            )}
          </video>

          {isBuffering && !playbackError && (
            <div className="absolute inset-0 flex items-center justify-center bg-black/40 pointer-events-none">
              <div className="flex items-center gap-3 px-5 py-3 rounded-2xl bg-black/80 border border-white/10">
                <Loader2 className="w-6 h-6 animate-spin text-[#d946ef]" />
                <span className="text-sm font-semibold">Buffering stream…</span>
              </div>
            </div>
          )}

          {dashNotice && !playbackError && (
            <div className="absolute top-20 left-1/2 -translate-x-1/2 z-20 px-4 py-2 rounded-xl bg-black/80 border border-amber-400/35 text-xs text-amber-200">
              {dashNotice}
            </div>
          )}

          {playbackError && (
            <div className="absolute inset-0 z-20 flex items-center justify-center bg-black/85 p-6">
              <div className="max-w-md rounded-3xl bg-[#0e0b16] border border-[#a855f7]/40 p-7 text-center space-y-4">
                <Tv className="w-10 h-10 text-[#d946ef] mx-auto" />
                <h2 className="font-display text-xl font-black">Stream Interrupted</h2>
                <p className="text-sm text-[#CBD0DA]">{playbackError}</p>
                <button
                  type="button"
                  onClick={() => setRetrySeed((s) => s + 1)}
                  className="soraka-btn-primary px-6 py-3 rounded-xl text-sm font-bold inline-flex items-center gap-2"
                >
                  <RefreshCw className="w-4 h-4" />
                  <span>Retry Stream</span>
                </button>
              </div>
            </div>
          )}
        </main>
      ) : activeMedia.youtubeVideoId ? (
        <main className="flex-1 bg-black">
          <iframe
            key={activeMedia.youtubeVideoId}
            src={buildYoutubeEmbedUrl(activeMedia.youtubeVideoId)}
            title={activeMedia.title}
            allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
            referrerPolicy="strict-origin-when-cross-origin"
            className="w-full h-screen border-0"
          />
        </main>
      ) : (
        <main className="flex-1 relative flex items-center justify-center bg-[#050508] min-h-screen overflow-hidden">
          {(activeMedia.bannerUrl || activeMedia.coverUrl) && (
            <img
              src={activeMedia.bannerUrl || activeMedia.coverUrl}
              alt=""
              aria-hidden="true"
              className="absolute inset-0 w-full h-full object-cover opacity-35 blur-sm scale-105"
            />
          )}
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-t from-[#050508] via-[#050508]/65 to-[#050508]/80"
          />
          <div className="relative z-10 text-center space-y-3 p-8 rounded-3xl bg-[#0e0b16]/90 border border-[#a855f7]/40 max-w-md shadow-[0_25px_70px_rgba(0,0,0,0.85)]">
            <Tv className="w-12 h-12 text-[#d946ef] mx-auto" />
            <p className="font-display text-2xl font-black text-white">{activeMedia.title}</p>
            <p className="text-sm text-[#CBD0DA]">
              Episode {activeMedia.episodeNumber || 1} ready — waiting for playable stream URL from your remote.
            </p>
          </div>
        </main>
      )}

      {/* Reconnection Banner */}
      {wsState === 'reconnecting' && (
        <div className="fixed top-20 right-6 z-40 px-4 py-2 rounded-xl bg-amber-500/20 border border-amber-400/40 text-xs font-bold text-amber-200 flex items-center gap-2">
          <Loader2 className="w-3.5 h-3.5 animate-spin" />
          <span>Reconnecting to Cast Hub…</span>
        </div>
      )}

      {/* Bottom TV Controls HUD */}
      {activeStreamUrl && !isManga && (
        <footer
          className={`absolute bottom-0 inset-x-0 z-30 px-5 sm:px-8 pb-6 pt-12 bg-gradient-to-t from-black/95 via-black/70 to-transparent transition-opacity duration-300 ${
            showHud || !localPlaying ? 'opacity-100' : 'opacity-0 pointer-events-none'
          }`}
        >
          <div className="max-w-6xl mx-auto space-y-3">
            {/* Progress bar */}
            <div className="flex items-center gap-3 text-xs font-mono-nums text-[#e9d5ff]">
              <span>{formatCountdownMmSs(localTime)}</span>
              <input
                type="range"
                min={0}
                max={Math.max(1, localDuration)}
                step={1}
                value={Math.min(localTime, Math.max(1, localDuration))}
                aria-label="Playback progress"
                onChange={(e) => {
                  const next = Number(e.target.value);
                  if (videoRef.current) videoRef.current.currentTime = next;
                  setLocalTime(next);
                  reportPlaybackState(localPlaying ? 'playing' : 'paused', { position: next });
                }}
                className="flex-1 accent-[#d946ef] h-1.5 cursor-pointer"
              />
              <span>{formatCountdownMmSs(localDuration)}</span>
            </div>

            {/* Action buttons */}
            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  aria-label="Seek back 10 seconds"
                  onClick={() => {
                    if (videoRef.current) {
                      videoRef.current.currentTime = Math.max(0, videoRef.current.currentTime - 10);
                    }
                  }}
                  className="p-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white focus-visible:outline-2 focus-visible:outline-[#d946ef]"
                >
                  <RotateCcw className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  aria-label={localPlaying ? 'Pause' : 'Play'}
                  onClick={() => {
                    if (!videoRef.current) return;
                    if (videoRef.current.paused) videoRef.current.play().catch(() => {});
                    else videoRef.current.pause();
                  }}
                  className="p-3 rounded-xl bg-[#a855f7] hover:bg-[#c084fc] text-white focus-visible:outline-2 focus-visible:outline-white"
                >
                  {localPlaying ? <Pause className="w-5 h-5" /> : <Play className="w-5 h-5" />}
                </button>
                <button
                  type="button"
                  aria-label="Seek forward 10 seconds"
                  onClick={() => {
                    if (videoRef.current) {
                      videoRef.current.currentTime = Math.min(
                        videoRef.current.duration || Infinity,
                        videoRef.current.currentTime + 10
                      );
                    }
                  }}
                  className="p-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white focus-visible:outline-2 focus-visible:outline-[#d946ef]"
                >
                  <RotateCw className="w-4 h-4" />
                </button>
                <div className="flex items-center gap-2 ml-2">
                  <button
                    type="button"
                    aria-label={localMuted ? 'Unmute' : 'Mute'}
                    onClick={() => {
                      if (!videoRef.current) return;
                      videoRef.current.muted = !videoRef.current.muted;
                      setLocalMuted(videoRef.current.muted);
                    }}
                    className="p-2 rounded-xl bg-white/10 hover:bg-white/20"
                  >
                    {localMuted || localVolume === 0 ? (
                      <VolumeX className="w-4 h-4" />
                    ) : (
                      <Volume2 className="w-4 h-4" />
                    )}
                  </button>
                  <div className="hidden sm:block w-24 h-1.5 rounded-full bg-white/20 overflow-hidden">
                    <div
                      className="h-full bg-[#d946ef]"
                      style={{ width: `${localMuted ? 0 : Math.round(localVolume * 100)}%` }}
                    />
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2.5">
                {session.subtitleLang && (
                  <span className="px-2.5 py-1 rounded-lg bg-white/10 text-xs font-bold uppercase flex items-center gap-1">
                    <Subtitles className="w-3.5 h-3.5 text-[#d946ef]" />
                    <span>{session.subtitleLang}</span>
                  </span>
                )}
                <button
                  type="button"
                  aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
                  onClick={() => {
                    if (document.fullscreenElement) {
                      document.exitFullscreen?.().catch(() => {});
                    } else {
                      stageRef.current?.requestFullscreen?.().catch(() => {});
                    }
                  }}
                  className="p-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white"
                >
                  {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
                </button>
              </div>
            </div>
            {/* Progress percentage accessibility marker */}
            <span className="sr-only">{Math.round(progressPct)}% watched</span>
          </div>
        </footer>
      )}
    </div>
  );
}

/* =========================================================================
 * Legacy ?cast=CODE Shareable Room Receiver (100% preserved)
 * ========================================================================= */
function LegacyCastRoomReceiver({ code, onExit }: { code: string; onExit: () => void }) {
  const [session, setSession] = useState<CastSessionState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [localPageOffset, setLocalPageOffset] = useState<number | null>(null);

  useEffect(() => {
    let active = true;
    const poll = async () => {
      try {
        const res = await fetch(`/api/cast/session/${encodeURIComponent(code)}`);
        if (!res.ok) {
          if (active) {
            setError('Cast session expired or not found.');
            setLoading(false);
          }
          return;
        }
        const data = await res.json();
        if (active && data?.session) {
          setSession((prev) => {
            if (prev && prev.pageNumber !== data.session.pageNumber) {
              setLocalPageOffset(null);
            }
            return data.session;
          });
          setError(null);
          setLoading(false);
        }
      } catch {
        if (active) setLoading(false);
      }
    };
    void poll();
    const timer = window.setInterval(() => void poll(), 2000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [code]);

  if (loading) {
    return (
      <div className="min-h-screen bg-[#050508] text-white flex flex-col items-center justify-center gap-3 p-6">
        <Loader2 className="w-8 h-8 animate-spin text-[#d946ef]" />
        <p className="text-sm font-semibold">
          Connecting Cast Room ({formatCastCodeDisplay(code)})...
        </p>
      </div>
    );
  }

  if (error || !session) {
    return (
      <div className="min-h-screen bg-[#050508] text-white flex flex-col items-center justify-center gap-4 p-6 text-center">
        <Tv className="w-10 h-10 text-[#a855f7]" />
        <h1 className="text-xl font-display font-bold">TV Cast Session Ended</h1>
        <p className="text-sm text-[#9BA1AE] max-w-md">
          {error || 'Start a new cast from your phone or desktop on soraka.tv.'}
        </p>
        <button
          type="button"
          onClick={onExit}
          className="soraka-btn-primary px-6 py-3 rounded-xl text-sm font-bold flex items-center gap-2"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Return to soraka.tv</span>
        </button>
      </div>
    );
  }

  const isManga = isReadableMediaType(session.mediaType);
  const currentPage = localPageOffset ?? session.pageNumber ?? 1;
  const pageUrls = session.pageUrls || [];
  const activePageUrl = pageUrls[currentPage - 1] || pageUrls[0] || '';

  return (
    <div className="min-h-screen bg-[#050508] text-white flex flex-col">
      <header className="px-4 sm:px-8 py-3 bg-[#0e0b16] border-b border-[#a855f7]/30 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onExit}
            className="px-3 py-2 rounded-xl bg-white/5 hover:bg-white/15 border border-white/10 text-xs font-semibold flex items-center gap-1.5 min-h-[40px]"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Exit TV</span>
          </button>
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs text-emerald-400 font-bold">
              <Wifi className="w-3.5 h-3.5 animate-pulse" />
              <span>LIVE CAST · {formatCastCodeDisplay(session.code)}</span>
              <span className="text-[#9BA1AE] font-normal truncate">
                from {session.controllerName}
              </span>
            </div>
            <h1 className="text-sm sm:text-base font-bold truncate text-white">
              {session.title}{' '}
              {isManga
                ? `— Chapter ${session.chapterNumber || 1} (Page ${currentPage})`
                : `— Episode ${session.episodeNumber || 1}`}
            </h1>
          </div>
        </div>

        {!isManga && session.youtubeVideoId && (
          <a
            href={`https://www.youtube.com/watch?v=${encodeURIComponent(session.youtubeVideoId)}`}
            target="_blank"
            rel="noopener noreferrer"
            className="px-3 py-2 rounded-xl bg-[#161224] hover:bg-[#231b38] border border-[#a855f7]/30 text-xs font-semibold text-[#e9d5ff] flex items-center gap-1.5"
          >
            <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Open on YouTube</span>
          </a>
        )}
      </header>

      <main className="flex-1 flex flex-col items-center justify-center p-3 sm:p-6">
        {isManga ? (
          <div className="w-full max-w-3xl space-y-4">
            {activePageUrl ? (
              <div className="rounded-2xl overflow-hidden bg-[#0e0b16] border border-[#a855f7]/30 shadow-2xl">
                <MediaPoster
                  src={activePageUrl}
                  alt={`${session.title} Page ${currentPage}`}
                  title={`${session.title} · Ch ${session.chapterNumber || 1} · Page ${currentPage}`}
                  mediaType={session.mediaType}
                  className="w-full h-auto max-h-[78vh] object-contain mx-auto"
                />
              </div>
            ) : (
              <div className="aspect-[3/4] max-w-sm mx-auto rounded-2xl overflow-hidden border border-[#a855f7]/30">
                <MediaPoster
                  src={session.coverUrl}
                  alt={session.title}
                  title={session.title}
                  mediaType={session.mediaType}
                  className="w-full h-full object-cover"
                />
              </div>
            )}

            <div className="flex items-center justify-between gap-4 px-4 py-3 rounded-2xl bg-[#0e0b16] border border-[#a855f7]/25">
              <button
                type="button"
                disabled={currentPage <= 1}
                onClick={() => setLocalPageOffset(Math.max(1, currentPage - 1))}
                className="px-4 py-2 rounded-xl bg-[#161224] text-white text-xs font-semibold disabled:opacity-40 flex items-center gap-1.5 min-h-[42px]"
              >
                <ChevronLeft className="w-4 h-4" />
                <span>Prev Page</span>
              </button>
              <span className="text-xs font-mono-nums text-[#e9d5ff] flex items-center gap-1.5">
                <BookOpen className="w-4 h-4 text-[#d946ef]" />
                <span>
                  Page {currentPage} {pageUrls.length > 0 ? `/ ${pageUrls.length}` : ''}
                </span>
              </span>
              <button
                type="button"
                disabled={pageUrls.length > 0 && currentPage >= pageUrls.length}
                onClick={() => setLocalPageOffset(currentPage + 1)}
                className="soraka-btn-primary px-4 py-2 rounded-xl text-xs font-bold disabled:opacity-40 flex items-center gap-1.5 min-h-[42px]"
              >
                <span>Next Page</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        ) : (
          <div className="w-full max-w-6xl aspect-video rounded-2xl overflow-hidden bg-black border border-[#a855f7]/35 shadow-[0_20px_80px_rgba(0,0,0,0.9)] relative">
            {session.streamKind === 'video' && session.streamUrl ? (
              <video
                key={session.streamUrl}
                src={session.streamUrl}
                controls
                autoPlay={session.isPlaying}
                playsInline
                className="w-full h-full bg-black"
              />
            ) : session.youtubeVideoId ? (
              <iframe
                key={session.youtubeVideoId}
                src={buildYoutubeEmbedUrl(session.youtubeVideoId)}
                title={session.title}
                allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
                referrerPolicy="strict-origin-when-cross-origin"
                className="w-full h-full border-0"
              />
            ) : session.streamUrl ? (
              <iframe
                key={session.streamUrl}
                src={session.streamUrl}
                title={session.title}
                allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
                className="w-full h-full border-0"
              />
            ) : (
              <div className="relative w-full h-full flex items-center justify-center">
                <MediaPoster
                  src={session.bannerUrl || session.coverUrl}
                  alt={session.title}
                  title={session.title}
                  mediaType={session.mediaType}
                  className="absolute inset-0 w-full h-full object-cover opacity-40"
                />
                <div className="relative z-10 text-center space-y-2 px-6 py-5 rounded-2xl bg-black/80 border border-[#a855f7]/35">
                  <Tv className="w-10 h-10 text-[#d946ef] mx-auto" />
                  <p className="text-base font-bold text-white">{session.title}</p>
                  <p className="text-xs text-[#c084fc]">
                    Episode {session.episodeNumber || 1} — Ready on soraka.tv Cast
                  </p>
                </div>
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
