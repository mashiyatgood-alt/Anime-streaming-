import { useCallback, useEffect, useRef, useState } from 'react';
import {
  BookmarkPlus,
  Captions,
  EyeOff,
  Gauge,
  Headphones,
  Maximize,
  Minimize,
  Pause,
  PictureInPicture2,
  Play,
  RotateCcw,
  RotateCw,
  SkipForward,
  Sun,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { formatDuration } from '../utils/progress';
import { brightnessToOverlayOpacity, clampSwipeBrightness } from '../utils/playerEnhancements';

interface SorakaVideoOverlayControlsProps {
  videoRef: React.RefObject<HTMLVideoElement | null>;
  stageRef: React.RefObject<HTMLDivElement | null>;
  title: string;
  episodeLabel: string;
  isPlaying: boolean;
  isBuffering: boolean;
  currentTime: number;
  duration: number;
  bufferedEnd: number;
  playbackRate: number;
  onPlaybackRateChange: (rate: number) => void;
  subtitlesEnabled: boolean;
  activeSubtitleLabel?: string | null;
  onOpenSubtitles: () => void;
  onToggleSubtitles: () => void;
  activeAudioLabel?: string | null;
  isCustomAudioActive?: boolean;
  onOpenAudioTracks?: () => void;
  hasNextEpisode: boolean;
  onNextEpisode?: () => void;
  isFullscreen: boolean;
  onToggleFullscreen: () => void;
  onSeekTo: (nextTime: number) => void;
  onHudVisibilityChange?: (visible: boolean) => void;
  hardsubMaskEnabled?: boolean;
  onToggleHardsubMask?: () => void;
  onOpenMoments?: () => void;
  momentCount?: number;
}

const SPEED_PRESETS = [0.5, 0.75, 1, 1.25, 1.5, 2];

export function SorakaVideoOverlayControls({
  videoRef,
  title,
  episodeLabel,
  isPlaying,
  isBuffering,
  currentTime,
  duration,
  bufferedEnd,
  playbackRate,
  onPlaybackRateChange,
  subtitlesEnabled,
  activeSubtitleLabel,
  onOpenSubtitles,
  onToggleSubtitles,
  activeAudioLabel,
  isCustomAudioActive = false,
  onOpenAudioTracks,
  hasNextEpisode,
  onNextEpisode,
  isFullscreen,
  onToggleFullscreen,
  onSeekTo,
  onHudVisibilityChange,
  hardsubMaskEnabled = false,
  onToggleHardsubMask,
  onOpenMoments,
  momentCount = 0,
}: SorakaVideoOverlayControlsProps) {
  const [hudVisible, setHudVisible] = useState(true);
  const [muted, setMuted] = useState(false);
  const [volume, setVolume] = useState(1);
  const [speedMenuOpen, setSpeedMenuOpen] = useState(false);
  const [isScrubbing, setIsScrubbing] = useState(false);
  const [hoverTime, setHoverTime] = useState<number | null>(null);
  const [hoverPct, setHoverPct] = useState(0);
  const [skipRipple, setSkipRipple] = useState<{ side: 'left' | 'right'; delta: number; seq: number } | null>(null);
  const [pipSupported, setPipSupported] = useState(false);
  const [isPipActive, setIsPipActive] = useState(false);
  const [swipeBrightness, setSwipeBrightness] = useState(1);
  const [gestureHud, setGestureHud] = useState<{ type: 'volume' | 'brightness'; pct: number } | null>(null);

  const hideTimerRef = useRef<number | null>(null);
  const lastTapRef = useRef<{ time: number; side: 'left' | 'center' | 'right' }>({ time: 0, side: 'center' });
  const singleTapTimerRef = useRef<number | null>(null);
  const progressBarRef = useRef<HTMLDivElement | null>(null);
  const rippleTimerRef = useRef<number | null>(null);
  const gestureTimerRef = useRef<number | null>(null);
  const touchSwipeRef = useRef<{
    active: boolean;
    locked: boolean;
    side: 'brightness' | 'volume';
    startX: number;
    startY: number;
    startValue: number;
  } | null>(null);

  const clearHideTimer = useCallback(() => {
    if (hideTimerRef.current) {
      window.clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
  }, []);

  const revealHud = useCallback(() => {
    setHudVisible(true);
    clearHideTimer();
    if (isPlaying && !isScrubbing && !speedMenuOpen) {
      hideTimerRef.current = window.setTimeout(() => {
        setHudVisible(false);
        setSpeedMenuOpen(false);
      }, 4200);
    }
  }, [clearHideTimer, isPlaying, isScrubbing, speedMenuOpen]);

  useEffect(() => {
    onHudVisibilityChange?.(hudVisible);
  }, [hudVisible, onHudVisibilityChange]);

  useEffect(() => {
    if (!isPlaying || isScrubbing || speedMenuOpen) {
      clearHideTimer();
      setHudVisible(true);
    } else {
      clearHideTimer();
      hideTimerRef.current = window.setTimeout(() => {
        setHudVisible(false);
      }, 4200);
    }
    return clearHideTimer;
  }, [isPlaying, isScrubbing, speedMenuOpen, clearHideTimer]);

  // Sync volume/mute with HTMLVideoElement
  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    const sync = () => {
      setMuted(v.muted || v.volume === 0);
      setVolume(v.muted ? 0 : v.volume);
    };
    sync();
    v.addEventListener('volumechange', sync);
    return () => v.removeEventListener('volumechange', sync);
  }, [videoRef]);

  // Detect & sync Picture-in-Picture support/state
  useEffect(() => {
    const v = videoRef.current;
    const supported =
      typeof document !== 'undefined' &&
      Boolean(document.pictureInPictureEnabled) &&
      Boolean(v && typeof v.requestPictureInPicture === 'function');
    setPipSupported(supported);
    if (!v || !supported) return;
    const onEnter = () => setIsPipActive(true);
    const onLeave = () => setIsPipActive(false);
    v.addEventListener('enterpictureinpicture', onEnter);
    v.addEventListener('leavepictureinpicture', onLeave);
    setIsPipActive(document.pictureInPictureElement === v);
    return () => {
      v.removeEventListener('enterpictureinpicture', onEnter);
      v.removeEventListener('leavepictureinpicture', onLeave);
    };
  }, [videoRef]);

  const togglePictureInPicture = useCallback(async () => {
    const v = videoRef.current;
    if (!v || !document.pictureInPictureEnabled) return;
    try {
      if (document.pictureInPictureElement) {
        await document.exitPictureInPicture();
      } else {
        await v.requestPictureInPicture();
      }
    } catch {
      // browser may reject if stream not ready or blocked
    }
    revealHud();
  }, [videoRef, revealHud]);

  const togglePlayPause = useCallback(() => {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused || v.ended) {
      void v.play().catch(() => {});
    } else {
      v.pause();
    }
    revealHud();
  }, [videoRef, revealHud]);

  const skipBy = useCallback(
    (delta: number) => {
      const v = videoRef.current;
      const maxDur = Number.isFinite(v?.duration) && (v?.duration || 0) > 0 ? v!.duration : duration || 0;
      const base = v ? v.currentTime : currentTime;
      const next = Math.max(0, maxDur > 0 ? Math.min(maxDur, base + delta) : base + delta);
      onSeekTo(next);
      setSkipRipple((prev) => ({
        side: delta < 0 ? 'left' : 'right',
        delta,
        seq: (prev?.seq || 0) + 1,
      }));
      if (rippleTimerRef.current) window.clearTimeout(rippleTimerRef.current);
      rippleTimerRef.current = window.setTimeout(() => setSkipRipple(null), 650);
      revealHud();
    },
    [videoRef, duration, currentTime, onSeekTo, revealHud]
  );

  const toggleMute = useCallback(() => {
    const v = videoRef.current;
    if (!v) return;
    if (v.muted || v.volume === 0) {
      v.muted = false;
      if (v.volume === 0) v.volume = 0.85;
    } else {
      v.muted = true;
    }
    revealHud();
  }, [videoRef, revealHud]);

  const handleVolumeChange = useCallback(
    (nextVol: number) => {
      const v = videoRef.current;
      if (!v) return;
      const clamped = Math.max(0, Math.min(1, nextVol));
      v.volume = clamped;
      v.muted = clamped === 0;
      setVolume(clamped);
      setMuted(clamped === 0);
      revealHud();
    },
    [videoRef, revealHud]
  );

  // Keyboard shortcuts while watching direct video
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
      if (e.code === 'Space' || e.key.toLowerCase() === 'k') {
        e.preventDefault();
        togglePlayPause();
      } else if (e.key === 'ArrowLeft' || e.key.toLowerCase() === 'j') {
        e.preventDefault();
        skipBy(-10);
      } else if (e.key === 'ArrowRight' || e.key.toLowerCase() === 'l') {
        e.preventDefault();
        skipBy(10);
      } else if (e.key.toLowerCase() === 'm') {
        e.preventDefault();
        toggleMute();
      } else if (e.key.toLowerCase() === 'f') {
        e.preventDefault();
        onToggleFullscreen();
      } else if (e.key.toLowerCase() === 'c') {
        e.preventDefault();
        onToggleSubtitles();
      } else if (e.key.toLowerCase() === 'p' && pipSupported) {
        e.preventDefault();
        void togglePictureInPicture();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [togglePlayPause, skipBy, toggleMute, onToggleFullscreen, onToggleSubtitles, pipSupported, togglePictureInPicture]);

  // Scrub bar calculation
  const computeTimeFromClientX = useCallback(
    (clientX: number): { time: number; pct: number } => {
      const bar = progressBarRef.current;
      if (!bar || duration <= 0) return { time: 0, pct: 0 };
      const rect = bar.getBoundingClientRect();
      const pct = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
      return { time: pct * duration, pct: pct * 100 };
    },
    [duration]
  );

  const handleScrubPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    setIsScrubbing(true);
    const { time, pct } = computeTimeFromClientX(e.clientX);
    setHoverTime(time);
    setHoverPct(pct);
    onSeekTo(time);
  };

  const handleScrubPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const { time, pct } = computeTimeFromClientX(e.clientX);
    setHoverTime(time);
    setHoverPct(pct);
    if (isScrubbing) {
      onSeekTo(time);
    }
  };

  const handleScrubPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isScrubbing) return;
    e.stopPropagation();
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    setIsScrubbing(false);
    revealHud();
  };

  // Click / Double-tap Gesture Zone (left -10s, right +10s, center toggle HUD/play)
  const handleStageClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button, input, [data-soraka-control="true"]')) {
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = (e.clientX - rect.left) / Math.max(1, rect.width);
    const side: 'left' | 'center' | 'right' = relX < 0.32 ? 'left' : relX > 0.68 ? 'right' : 'center';
    const now = Date.now();

    if (now - lastTapRef.current.time < 290 && lastTapRef.current.side === side) {
      if (singleTapTimerRef.current) {
        window.clearTimeout(singleTapTimerRef.current);
        singleTapTimerRef.current = null;
      }
      lastTapRef.current = { time: 0, side: 'center' };
      if (side === 'left') {
        skipBy(-10);
      } else if (side === 'right') {
        skipBy(10);
      } else {
        onToggleFullscreen();
      }
      return;
    }

    lastTapRef.current = { time: now, side };
    if (singleTapTimerRef.current) window.clearTimeout(singleTapTimerRef.current);
    singleTapTimerRef.current = window.setTimeout(() => {
      if (hudVisible && isPlaying) {
        setHudVisible(false);
        setSpeedMenuOpen(false);
      } else {
        revealHud();
      }
    }, 240);
  };

  // Touch-only vertical swipe gestures (left: brightness veil, right: volume)
  const handleStageTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length !== 1) return;
    if ((e.target as HTMLElement).closest('button, input, [data-soraka-control="true"]')) return;
    const t = e.touches[0];
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = (t.clientX - rect.left) / Math.max(1, rect.width);
    const side: 'brightness' | 'volume' = relX < 0.5 ? 'brightness' : 'volume';
    const v = videoRef.current;
    touchSwipeRef.current = {
      active: true,
      locked: false,
      side,
      startX: t.clientX,
      startY: t.clientY,
      startValue: side === 'brightness' ? swipeBrightness : v ? (v.muted ? 0 : v.volume) : volume,
    };
  };

  const handleStageTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    const state = touchSwipeRef.current;
    if (!state || !state.active || e.touches.length !== 1) return;
    const t = e.touches[0];
    const dx = t.clientX - state.startX;
    const dy = state.startY - t.clientY; // positive when swiping up
    if (!state.locked) {
      if (Math.abs(dy) < 16 || Math.abs(dy) < Math.abs(dx) * 1.4) return;
      state.locked = true;
    }
    const delta = dy / 180;
    if (state.side === 'brightness') {
      const next = clampSwipeBrightness(state.startValue + delta * 0.65);
      setSwipeBrightness(next);
      setGestureHud({ type: 'brightness', pct: Math.round(((next - 0.35) / 0.65) * 100) });
    } else {
      const nextVol = Math.max(0, Math.min(1, state.startValue + delta));
      handleVolumeChange(nextVol);
      setGestureHud({ type: 'volume', pct: Math.round(nextVol * 100) });
    }
    if (gestureTimerRef.current) window.clearTimeout(gestureTimerRef.current);
  };

  const handleStageTouchEnd = () => {
    if (!touchSwipeRef.current) return;
    touchSwipeRef.current = null;
    if (gestureTimerRef.current) window.clearTimeout(gestureTimerRef.current);
    gestureTimerRef.current = window.setTimeout(() => setGestureHud(null), 650);
  };

  useEffect(() => {
    return () => {
      if (gestureTimerRef.current) window.clearTimeout(gestureTimerRef.current);
      if (rippleTimerRef.current) window.clearTimeout(rippleTimerRef.current);
      if (singleTapTimerRef.current) window.clearTimeout(singleTapTimerRef.current);
    };
  }, []);

  const safeDuration = duration > 0 ? duration : Math.max(currentTime, 1);
  const playedPct = Math.min(100, Math.max(0, (currentTime / safeDuration) * 100));
  const bufferedPct = Math.min(100, Math.max(playedPct, (bufferedEnd / safeDuration) * 100));
  const brightnessVeilOpacity = brightnessToOverlayOpacity(swipeBrightness);

  return (
    <div
      data-testid="soraka-custom-player-hud"
      onMouseMove={revealHud}
      onPointerMove={revealHud}
      onMouseLeave={() => {
        if (isPlaying && !isScrubbing && !speedMenuOpen) {
          setHudVisible(false);
        }
      }}
      onTouchStart={handleStageTouchStart}
      onTouchMove={handleStageTouchMove}
      onTouchEnd={handleStageTouchEnd}
      onTouchCancel={handleStageTouchEnd}
      onClick={handleStageClick}
      className="absolute inset-0 z-25 select-none flex flex-col justify-between"
    >
      {/* Pure GPU opacity brightness veil (left-side vertical swipe) */}
      {brightnessVeilOpacity > 0.005 && (
        <div
          aria-hidden="true"
          style={{ opacity: brightnessVeilOpacity }}
          className="pointer-events-none absolute inset-0 bg-black z-0"
        />
      )}

      {/* Touch Swipe Gesture HUD Pill (Volume / Brightness) */}
      {gestureHud && (
        <div
          aria-live="polite"
          className="pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-30 flex items-center gap-2.5 px-4 py-2.5 rounded-2xl bg-[#0e0b16]/90 border border-white/20 text-white shadow-xl"
        >
          {gestureHud.type === 'brightness' ? (
            <Sun className="w-4 h-4 text-amber-300" aria-hidden="true" />
          ) : gestureHud.pct === 0 ? (
            <VolumeX className="w-4 h-4 text-[#f0abfc]" aria-hidden="true" />
          ) : (
            <Volume2 className="w-4 h-4 text-[#f0abfc]" aria-hidden="true" />
          )}
          <div className="w-20 h-1.5 rounded-full bg-white/20 overflow-hidden">
            <div
              style={{ width: `${Math.max(0, Math.min(100, gestureHud.pct))}%` }}
              className="h-full bg-gradient-to-r from-[#d946ef] to-[#a855f7] rounded-full"
            />
          </div>
          <span className="text-xs font-mono font-bold w-8 text-right">{gestureHud.pct}%</span>
        </div>
      )}
      {/* Animated Double-Tap / Skip 10s Feedback Ripple */}
      {skipRipple && (
        <div
          key={skipRipple.seq}
          className={`pointer-events-none absolute top-1/2 -translate-y-1/2 z-30 flex flex-col items-center gap-1 px-5 py-3 rounded-2xl bg-black/75 border border-[#d946ef]/55 text-white shadow-[0_0_28px_rgba(217,70,239,0.45)] animate-fade-in ${
            skipRipple.side === 'left' ? 'left-6 sm:left-14' : 'right-6 sm:right-14'
          }`}
        >
          {skipRipple.delta < 0 ? (
            <RotateCcw className="w-6 h-6 text-[#f0abfc]" aria-hidden="true" />
          ) : (
            <RotateCw className="w-6 h-6 text-[#f0abfc]" aria-hidden="true" />
          )}
          <span className="text-xs font-extrabold tracking-wide">
            {skipRipple.delta < 0 ? '-10s' : '+10s'}
          </span>
        </div>
      )}

      {/* Top Gradient Header Bar (Title + Episode inside player / Fullscreen) */}
      <div
        className={`pointer-events-none px-3 sm:px-5 pt-3 pb-8 bg-gradient-to-b from-black/80 via-black/35 to-transparent flex items-center justify-between gap-2 transition-opacity duration-200 ${
          hudVisible ? 'opacity-100' : 'opacity-0'
        }`}
      >
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="px-1.5 py-0.5 rounded bg-gradient-to-r from-[#d946ef] to-[#7c3aed] text-[9px] font-black uppercase tracking-wider text-white">
              SORAKA PLAYER
            </span>
            <span className="text-[11px] font-semibold text-[#e9d5ff] truncate">
              {episodeLabel}
            </span>
          </div>
          {isFullscreen && (
            <p className="text-sm sm:text-base font-bold text-white truncate mt-0.5 drop-shadow">
              {title}
            </p>
          )}
        </div>
      </div>

      {/* Center Transport Controls (-10s | Play/Pause | +10s) */}
      <div
        className={`flex items-center justify-center gap-6 sm:gap-10 transition-opacity duration-200 ${
          hudVisible && !isBuffering ? 'opacity-100' : 'opacity-0 pointer-events-none'
        }`}
      >
        <button
          type="button"
          data-soraka-control="true"
          onClick={(e) => {
            e.stopPropagation();
            skipBy(-10);
          }}
          aria-label="Rewind 10 seconds"
          className="relative w-12 h-12 sm:w-14 sm:h-14 rounded-full bg-black/65 hover:bg-[#a855f7]/80 border border-white/20 text-white flex items-center justify-center backdrop-blur-md transition-all active:scale-95 shadow-lg"
        >
          <RotateCcw className="w-5 h-5 sm:w-6 sm:h-6" aria-hidden="true" />
          <span className="absolute text-[9px] font-black mt-0.5">10</span>
        </button>

        <button
          type="button"
          data-soraka-control="true"
          onClick={(e) => {
            e.stopPropagation();
            togglePlayPause();
          }}
          aria-label={isPlaying ? 'Pause video' : 'Play video'}
          className="w-15 h-15 sm:w-18 sm:h-18 rounded-full bg-gradient-to-br from-[#d946ef] via-[#a855f7] to-[#7c3aed] hover:brightness-110 text-white flex items-center justify-center shadow-[0_0_32px_rgba(168,85,247,0.65)] border border-white/25 transition-transform active:scale-95"
        >
          {isPlaying ? (
            <Pause className="w-7 h-7 sm:w-8 sm:h-8 fill-white" aria-hidden="true" />
          ) : (
            <Play className="w-7 h-7 sm:w-8 sm:h-8 fill-white ml-0.5" aria-hidden="true" />
          )}
        </button>

        <button
          type="button"
          data-soraka-control="true"
          onClick={(e) => {
            e.stopPropagation();
            skipBy(10);
          }}
          aria-label="Forward 10 seconds"
          className="relative w-12 h-12 sm:w-14 sm:h-14 rounded-full bg-black/65 hover:bg-[#a855f7]/80 border border-white/20 text-white flex items-center justify-center backdrop-blur-md transition-all active:scale-95 shadow-lg"
        >
          <RotateCw className="w-5 h-5 sm:w-6 sm:h-6" aria-hidden="true" />
          <span className="absolute text-[9px] font-black mt-0.5">10</span>
        </button>
      </div>

      {/* Bottom Cinematic Control Dock */}
      <div
        data-soraka-control="true"
        onClick={(e) => e.stopPropagation()}
        className={`px-3 sm:px-4 pt-6 pb-2.5 sm:pb-3 bg-gradient-to-t from-black/92 via-black/70 to-transparent space-y-2 transition-opacity duration-200 ${
          hudVisible ? 'opacity-100' : 'opacity-0 pointer-events-none'
        }`}
      >
        {/* Interactive Timeline Scrub Bar */}
        <div
          ref={progressBarRef}
          role="slider"
          aria-label="Video timeline"
          aria-valuemin={0}
          aria-valuemax={Math.round(safeDuration)}
          aria-valuenow={Math.round(currentTime)}
          tabIndex={0}
          onPointerDown={handleScrubPointerDown}
          onPointerMove={handleScrubPointerMove}
          onPointerUp={handleScrubPointerUp}
          onPointerLeave={() => {
            if (!isScrubbing) setHoverTime(null);
          }}
          className="group relative h-5 flex items-center cursor-pointer touch-none"
        >
          {hoverTime !== null && (
            <div
              style={{ left: `${Math.min(94, Math.max(6, hoverPct))}%` }}
              className="pointer-events-none absolute -top-7 -translate-x-1/2 px-2 py-0.5 rounded bg-[#0e0b16]/95 border border-[#a855f7]/50 text-[10px] font-mono font-bold text-white shadow-md whitespace-nowrap"
            >
              {formatDuration(hoverTime)}
            </div>
          )}
          <div className="relative w-full h-1.5 group-hover:h-2 rounded-full bg-white/20 overflow-hidden transition-all">
            <div
              style={{ width: `${bufferedPct}%` }}
              className="absolute inset-y-0 left-0 bg-white/35 rounded-full"
            />
            <div
              style={{ width: `${playedPct}%` }}
              className="absolute inset-y-0 left-0 bg-gradient-to-r from-[#d946ef] via-[#a855f7] to-[#c084fc] rounded-full"
            />
          </div>
          <div
            style={{ left: `${playedPct}%` }}
            className="pointer-events-none absolute top-1/2 -translate-x-1/2 -translate-y-1/2 w-3.5 h-3.5 rounded-full bg-white shadow-[0_0_12px_rgba(217,70,239,0.9)] ring-2 ring-[#d946ef] transition-transform group-hover:scale-125"
          />
        </div>

        {/* Bottom Action Row */}
        <div className="flex items-center justify-between gap-2 text-white">
          {/* Left Cluster */}
          <div className="flex items-center gap-1 sm:gap-2 min-w-0">
            <button
              type="button"
              onClick={togglePlayPause}
              aria-label={isPlaying ? 'Pause' : 'Play'}
              className="p-1.5 sm:p-2 rounded-lg hover:bg-white/15 transition-colors"
            >
              {isPlaying ? (
                <Pause className="w-4 h-4 sm:w-5 sm:h-5 fill-white" aria-hidden="true" />
              ) : (
                <Play className="w-4 h-4 sm:w-5 sm:h-5 fill-white" aria-hidden="true" />
              )}
            </button>

            <button
              type="button"
              onClick={() => skipBy(-10)}
              aria-label="Skip back 10 seconds"
              title="-10s"
              className="px-1.5 py-1 rounded-lg hover:bg-white/15 text-[11px] font-bold flex items-center gap-0.5 transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="hidden xs:inline">10</span>
            </button>

            <button
              type="button"
              onClick={() => skipBy(10)}
              aria-label="Skip forward 10 seconds"
              title="+10s"
              className="px-1.5 py-1 rounded-lg hover:bg-white/15 text-[11px] font-bold flex items-center gap-0.5 transition-colors"
            >
              <RotateCw className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="hidden xs:inline">10</span>
            </button>

            {hasNextEpisode && onNextEpisode && (
              <button
                type="button"
                onClick={onNextEpisode}
                aria-label="Next episode"
                title="Next Episode"
                className="p-1.5 rounded-lg hover:bg-white/15 transition-colors hidden sm:flex"
              >
                <SkipForward className="w-4 h-4" aria-hidden="true" />
              </button>
            )}

            {/* Volume + Slider */}
            <div className="flex items-center gap-1 group/vol">
              <button
                type="button"
                onClick={toggleMute}
                aria-label={muted ? 'Unmute' : 'Mute'}
                className="p-1.5 rounded-lg hover:bg-white/15 transition-colors"
              >
                {muted ? (
                  <VolumeX className="w-4 h-4 text-[#f0abfc]" aria-hidden="true" />
                ) : (
                  <Volume2 className="w-4 h-4" aria-hidden="true" />
                )}
              </button>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={muted ? 0 : volume}
                onChange={(e) => handleVolumeChange(Number(e.target.value))}
                aria-label="Volume"
                className="hidden sm:block w-16 accent-[#d946ef] cursor-pointer"
              />
            </div>

            <span className="text-[11px] sm:text-xs font-mono font-semibold text-white/90 whitespace-nowrap ml-1">
              {formatDuration(currentTime)} <span className="text-white/45">/</span>{' '}
              {formatDuration(duration > 0 ? duration : 0)}
            </span>
          </div>

          {/* Right Cluster */}
          <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
            {/* Audio Track Quick Button (works inside Fullscreen alongside CC!) */}
            {onOpenAudioTracks && (
              <button
                type="button"
                onClick={onOpenAudioTracks}
                aria-label="Open audio tracks and dubbing"
                title="Audio Tracks (Bangla, Hindi, English, Original)"
                className={`px-2 py-1.5 rounded-lg text-[11px] font-bold border flex items-center gap-1 transition-colors ${
                  isCustomAudioActive
                    ? 'bg-[#a855f7]/35 border-[#d946ef]/70 text-[#f5d0fe]'
                    : 'bg-white/10 hover:bg-white/20 border-white/15 text-white'
                }`}
              >
                <Headphones className="w-3.5 h-3.5 text-[#f0abfc]" aria-hidden="true" />
                <span className="max-w-[72px] truncate">
                  {isCustomAudioActive && activeAudioLabel ? activeAudioLabel : 'Audio'}
                </span>
              </button>
            )}

            {/* CC Subtitles Quick Button (works inside Fullscreen!) */}
            <button
              type="button"
              onClick={onOpenSubtitles}
              aria-label="Open subtitle tracks and translator"
              title="Subtitles & Translate (C)"
              className={`px-2 py-1.5 rounded-lg text-[11px] font-bold border flex items-center gap-1 transition-colors ${
                subtitlesEnabled && activeSubtitleLabel
                  ? 'bg-[#a855f7]/35 border-[#d946ef]/70 text-[#f5d0fe]'
                  : 'bg-white/10 hover:bg-white/20 border-white/15 text-white'
              }`}
            >
              <Captions className="w-3.5 h-3.5 text-[#f0abfc]" aria-hidden="true" />
              <span className="max-w-[72px] truncate">
                {subtitlesEnabled && activeSubtitleLabel ? activeSubtitleLabel : 'CC'}
              </span>
            </button>

            {/* Playback Speed Selector */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setSpeedMenuOpen((v) => !v)}
                aria-label="Playback speed"
                className="px-2 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 border border-white/15 text-[11px] font-bold flex items-center gap-1 transition-colors"
              >
                <Gauge className="w-3.5 h-3.5 text-[#c084fc] hidden sm:block" aria-hidden="true" />
                <span>{playbackRate}x</span>
              </button>
              {speedMenuOpen && (
                <div className="absolute bottom-full right-0 mb-2 py-1 rounded-xl bg-[#0e0b16]/95 border border-[#a855f7]/45 shadow-2xl min-w-[76px] z-40">
                  {SPEED_PRESETS.map((rate) => (
                    <button
                      key={rate}
                      type="button"
                      onClick={() => {
                        onPlaybackRateChange(rate);
                        setSpeedMenuOpen(false);
                      }}
                      className={`w-full px-3 py-1.5 text-left text-xs font-bold transition-colors ${
                        playbackRate === rate
                          ? 'bg-[#a855f7]/35 text-[#f0abfc]'
                          : 'text-white/85 hover:bg-white/10'
                      }`}
                    >
                      {rate}x
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Hardsub Cover Mask Toggle (Cleanly masks burned-in foreign subs behind CC) */}
            {onToggleHardsubMask && (
              <button
                type="button"
                data-testid="hardsub-mask-btn"
                onClick={onToggleHardsubMask}
                aria-label={hardsubMaskEnabled ? 'Hide hardsub cover bar' : 'Cover burned-in subtitles'}
                title={hardsubMaskEnabled ? 'Hardsub Cover ON (Click to turn off)' : 'Cover burned-in subtitles with dark shade'}
                className={`p-1.5 sm:px-2 sm:py-1.5 rounded-lg text-[11px] font-bold border flex items-center gap-1 transition-colors ${
                  hardsubMaskEnabled
                    ? 'bg-[#d946ef]/30 border-[#d946ef]/70 text-[#f5d0fe]'
                    : 'bg-white/10 hover:bg-white/20 border-white/15 text-white'
                }`}
              >
                <EyeOff className="w-3.5 h-3.5 text-[#f0abfc]" aria-hidden="true" />
                <span className="hidden md:inline">Mask</span>
              </button>
            )}

            {/* Moment Clips / Timestamp Bookmark Trigger */}
            {onOpenMoments && (
              <button
                type="button"
                data-testid="open-moments-btn"
                onClick={onOpenMoments}
                aria-label="Open saved moment clips"
                title="Save & jump to favorite timestamps"
                className={`relative p-1.5 sm:px-2 sm:py-1.5 rounded-lg text-[11px] font-bold border flex items-center gap-1 transition-colors ${
                  momentCount > 0
                    ? 'bg-[#a855f7]/25 border-[#a855f7]/60 text-[#f5d0fe]'
                    : 'bg-white/10 hover:bg-white/20 border-white/15 text-white'
                }`}
              >
                <BookmarkPlus className="w-3.5 h-3.5 text-[#f0abfc]" aria-hidden="true" />
                {momentCount > 0 && (
                  <span className="font-mono text-[10px] leading-none">{momentCount}</span>
                )}
              </button>
            )}

            {/* Picture-in-Picture Toggle (Hidden gracefully if unsupported) */}
            {pipSupported && (
              <button
                type="button"
                data-testid="pip-toggle-btn"
                onClick={() => void togglePictureInPicture()}
                aria-label={isPipActive ? 'Exit Picture-in-Picture' : 'Enter Picture-in-Picture'}
                title={isPipActive ? 'Exit PiP (P)' : 'Picture-in-Picture (P)'}
                className={`p-1.5 rounded-lg border transition-colors hidden sm:flex items-center justify-center ${
                  isPipActive
                    ? 'bg-[#a855f7]/40 border-[#d946ef]/70 text-[#f5d0fe]'
                    : 'bg-white/10 hover:bg-white/20 border-white/15 text-white'
                }`}
              >
                <PictureInPicture2 className="w-4 h-4" aria-hidden="true" />
              </button>
            )}

            {/* Custom Fullscreen Button (Fullscreens the ENTIRE stage WITH subtitles!) */}
            <button
              type="button"
              onClick={onToggleFullscreen}
              aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
              title={isFullscreen ? 'Exit Fullscreen (F)' : 'Fullscreen with Subtitles (F)'}
              className="p-1.5 sm:p-2 rounded-lg bg-white/10 hover:bg-[#a855f7]/70 border border-white/15 transition-colors"
            >
              {isFullscreen ? (
                <Minimize className="w-4 h-4 sm:w-5 sm:h-5" aria-hidden="true" />
              ) : (
                <Maximize className="w-4 h-4 sm:w-5 sm:h-5" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
