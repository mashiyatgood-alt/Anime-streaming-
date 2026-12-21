import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Airplay,
  BookOpen,
  Camera,
  Cast,
  Check,
  Copy,
  Loader2,
  Maximize2,
  MonitorSmartphone,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  Share2,
  SkipBack,
  SkipForward,
  Smartphone,
  Subtitles,
  Tv,
  Unplug,
  Volume2,
  VolumeX,
  Wifi,
  X,
} from 'lucide-react';
import { useI18n } from '../context/I18nContext';
import { usePlatform } from '../context/PlatformContext';
import {
  formatCountdownMmSs,
  isValidNumericPairingCode,
  normalizeNumericPairingCode,
  type CastMediaPayload,
  type CastSessionPublic,
  type CastWsOutgoingEvent,
} from '../utils/castProtocol';
import {
  buildCastShareUrl,
  formatCastCodeDisplay,
  type CastSessionState,
} from '../utils/castSession';
import {
  disconnectGoogleCast,
  getGoogleCastSnapshot,
  initializeGoogleCast,
  loadMediaOnGoogleCast,
  requestGoogleCastSession,
  subscribeGoogleCast,
  type GoogleCastSnapshot,
} from '../utils/googleCast';
import { isReadableMediaType } from '../utils/progress';
import { MediaPoster } from './MediaPoster';
import { QrCodeSvg } from './QrCodeSvg';

function getCastWsUrl(): string {
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${window.location.host}/ws/cast`;
}

function detectSenderDeviceType(): 'mobile' | 'tablet' | 'desktop' {
  if (typeof navigator === 'undefined') return 'desktop';
  const ua = navigator.userAgent.toLowerCase();
  if (/ipad|tablet/.test(ua)) return 'tablet';
  if (/mobi|android|iphone/.test(ua)) return 'mobile';
  return 'desktop';
}

export function CastModal() {
  const { locale } = useI18n();
  const isBn = locale === 'bn';
  const {
    user,
    castModalState,
    closeCastModal,
    activeCastCode,
    setActiveCastCode,
    activePairedCast,
    setActivePairedCast,
    enterCastReceiver,
    enterTvWaitMode,
  } = usePlatform();

  const target = castModalState.target;
  const initialPairCode = castModalState.initialPairCode || '';

  const [tab, setTab] = useState<'pair' | 'remote' | 'share'>('pair');
  const [pairCodeInput, setPairCodeInput] = useState('');
  const [deviceNameInput, setDeviceNameInput] = useState('');
  const [pairing, setPairing] = useState(false);
  const [pairError, setPairError] = useState<string | null>(null);
  const [wsConnected, setWsConnected] = useState(false);

  // Camera QR Scanner state
  const [scannerOpen, setScannerOpen] = useState(false);
  const [scannerError, setScannerError] = useState<string | null>(null);
  const scannerVideoRef = useRef<HTMLVideoElement | null>(null);
  const scannerStreamRef = useRef<MediaStream | null>(null);
  const scannerLoopRef = useRef<number | null>(null);

  // Google Cast SDK state
  const [gCast, setGCast] = useState<GoogleCastSnapshot>(() => getGoogleCastSnapshot());
  const [gCastNotice, setGCastNotice] = useState<string | null>(null);

  // Legacy shareable room state (preserved for ?cast=CODE links)
  const [legacySession, setLegacySession] = useState<CastSessionState | null>(null);
  const [creatingLegacy, setCreatingLegacy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [nativeCastStatus, setNativeCastStatus] = useState<string | null>(null);

  // Remote control live WebSocket
  const wsRef = useRef<WebSocket | null>(null);
  const activePairedRef = useRef(activePairedCast);
  activePairedRef.current = activePairedCast;

  useEffect(() => {
    setDeviceNameInput((prev) => prev || (user?.displayName ? `${user.displayName}'s Phone` : 'Soraka Mobile Remote'));
  }, [user?.displayName]);

  const wasOpenRef = useRef(false);
  useEffect(() => {
    const opening = castModalState.isOpen && !wasOpenRef.current;
    wasOpenRef.current = castModalState.isOpen;
    if (!opening) return;
    setPairError(null);
    setGCastNotice(null);
    setNativeCastStatus(null);
    if (activePairedCast) {
      setTab('remote');
    } else if (initialPairCode) {
      setPairCodeInput(initialPairCode);
      setTab('pair');
    } else {
      setTab('pair');
    }
  }, [castModalState.isOpen, initialPairCode, activePairedCast]);

  // Subscribe to real Google Cast SDK status
  useEffect(() => {
    const unsub = subscribeGoogleCast(setGCast);
    if (castModalState.isOpen) {
      void initializeGoogleCast();
    }
    return unsub;
  }, [castModalState.isOpen]);

  // Keep activePairedCast state synced without re-triggering open-time resets
  useEffect(() => {
    const conn = activePairedCast;
    if (!conn) {
      setWsConnected(false);
      return;
    }
    let disposed = false;
    let reconnectTimer: number | null = null;

    const connect = () => {
      if (disposed) return;
      const ws = new WebSocket(getCastWsUrl());
      wsRef.current = ws;

      ws.onopen = () => {
        if (disposed) {
          ws.close();
          return;
        }
        setWsConnected(true);
        ws.send(
          JSON.stringify({
            type: 'sender:auth',
            sessionId: conn.sessionId,
            token: conn.senderToken,
          })
        );
      };

      ws.onmessage = (event) => {
        let msg: CastWsOutgoingEvent;
        try {
          msg = JSON.parse(String(event.data)) as CastWsOutgoingEvent;
        } catch {
          return;
        }
        if (msg.type === 'playback:state' || msg.type === 'playback:update' || msg.type === 'pairing:success') {
          setActivePairedCast({
            sessionId: conn.sessionId,
            senderToken: conn.senderToken,
            session: msg.session,
          });
        } else if (msg.type === 'device:disconnected' && msg.role === 'tv') {
          setActivePairedCast(null);
          setTab('pair');
          setPairError(msg.reason || 'TV disconnected.');
        } else if (msg.type === 'session:expired') {
          setActivePairedCast(null);
          setTab('pair');
          setPairError('TV session expired. Enter the new 6-digit code shown on TV.');
        }
      };

      ws.onclose = () => {
        setWsConnected(false);
        if (!disposed) {
          reconnectTimer = window.setTimeout(connect, 2500);
        }
      };
    };

    connect();

    return () => {
      disposed = true;
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      if (wsRef.current) {
        try {
          wsRef.current.close();
        } catch {
          // ignore
        }
        wsRef.current = null;
      }
    };
  }, [activePairedCast?.sessionId, activePairedCast?.senderToken, setActivePairedCast]);

  // Create/sync legacy shareable room only when Share tab is active with a target
  useEffect(() => {
    if (!castModalState.isOpen || tab !== 'share' || !target) return;
    let active = true;
    setCreatingLegacy(true);
    fetch('/api/cast/session', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        code: activeCastCode || undefined,
        mediaId: target.mediaId,
        title: target.title,
        mediaType: target.mediaType,
        coverUrl: target.coverUrl,
        bannerUrl: target.bannerUrl,
        episodeNumber: target.episodeNumber,
        episodeTitle: target.episodeTitle,
        chapterNumber: target.chapterNumber,
        chapterTitle: target.chapterTitle,
        pageNumber: target.pageNumber,
        pageUrls: target.pageUrls,
        streamUrl: target.streamUrl,
        streamKind: target.streamKind,
        youtubeVideoId: target.youtubeVideoId,
        isPlaying: target.isPlaying ?? true,
        controllerName: user?.displayName || 'Soraka Viewer',
      }),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!active || !data?.session) return;
        setLegacySession(data.session);
        setActiveCastCode(data.session.code);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setCreatingLegacy(false);
      });
    return () => {
      active = false;
    };
  }, [castModalState.isOpen, tab, target, activeCastCode, setActiveCastCode, user?.displayName]);

  // Clean up QR scanner camera on close/unmount
  const stopScanner = useCallback(() => {
    if (scannerLoopRef.current) {
      window.clearInterval(scannerLoopRef.current);
      scannerLoopRef.current = null;
    }
    if (scannerStreamRef.current) {
      for (const track of scannerStreamRef.current.getTracks()) {
        track.stop();
      }
      scannerStreamRef.current = null;
    }
    setScannerOpen(false);
  }, []);

  useEffect(() => {
    if (!castModalState.isOpen) stopScanner();
    return () => stopScanner();
  }, [castModalState.isOpen, stopScanner]);

  const sendCommand = useCallback(
    async (wsMsg: Record<string, unknown>, restCommand: Record<string, unknown>) => {
      const conn = activePairedRef.current;
      if (!conn) return;
      const ws = wsRef.current;
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ ...wsMsg, sessionId: conn.sessionId }));
        return;
      }
      // Reliable HTTP fallback when WS is reconnecting
      try {
        const res = await fetch('/api/cast/command', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${conn.senderToken}`,
          },
          body: JSON.stringify({
            sessionId: conn.sessionId,
            command: restCommand,
          }),
        });
        if (res.ok) {
          const data = await res.json();
          if (data?.session) {
            setActivePairedCast({
              sessionId: conn.sessionId,
              senderToken: conn.senderToken,
              session: data.session as CastSessionPublic,
            });
          }
        }
      } catch {
        // Ignore transient network errors
      }
    },
    [setActivePairedCast]
  );

  const buildTargetMediaPayload = useCallback((): CastMediaPayload | null => {
    if (!target) return null;
    return {
      mediaId: target.mediaId,
      title: target.title,
      mediaType: target.mediaType,
      coverUrl: target.coverUrl,
      bannerUrl: target.bannerUrl,
      episodeId: target.episodeId,
      episodeNumber: target.episodeNumber,
      episodeTitle: target.episodeTitle,
      totalEpisodes: target.totalEpisodes,
      chapterNumber: target.chapterNumber,
      chapterTitle: target.chapterTitle,
      pageNumber: target.pageNumber,
      pageUrls: target.pageUrls,
      streamUrl: target.streamUrl,
      streamKind: target.streamKind,
      youtubeVideoId: target.youtubeVideoId,
      position: target.position || 0,
      duration: target.duration || 0,
      isPlaying: target.isPlaying ?? true,
      subtitleLang: target.subtitleLang ?? null,
      audioTrackId: target.audioTrackId ?? null,
      availableSubtitles: target.availableSubtitles,
      availableAudioTracks: target.availableAudioTracks,
    };
  }, [target]);

  const handlePairSubmit = async (e?: React.FormEvent, explicitCode?: string) => {
    if (e) e.preventDefault();
    const clean = normalizeNumericPairingCode(explicitCode ?? pairCodeInput);
    if (!isValidNumericPairingCode(clean)) {
      setPairError(
        isBn
          ? 'টিভিতে দেখানো সঠিক ৬-ডিজিটের কোড লিখুন।'
          : 'Enter the exact 6-digit numeric code displayed on your TV.'
      );
      return;
    }

    setPairing(true);
    setPairError(null);
    try {
      const res = await fetch('/api/cast/pair', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          pairingCode: clean,
          deviceName: deviceNameInput.trim() || 'Soraka Mobile Remote',
          deviceType: detectSenderDeviceType(),
          userId: user?.email || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setPairError(data.error || 'Could not pair with that TV code.');
        return;
      }

      const nextConn = {
        sessionId: data.sessionId as string,
        senderToken: data.senderToken as string,
        session: data.session as CastSessionPublic,
      };
      activePairedRef.current = nextConn;
      setActivePairedCast(nextConn);
      setPairCodeInput('');
      setTab('remote');

      // Remove ?pair= from URL cleanly once paired
      try {
        const url = new URL(window.location.href);
        if (url.searchParams.has('pair')) {
          url.searchParams.delete('pair');
          window.history.replaceState({}, '', url.toString());
        }
      } catch {
        // ignore
      }

      // Immediately load current anime/manga if Cast was opened from a player/detail page
      const mediaPayload = buildTargetMediaPayload();
      if (mediaPayload) {
        await fetch('/api/cast/command', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${nextConn.senderToken}`,
          },
          body: JSON.stringify({
            sessionId: nextConn.sessionId,
            command: { type: 'load-media', media: mediaPayload },
          }),
        })
          .then((r) => (r.ok ? r.json() : null))
          .then((cmdData) => {
            if (cmdData?.session) {
              setActivePairedCast({
                ...nextConn,
                session: cmdData.session as CastSessionPublic,
              });
            }
          })
          .catch(() => {});
      }
    } catch {
      setPairError('Network error while connecting to cast server.');
    } finally {
      setPairing(false);
    }
  };

  const handleStartQrScanner = async () => {
    setScannerError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setScannerError('Camera access is not available on this device/browser. Enter the 6-digit code manually.');
      return;
    }
    const BarcodeDetectorCtor = (window as unknown as {
      BarcodeDetector?: new (opts?: { formats?: string[] }) => {
        detect: (el: HTMLVideoElement) => Promise<Array<{ rawValue?: string }>>;
      };
    }).BarcodeDetector;
    if (!BarcodeDetectorCtor) {
      setScannerError('Built-in QR scanning is not supported in this browser. Point your phone camera directly at the TV QR code or enter the 6-digit code manually.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
        audio: false,
      });
      scannerStreamRef.current = stream;
      setScannerOpen(true);

      window.setTimeout(() => {
        if (scannerVideoRef.current) {
          scannerVideoRef.current.srcObject = stream;
          scannerVideoRef.current.play().catch(() => {});
        }
      }, 60);

      const detector = new BarcodeDetectorCtor({ formats: ['qr_code'] });
      scannerLoopRef.current = window.setInterval(async () => {
        const videoEl = scannerVideoRef.current;
        if (!videoEl || videoEl.readyState < 2) return;
        try {
          const hits = await detector.detect(videoEl);
          if (!hits || hits.length === 0) return;
          const raw = hits[0].rawValue || '';
          let extracted = '';
          try {
            const parsed = new URL(raw);
            extracted = normalizeNumericPairingCode(parsed.searchParams.get('pair'));
          } catch {
            extracted = normalizeNumericPairingCode(raw);
          }
          if (isValidNumericPairingCode(extracted)) {
            stopScanner();
            setPairCodeInput(extracted);
            void handlePairSubmit(undefined, extracted);
          }
        } catch {
          // ignore frame detection error
        }
      }, 450);
    } catch {
      setScannerError('Camera permission denied. Enter the 6-digit TV code manually.');
    }
  };

  const handleDisconnect = async () => {
    const conn = activePairedCast;
    if (!conn) return;
    try {
      await fetch('/api/cast/disconnect', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${conn.senderToken}`,
        },
        body: JSON.stringify({ sessionId: conn.sessionId, regenerate: true }),
      });
    } catch {
      // ignore
    }
    setActivePairedCast(null);
    setTab('pair');
  };

  const handleGoogleCastClick = async () => {
    setGCastNotice(null);
    if (gCast.availability === 'connected') {
      const mediaPayload = buildTargetMediaPayload();
      if (mediaPayload) {
        const loaded = await loadMediaOnGoogleCast(mediaPayload);
        setGCastNotice(loaded.ok ? 'Streaming directly to Chromecast!' : loaded.error || null);
      }
      return;
    }
    const res = await requestGoogleCastSession();
    if (!res.ok) {
      setGCastNotice(res.error || 'Google Cast unavailable.');
      return;
    }
    const mediaPayload = buildTargetMediaPayload();
    if (mediaPayload) {
      const loaded = await loadMediaOnGoogleCast(mediaPayload);
      setGCastNotice(loaded.ok ? 'Streaming directly to Chromecast!' : loaded.error || null);
    }
  };

  const handleCastCurrentTargetToPairedTv = async () => {
    const mediaPayload = buildTargetMediaPayload();
    if (!mediaPayload || !activePairedCast) return;
    await sendCommand(
      { type: 'sender:load-media', media: mediaPayload },
      { type: 'load-media', media: mediaPayload }
    );
  };

  if (!castModalState.isOpen) return null;

  const session = activePairedCast?.session || null;
  const activeMedia = session?.media || null;
  const isManga = activeMedia ? isReadableMediaType(activeMedia.mediaType) : false;
  const shareUrl = legacySession
    ? buildCastShareUrl(window.location.origin, '/', legacySession.code)
    : '';

  const handleCopyShareLink = async () => {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
    } catch {
      // ignore clipboard restrictions
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  };

  const handleNativeWirelessCast = async () => {
    setNativeCastStatus(null);
    const url = shareUrl || `${window.location.origin}/cast`;
    const win = window as unknown as {
      PresentationRequest?: new (urls: string[]) => { start: () => Promise<unknown> };
    };
    if (typeof win.PresentationRequest === 'function') {
      try {
        const req = new win.PresentationRequest([url]);
        await req.start();
        setNativeCastStatus('Connected to nearby wireless display!');
        return;
      } catch {
        setNativeCastStatus('Browser picker closed — use the 6-digit TV Pairing Code for instant sync.');
        return;
      }
    }
    setNativeCastStatus('Open /cast on your Smart TV browser and enter the 6-digit pairing code.');
  };

  const modalContent = (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Soraka TV Cast & Remote Control"
      className="fixed inset-0 z-[999998] bg-[#050508]/90 backdrop-blur-xl flex items-start sm:items-center justify-center p-3 sm:p-5 overflow-y-auto"
      onClick={closeCastModal}
    >
      <div
        className="relative w-full max-w-lg my-auto rounded-3xl bg-[#0e0b16] border border-[#a855f7]/45 p-5 sm:p-6 shadow-[0_25px_90px_rgba(0,0,0,0.95)] space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#d946ef] to-[#7c3aed] flex items-center justify-center text-white shrink-0">
              <Cast className="w-5 h-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-display font-extrabold text-white truncate">
                {isBn ? 'টিভি কাস্ট ও রিমোট' : 'Soraka TV Cast'}
              </h2>
              <p className="text-xs text-[#9BA1AE] truncate">
                {session
                  ? `Connected to ${session.tvDeviceName}`
                  : isBn
                    ? '৬-ডিজিট কোড, QR অথবা Chromecast দিয়ে যুক্ত করুন'
                    : 'Pair Smart TV via 6-digit code, QR, or Chromecast'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={closeCastModal}
            aria-label="Close cast dialog"
            className="p-2 rounded-xl bg-white/5 hover:bg-white/15 text-[#9BA1AE] hover:text-white min-w-[40px] min-h-[40px] flex items-center justify-center shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#050508] border border-white/[0.08]">
          <button
            type="button"
            onClick={() => setTab('pair')}
            className={`py-2 px-2 rounded-lg text-[11px] sm:text-xs font-bold flex items-center justify-center gap-1.5 transition-all ${
              tab === 'pair'
                ? 'bg-gradient-to-r from-[#d946ef] to-[#7c3aed] text-white shadow'
                : 'text-[#9BA1AE] hover:text-white'
            }`}
          >
            <Tv className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span className="truncate">{isBn ? 'যুক্ত করুন' : 'Pair TV'}</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('remote')}
            className={`py-2 px-2 rounded-lg text-[11px] sm:text-xs font-bold flex items-center justify-center gap-1.5 transition-all ${
              tab === 'remote'
                ? 'bg-gradient-to-r from-[#d946ef] to-[#7c3aed] text-white shadow'
                : 'text-[#9BA1AE] hover:text-white'
            }`}
          >
            <Smartphone className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span className="truncate">
              {isBn ? 'রিমোট' : 'Remote'}
              {session ? ' ●' : ''}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setTab('share')}
            className={`py-2 px-2 rounded-lg text-[11px] sm:text-xs font-bold flex items-center justify-center gap-1.5 transition-all ${
              tab === 'share'
                ? 'bg-gradient-to-r from-[#d946ef] to-[#7c3aed] text-white shadow'
                : 'text-[#9BA1AE] hover:text-white'
            }`}
          >
            <Share2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span className="truncate">{isBn ? 'শেয়ার' : 'Share'}</span>
          </button>
        </div>

        {/* ==================== TAB 1: PAIR TV + QR + GOOGLE CAST ==================== */}
        {tab === 'pair' && (
          <div className="space-y-4">
            <form onSubmit={handlePairSubmit} className="space-y-3">
              <div className="p-4 rounded-2xl bg-[#141022] border border-[#a855f7]/25 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor="tv-pair-code" className="text-xs font-bold text-[#e9d5ff]">
                    {isBn ? 'টিভি স্ক্রিনের ৬-ডিজিট কোড' : 'Enter 6-Digit TV Pairing Code'}
                  </label>
                  <button
                    type="button"
                    onClick={() => (scannerOpen ? stopScanner() : void handleStartQrScanner())}
                    className="px-2.5 py-1 rounded-lg bg-[#050508] hover:bg-white/10 border border-[#a855f7]/35 text-[11px] font-semibold text-[#f0abfc] flex items-center gap-1"
                  >
                    <Camera className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{scannerOpen ? 'Stop Camera' : 'Scan QR'}</span>
                  </button>
                </div>

                <input
                  id="tv-pair-code"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  value={pairCodeInput}
                  onChange={(e) => setPairCodeInput(normalizeNumericPairingCode(e.target.value).slice(0, 6))}
                  placeholder="000000"
                  maxLength={6}
                  aria-label="6-digit TV pairing code"
                  className="w-full px-4 py-3.5 rounded-xl bg-[#050508] border border-[#a855f7]/45 text-center text-3xl font-mono-nums font-black tracking-[0.35em] text-white focus:outline-none focus:border-[#d946ef]"
                />

                <input
                  type="text"
                  value={deviceNameInput}
                  onChange={(e) => setDeviceNameInput(e.target.value.slice(0, 48))}
                  placeholder="Device name (e.g. My Phone)"
                  aria-label="Your device name"
                  className="w-full px-3 py-2 rounded-xl bg-[#050508] border border-white/10 text-xs text-white focus:outline-none focus:border-[#a855f7]"
                />

                {scannerOpen && (
                  <div className="rounded-xl overflow-hidden bg-black border border-[#d946ef]/50 relative">
                    <video ref={scannerVideoRef} muted playsInline className="w-full h-44 object-cover" />
                    <p className="text-[11px] text-center text-[#f0abfc] py-1.5 bg-black/80">
                      Point camera at the QR code on your TV screen
                    </p>
                  </div>
                )}

                {scannerError && (
                  <p role="alert" className="text-[11px] text-amber-200 bg-amber-500/10 border border-amber-400/30 rounded-lg p-2.5">
                    {scannerError}
                  </p>
                )}

                {pairError && (
                  <p role="alert" className="text-xs text-rose-200 bg-rose-500/15 border border-rose-400/35 rounded-lg p-2.5 font-medium">
                    {pairError}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={pairing || pairCodeInput.length !== 6}
                  className="soraka-btn-primary w-full py-3 rounded-xl text-sm font-bold flex items-center justify-center gap-2 min-h-[46px] disabled:opacity-50"
                >
                  {pairing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Tv className="w-4 h-4" />}
                  <span>
                    {pairing ? 'Pairing TV…' : isBn ? 'টিভিতে যুক্ত করুন' : 'Connect to TV'}
                  </span>
                </button>
              </div>
            </form>

            {/* Google Cast / Chromecast Official SDK Section */}
            <div className="p-3.5 rounded-2xl bg-[#120e1e] border border-white/10 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-white flex items-center gap-1.5">
                  <Cast className="w-3.5 h-3.5 text-[#c084fc]" aria-hidden="true" />
                  <span>Google Cast / Chromecast</span>
                </span>
                <span
                  className={`text-[10px] font-semibold px-2 py-0.5 rounded-md ${
                    gCast.availability === 'connected'
                      ? 'bg-emerald-500/15 text-emerald-300'
                      : gCast.availability === 'available'
                        ? 'bg-[#a855f7]/20 text-[#e9d5ff]'
                        : 'bg-white/5 text-[#9BA1AE]'
                  }`}
                >
                  {gCast.availability === 'connected'
                    ? `Connected · ${gCast.deviceName}`
                    : gCast.availability === 'available'
                      ? 'Devices Found'
                      : gCast.availability === 'no_devices'
                        ? 'No Chromecast Found'
                        : gCast.availability === 'unconfigured'
                          ? 'Requires App ID'
                          : gCast.availability === 'initializing'
                            ? 'Checking…'
                            : 'Unavailable'}
                </span>
              </div>

              {gCast.availability === 'connected' ? (
                <div className="flex items-center gap-2">
                  {target && (
                    <button
                      type="button"
                      onClick={() => void handleGoogleCastClick()}
                      className="soraka-btn-primary flex-1 py-2 rounded-xl text-xs font-bold"
                    >
                      Cast Current Episode
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => disconnectGoogleCast()}
                    className="px-3 py-2 rounded-xl bg-rose-500/15 border border-rose-400/35 text-rose-200 text-xs font-semibold"
                  >
                    Disconnect
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => void handleGoogleCastClick()}
                  className="w-full py-2.5 px-3 rounded-xl bg-[#050508] hover:bg-white/10 border border-white/10 text-xs font-semibold text-[#e9d5ff] flex items-center justify-center gap-2"
                >
                  <Cast className="w-3.5 h-3.5 text-[#d946ef] shrink-0" />
                  <span className="truncate">
                    {gCast.appIdConfigured
                      ? 'Select Chromecast Device'
                      : 'Google Cast Setup Info'}
                  </span>
                </button>
              )}

              {(gCastNotice || gCast.error) && (
                <p className="text-[11px] text-[#CBD0DA] leading-snug">
                  {gCastNotice || gCast.error}
                </p>
              )}
            </div>

            {/* Open this device as TV Receiver */}
            <button
              type="button"
              onClick={enterTvWaitMode}
              className="w-full py-2.5 px-4 rounded-xl bg-[#161224] hover:bg-[#231b38] border border-[#a855f7]/35 text-xs font-bold text-[#e9d5ff] flex items-center justify-center gap-2 min-h-[42px]"
            >
              <MonitorSmartphone className="w-4 h-4 text-[#d946ef]" />
              <span>{isBn ? 'এই স্ক্রিনটি TV Receiver করুন (/cast)' : 'Turn This Screen into TV Receiver (/cast)'}</span>
            </button>
          </div>
        )}

        {/* ==================== TAB 2: MOBILE REMOTE CONTROL ==================== */}
        {tab === 'remote' && (
          <div className="space-y-4">
            {!session ? (
              <div className="py-10 text-center space-y-3 rounded-2xl bg-[#141022] border border-white/10 p-6">
                <Tv className="w-9 h-9 text-[#a855f7] mx-auto" />
                <p className="text-sm font-bold text-white">No TV Connected Yet</p>
                <p className="text-xs text-[#9BA1AE] max-w-xs mx-auto">
                  Enter a 6-digit TV pairing code in the Pair TV tab to unlock real-time remote playback controls.
                </p>
                <button
                  type="button"
                  onClick={() => setTab('pair')}
                  className="soraka-btn-primary px-5 py-2.5 rounded-xl text-xs font-bold"
                >
                  Pair a TV Now
                </button>
              </div>
            ) : (
              <>
                {/* Connected TV Bar */}
                <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-emerald-500/10 border border-emerald-400/30">
                  <div className="flex items-center gap-2 min-w-0 text-xs">
                    <Wifi className={`w-3.5 h-3.5 shrink-0 ${wsConnected ? 'text-emerald-400' : 'text-amber-300'}`} />
                    <span className="font-bold text-emerald-200 truncate">{session.tvDeviceName}</span>
                    <span className="text-[10px] text-emerald-300/80 uppercase shrink-0">
                      {wsConnected ? 'Live' : 'Syncing'}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleDisconnect()}
                    className="px-2.5 py-1 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/35 text-[11px] font-bold text-rose-200 flex items-center gap-1 shrink-0"
                  >
                    <Unplug className="w-3 h-3" />
                    <span>Disconnect</span>
                  </button>
                </div>

                {/* Push Current Open Anime/Manga */}
                {target && (
                  <button
                    type="button"
                    onClick={() => void handleCastCurrentTargetToPairedTv()}
                    className="soraka-btn-primary w-full py-2.5 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-2"
                  >
                    <Cast className="w-3.5 h-3.5" />
                    <span className="truncate">
                      Cast Now: {target.title}
                      {target.episodeNumber ? ` · Ep ${target.episodeNumber}` : ''}
                    </span>
                  </button>
                )}

                {/* Active Media Artwork Card */}
                {activeMedia ? (
                  <div className="flex items-center gap-3 p-3 rounded-2xl bg-[#141022] border border-[#a855f7]/30">
                    <div className="w-12 h-16 rounded-lg overflow-hidden shrink-0 border border-white/10">
                      <MediaPoster
                        src={activeMedia.coverUrl}
                        alt={activeMedia.title}
                        title={activeMedia.title}
                        mediaType={activeMedia.mediaType}
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-bold text-white truncate">{activeMedia.title}</p>
                      <p className="text-xs text-[#c084fc] truncate">
                        {isManga
                          ? `Chapter ${activeMedia.chapterNumber || 1} · Page ${activeMedia.pageNumber || 1}`
                          : `Episode ${activeMedia.episodeNumber || 1}${activeMedia.episodeTitle ? ` — ${activeMedia.episodeTitle}` : ''}`}
                      </p>
                      <p className="text-[10px] uppercase tracking-wider text-[#9BA1AE] mt-0.5 font-semibold">
                        Status: {session.status}
                      </p>
                    </div>
                  </div>
                ) : (
                  <div className="p-4 rounded-2xl bg-[#141022] border border-white/10 text-center text-xs text-[#9BA1AE]">
                    TV paired and waiting — open any anime episode and tap Cast.
                  </div>
                )}

                {/* Playback Controls */}
                {activeMedia && isManga ? (
                  <div className="flex items-center justify-between gap-3 p-4 rounded-2xl bg-[#050508] border border-white/10">
                    <button
                      type="button"
                      disabled={(activeMedia.pageNumber || 1) <= 1}
                      onClick={() => {
                        const nextPage = Math.max(1, (activeMedia.pageNumber || 1) - 1);
                        void sendCommand(
                          { type: 'sender:page', pageNumber: nextPage },
                          { type: 'page', pageNumber: nextPage }
                        );
                      }}
                      className="px-4 py-2.5 rounded-xl bg-[#161224] hover:bg-[#231b38] text-xs font-bold disabled:opacity-40"
                    >
                      Prev Page
                    </button>
                    <span className="text-xs font-mono-nums font-bold text-[#e9d5ff] flex items-center gap-1.5">
                      <BookOpen className="w-4 h-4 text-[#d946ef]" />
                      <span>Page {activeMedia.pageNumber || 1}</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        const nextPage = (activeMedia.pageNumber || 1) + 1;
                        void sendCommand(
                          { type: 'sender:page', pageNumber: nextPage },
                          { type: 'page', pageNumber: nextPage }
                        );
                      }}
                      className="soraka-btn-primary px-4 py-2.5 rounded-xl text-xs font-bold"
                    >
                      Next Page
                    </button>
                  </div>
                ) : (
                  <div className="space-y-3 p-4 rounded-2xl bg-[#050508] border border-white/10">
                    {/* Interactive Scrubber */}
                    <div className="space-y-1">
                      <input
                        type="range"
                        min={0}
                        max={Math.max(1, session.duration || 1)}
                        step={1}
                        value={Math.min(session.playbackPosition, Math.max(1, session.duration || 1))}
                        aria-label="Seek TV playback"
                        onChange={(e) => {
                          const pos = Number(e.target.value);
                          void sendCommand(
                            { type: 'sender:seek', position: pos },
                            { type: 'seek', position: pos }
                          );
                        }}
                        className="w-full accent-[#d946ef] h-1.5 cursor-pointer"
                      />
                      <div className="flex justify-between text-[11px] font-mono-nums text-[#9BA1AE]">
                        <span>{formatCountdownMmSs(session.playbackPosition)}</span>
                        <span>{formatCountdownMmSs(session.duration)}</span>
                      </div>
                    </div>

                    {/* Transport Buttons */}
                    <div className="flex items-center justify-center gap-2.5">
                      <button
                        type="button"
                        aria-label="Previous episode"
                        onClick={() => void sendCommand({ type: 'sender:previous' }, { type: 'previous' })}
                        className="p-2.5 rounded-xl bg-[#161224] hover:bg-[#231b38] border border-white/10 text-white"
                      >
                        <SkipBack className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        aria-label="Seek backward 10 seconds"
                        onClick={() => {
                          const pos = Math.max(0, session.playbackPosition - 10);
                          void sendCommand(
                            { type: 'sender:seek', position: pos },
                            { type: 'seek', position: pos }
                          );
                        }}
                        className="p-2.5 rounded-xl bg-[#161224] hover:bg-[#231b38] border border-white/10 text-white"
                      >
                        <RotateCcw className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        aria-label={session.isPlaying ? 'Pause TV' : 'Play TV'}
                        onClick={() =>
                          void sendCommand(
                            { type: session.isPlaying ? 'sender:pause' : 'sender:play' },
                            { type: session.isPlaying ? 'pause' : 'play' }
                          )
                        }
                        className="w-14 h-14 rounded-2xl bg-gradient-to-br from-[#d946ef] to-[#7c3aed] text-white flex items-center justify-center shadow-[0_0_24px_rgba(168,85,247,0.5)]"
                      >
                        {session.isPlaying ? <Pause className="w-6 h-6" /> : <Play className="w-6 h-6 ml-0.5" />}
                      </button>
                      <button
                        type="button"
                        aria-label="Seek forward 10 seconds"
                        onClick={() => {
                          const maxDur = session.duration > 0 ? session.duration : session.playbackPosition + 10;
                          const pos = Math.min(maxDur, session.playbackPosition + 10);
                          void sendCommand(
                            { type: 'sender:seek', position: pos },
                            { type: 'seek', position: pos }
                          );
                        }}
                        className="p-2.5 rounded-xl bg-[#161224] hover:bg-[#231b38] border border-white/10 text-white"
                      >
                        <RotateCw className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        aria-label="Next episode"
                        onClick={() => void sendCommand({ type: 'sender:next' }, { type: 'next' })}
                        className="p-2.5 rounded-xl bg-[#161224] hover:bg-[#231b38] border border-white/10 text-white"
                      >
                        <SkipForward className="w-4 h-4" />
                      </button>
                    </div>

                    {/* Volume & Fullscreen Row */}
                    <div className="flex items-center gap-2.5 pt-1">
                      <button
                        type="button"
                        aria-label={session.isMuted ? 'Unmute TV' : 'Mute TV'}
                        onClick={() =>
                          void sendCommand(
                            { type: 'sender:mute', muted: !session.isMuted },
                            { type: 'mute', muted: !session.isMuted }
                          )
                        }
                        className="p-2 rounded-lg bg-[#161224] hover:bg-[#231b38] text-white shrink-0"
                      >
                        {session.isMuted || session.volume === 0 ? (
                          <VolumeX className="w-4 h-4 text-rose-300" />
                        ) : (
                          <Volume2 className="w-4 h-4 text-[#c084fc]" />
                        )}
                      </button>
                      <input
                        type="range"
                        min={0}
                        max={1}
                        step={0.05}
                        value={session.isMuted ? 0 : session.volume}
                        aria-label="TV volume"
                        onChange={(e) => {
                          const vol = Number(e.target.value);
                          void sendCommand(
                            { type: 'sender:volume', volume: vol },
                            { type: 'volume', volume: vol }
                          );
                        }}
                        className="flex-1 accent-[#a855f7] h-1.5 cursor-pointer"
                      />
                      <button
                        type="button"
                        aria-label="Toggle TV fullscreen"
                        onClick={() =>
                          void sendCommand(
                            { type: 'sender:fullscreen', fullscreen: !session.fullscreenRequested },
                            { type: 'fullscreen', fullscreen: !session.fullscreenRequested }
                          )
                        }
                        className="p-2 rounded-lg bg-[#161224] hover:bg-[#231b38] text-[#e9d5ff] shrink-0"
                      >
                        <Maximize2 className="w-4 h-4" />
                      </button>
                    </div>

                    {/* Subtitle & Audio Track Selectors */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2 border-t border-white/[0.08]">
                      <label className="text-[11px] text-[#9BA1AE] space-y-1 block">
                        <span className="flex items-center gap-1 font-semibold">
                          <Subtitles className="w-3.5 h-3.5 text-[#d946ef]" />
                          <span>Subtitles</span>
                        </span>
                        <select
                          value={session.subtitleLang || ''}
                          onChange={(e) => {
                            const val = e.target.value || null;
                            void sendCommand(
                              { type: 'sender:subtitle', subtitleLang: val },
                              { type: 'subtitle', subtitleLang: val }
                            );
                          }}
                          className="w-full px-2.5 py-2 rounded-lg bg-[#141022] border border-white/10 text-xs text-white focus:outline-none focus:border-[#a855f7]"
                        >
                          <option value="">Off</option>
                          <option value="en">English (EN)</option>
                          <option value="bn">Bangla (BN)</option>
                          <option value="ja">Japanese (JA)</option>
                          {(activeMedia?.availableSubtitles || [])
                            .filter((t) => !['en', 'bn', 'ja'].includes(t.lang))
                            .map((t) => (
                              <option key={t.id} value={t.lang}>
                                {t.label}
                              </option>
                            ))}
                        </select>
                      </label>

                      <label className="text-[11px] text-[#9BA1AE] space-y-1 block">
                        <span className="flex items-center gap-1 font-semibold">
                          <Volume2 className="w-3.5 h-3.5 text-[#c084fc]" />
                          <span>Audio Track</span>
                        </span>
                        <select
                          value={session.audioTrackId || 'default'}
                          onChange={(e) => {
                            const val = e.target.value === 'default' ? null : e.target.value;
                            void sendCommand(
                              { type: 'sender:audio', audioTrackId: val },
                              { type: 'audio', audioTrackId: val }
                            );
                          }}
                          className="w-full px-2.5 py-2 rounded-lg bg-[#141022] border border-white/10 text-xs text-white focus:outline-none focus:border-[#a855f7]"
                        >
                          <option value="default">Original Audio</option>
                          {(activeMedia?.availableAudioTracks || []).map((t) => (
                            <option key={t.id} value={t.id}>
                              {t.label}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {/* ==================== TAB 3: SHAREABLE ROOM LINK (LEGACY PRESERVED) ==================== */}
        {tab === 'share' && (
          <div className="space-y-3.5">
            {target ? (
              creatingLegacy ? (
                <div className="py-8 flex flex-col items-center gap-2 text-xs text-[#CBD0DA]">
                  <Loader2 className="w-6 h-6 animate-spin text-[#d946ef]" />
                  <span>Preparing shareable cast link…</span>
                </div>
              ) : legacySession ? (
                <>
                  <div className="p-4 rounded-2xl bg-[#08060e] border border-[#a855f7]/35 flex flex-col sm:flex-row items-center justify-between gap-4">
                    <div className="text-center sm:text-left space-y-1">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-400">
                        Shareable Room Code
                      </span>
                      <p className="text-2xl font-mono-nums font-black tracking-[0.2em] text-white select-all">
                        {formatCastCodeDisplay(legacySession.code)}
                      </p>
                      <p className="text-[11px] text-[#9BA1AE]">
                        Scan QR or share link to open on any device.
                      </p>
                    </div>
                    {shareUrl && <QrCodeSvg value={shareUrl} size={104} label="Shareable cast room QR" />}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => void handleCopyShareLink()}
                      className="py-2.5 px-3.5 rounded-xl bg-[#161224] hover:bg-[#1f1933] border border-[#a855f7]/35 text-xs font-semibold text-white flex items-center justify-center gap-2"
                    >
                      {copied ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4 text-[#c084fc]" />}
                      <span>{copied ? 'Link Copied' : 'Copy Link'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => enterCastReceiver(legacySession.code)}
                      className="py-2.5 px-3.5 rounded-xl bg-[#161224] hover:bg-[#1f1933] border border-white/10 text-xs font-semibold text-[#e9d5ff] flex items-center justify-center gap-2"
                    >
                      <Tv className="w-4 h-4 text-[#d946ef]" />
                      <span>Preview Room</span>
                    </button>
                  </div>
                </>
              ) : null
            ) : (
              <div className="p-5 rounded-2xl bg-[#141022] border border-white/10 text-center text-xs text-[#9BA1AE]">
                Open an anime episode or manga chapter and click Cast to generate a shareable link.
              </div>
            )}

            <button
              type="button"
              onClick={() => void handleNativeWirelessCast()}
              className="w-full py-2.5 px-3.5 rounded-xl bg-[#120e1e] hover:bg-[#1b152c] border border-white/10 text-xs font-semibold text-[#e9d5ff] flex items-center justify-center gap-2"
            >
              <Airplay className="w-4 h-4 text-[#d946ef]" />
              <span>Wireless Cast / Presentation API</span>
            </button>

            {nativeCastStatus && (
              <p className="text-xs text-[#f0abfc] bg-[#1b122c] border border-[#a855f7]/35 rounded-xl p-2.5 text-center">
                {nativeCastStatus}
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );

  return createPortal(modalContent, document.body);
}
