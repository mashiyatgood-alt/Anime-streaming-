import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Loader2,
  QrCode,
  Tv,
  Wifi,
} from 'lucide-react';
import {
  buildCastShareUrl,
  formatCastCodeDisplay,
  generateCastCode,
  type CastSessionState,
} from '../utils/castSession';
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

export function CastReceiverView({
  code,
  tvDisplayMode = false,
  onActivateCode,
  onExit,
}: CastReceiverViewProps) {
  const [tvWaitCode] = useState<string>(() => code || generateCastCode(6));
  const effectiveCode = code || (tvDisplayMode ? tvWaitCode : '');

  const [session, setSession] = useState<CastSessionState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(Boolean(code));
  const [localPageOffset, setLocalPageOffset] = useState<number | null>(null);

  // Register TV wait receiver & keep heartbeat alive when running as ?tv=1 Wait Screen
  useEffect(() => {
    if (!tvDisplayMode || code || !tvWaitCode) return;
    let active = true;

    const registerTv = async () => {
      try {
        await fetch('/api/cast/tv-devices/register', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            code: tvWaitCode,
            deviceName: 'Soraka Smart TV Display',
          }),
        });
      } catch {
        // Ignore transient network hiccups
      }
    };

    void registerTv();
    const hb = window.setInterval(() => {
      if (active) void registerTv();
    }, 18000);

    return () => {
      active = false;
      window.clearInterval(hb);
    };
  }, [code, tvDisplayMode, tvWaitCode]);

  // Poll session state (for both direct ?cast=CODE and ?tv=1 waiting for incoming phone push)
  useEffect(() => {
    if (!effectiveCode) return;
    let active = true;

    const poll = async () => {
      try {
        const waitFlag = tvDisplayMode && !code ? '?wait=1' : '';
        const res = await fetch(`/api/cast/session/${encodeURIComponent(effectiveCode)}${waitFlag}`);
        if (!res.ok) {
          if (active) {
            if (code) {
              setError('Cast session expired or not found.');
            }
            setLoading(false);
          }
          return;
        }
        const data = await res.json();
        if (active && data?.pending && !data?.session) {
          setLoading(false);
          return;
        }
        if (active && data?.session) {
          setSession((prev) => {
            if (prev && prev.pageNumber !== data.session.pageNumber) {
              setLocalPageOffset(null);
            }
            return data.session;
          });
          setError(null);
          setLoading(false);
          if (!code && tvDisplayMode) {
            onActivateCode?.(effectiveCode);
          }
        }
      } catch {
        if (active) setLoading(false);
      }
    };

    void poll();
    const timer = window.setInterval(() => void poll(), 1500);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [code, effectiveCode, onActivateCode, tvDisplayMode]);

  // Smart TV Standby Wait Screen (?tv=1) before a phone pushes anime/manga
  if (tvDisplayMode && !code && !session) {
    const pairShareUrl =
      typeof window !== 'undefined'
        ? buildCastShareUrl(window.location.origin, window.location.pathname, tvWaitCode)
        : `https://soraka.tv/?cast=${tvWaitCode}`;

    return (
      <div className="min-h-screen bg-[#050508] text-white flex flex-col justify-between p-6 sm:p-10 relative overflow-hidden">
        <div aria-hidden="true" className="fixed inset-0 pointer-events-none">
          <div className="absolute top-1/3 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[720px] h-[720px] rounded-full bg-gradient-to-tr from-[#a855f7]/20 via-[#7c3aed]/15 to-[#d946ef]/15 blur-[160px]" />
        </div>

        <header className="relative z-10 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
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
            <span className="px-3 py-1 rounded-lg bg-[#19112b] border border-[#a855f7]/40 text-xs font-bold text-[#e9d5ff] flex items-center gap-1.5">
              <Wifi className="w-3.5 h-3.5 text-emerald-400 animate-pulse" />
              <span>Smart TV Standby</span>
            </span>
          </div>

          <button
            type="button"
            onClick={onExit}
            className="px-4 py-2.5 rounded-xl bg-white/5 hover:bg-white/15 border border-white/10 text-xs sm:text-sm font-semibold flex items-center gap-2 min-h-[42px]"
          >
            <ArrowLeft className="w-4 h-4 text-[#c084fc]" />
            <span>Exit TV Mode</span>
          </button>
        </header>

        <main className="relative z-10 max-w-4xl w-full mx-auto my-auto py-8">
          <div className="rounded-3xl bg-[#0e0b16]/95 border border-[#a855f7]/45 p-6 sm:p-10 shadow-[0_30px_90px_rgba(0,0,0,0.85)] grid grid-cols-1 md:grid-cols-[1fr_auto] gap-8 items-center">
            <div className="space-y-4 text-center md:text-left">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-lg bg-[#a855f7]/20 border border-[#a855f7]/40 text-xs font-extrabold uppercase tracking-wider text-[#f0abfc]">
                <Tv className="w-4 h-4 text-[#d946ef]" />
                <span>Ready to Receive Cast</span>
              </div>

              <h1 className="font-display text-2xl sm:text-4xl font-black text-white tracking-tight">
                Pair Your Phone or Laptop
              </h1>

              <p className="text-sm text-[#CBD0DA] leading-relaxed max-w-md mx-auto md:mx-0">
                Open <span className="text-white font-semibold">soraka.tv</span> on your phone, tap the{' '}
                <span className="text-[#f0abfc] font-semibold">Cast TV</span> icon on any anime or manga, and tap this TV or enter the pairing code below:
              </p>

              <div className="inline-block px-6 py-4 rounded-2xl bg-[#050508] border border-[#a855f7]/50 shadow-[0_0_28px_rgba(168,85,247,0.28)]">
                <span className="block text-[10px] uppercase tracking-widest text-[#9BA1AE] font-bold mb-1">
                  TV Pairing Code
                </span>
                <span
                  data-testid="tv-pairing-code"
                  className="text-4xl sm:text-5xl font-mono-nums font-black tracking-[0.22em] text-white select-all"
                >
                  {formatCastCodeDisplay(tvWaitCode)}
                </span>
              </div>

              <div className="flex items-center justify-center md:justify-start gap-2 text-xs text-emerald-400 font-semibold pt-1">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Listening for incoming stream from your phone...</span>
              </div>
            </div>

            <div className="flex flex-col items-center gap-3">
              <QrCodeSvg
                value={pairShareUrl}
                size={176}
                label={`Scan QR code to cast to TV ${tvWaitCode}`}
              />
              <span className="text-xs text-[#c084fc] font-semibold flex items-center gap-1.5">
                <QrCode className="w-3.5 h-3.5" />
                <span>Scan with Phone Camera</span>
              </span>
            </div>
          </div>
        </main>

        <footer className="relative z-10 text-center text-xs text-[#9BA1AE]">
          soraka.tv Cross-Device Smart TV Receiver · Zero App Installation Required
        </footer>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-[#050508] text-white flex flex-col items-center justify-center gap-3 p-6">
        <Loader2 className="w-8 h-8 animate-spin text-[#d946ef]" />
        <p className="text-sm font-semibold">
          Connecting TV Receiver ({formatCastCodeDisplay(effectiveCode)})...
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
          {error || 'Start a new cast from your phone or desktop on Soraka.Tv.'}
        </p>
        <button
          type="button"
          onClick={onExit}
          className="soraka-btn-primary px-6 py-3 rounded-xl text-sm font-bold flex items-center gap-2"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Return to Soraka.Tv</span>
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
      {/* TV Receiver Header */}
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

      {/* Fullscreen TV Viewport */}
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
                    Episode {session.episodeNumber || 1} — Ready on Soraka TV Cast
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

