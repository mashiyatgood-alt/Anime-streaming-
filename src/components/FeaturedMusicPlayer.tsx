import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Disc3,
  ExternalLink,
  Loader2,
  Music,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useI18n } from '../context/I18nContext';
import {
  buildTracksFromLegacyLists,
  buildYoutubeMusicSearchUrl,
  formatTrackTime,
  isSafeAudioPreviewUrl,
  type MusicTrackItem,
} from '../utils/musicTracks';

interface FeaturedMusicPlayerProps {
  animeTitle: string;
  openings: string[];
  endings: string[];
  initialTracks?: MusicTrackItem[];
  loading: boolean;
  coverFallbackUrl?: string;
}

function EqualizerBars({ active }: { active: boolean }) {
  return (
    <span className="inline-flex items-end gap-[2px] h-3.5 w-3.5 shrink-0" aria-hidden="true">
      <span
        className={`w-[3px] rounded-full bg-current origin-bottom ${
          active ? 'h-full soraka-eq-bar-1' : 'h-1.5 opacity-60'
        }`}
      />
      <span
        className={`w-[3px] rounded-full bg-current origin-bottom ${
          active ? 'h-full soraka-eq-bar-2' : 'h-2.5 opacity-80'
        }`}
      />
      <span
        className={`w-[3px] rounded-full bg-current origin-bottom ${
          active ? 'h-full soraka-eq-bar-3' : 'h-1.5 opacity-60'
        }`}
      />
    </span>
  );
}

export function FeaturedMusicPlayer({
  animeTitle,
  openings,
  endings,
  initialTracks,
  loading,
  coverFallbackUrl,
}: FeaturedMusicPlayerProps) {
  const { locale } = useI18n();
  const isBn = locale === 'bn';

  const baseTracks = useMemo<MusicTrackItem[]>(() => {
    if (Array.isArray(initialTracks) && initialTracks.length > 0) {
      return initialTracks;
    }
    return buildTracksFromLegacyLists(animeTitle, openings, endings);
  }, [animeTitle, endings, initialTracks, openings]);

  const [resolvedMap, setResolvedMap] = useState<Record<string, Partial<MusicTrackItem>>>({});
  const [resolvingId, setResolvingId] = useState<string | null>(null);
  const [activeTrackId, setActiveTrackId] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(0.85);
  const [muted, setMuted] = useState(false);
  const [audioError, setAudioError] = useState<string | null>(null);
  const [noPreviewIds, setNoPreviewIds] = useState<Set<string>>(() => new Set());

  const audioRef = useRef<HTMLAudioElement | null>(null);

  const tracks = useMemo<MusicTrackItem[]>(() => {
    return baseTracks.map((t) => {
      const patch = resolvedMap[t.id];
      return patch ? { ...t, ...patch } : t;
    });
  }, [baseTracks, resolvedMap]);

  const openingTracks = useMemo(() => tracks.filter((t) => t.kind === 'OP'), [tracks]);
  const endingTracks = useMemo(() => tracks.filter((t) => t.kind === 'ED'), [tracks]);

  const activeIndex = useMemo(
    () => (activeTrackId ? tracks.findIndex((t) => t.id === activeTrackId) : -1),
    [activeTrackId, tracks]
  );
  const activeTrack = activeIndex >= 0 ? tracks[activeIndex] : null;

  // Reset player cleanly when anime changes
  useEffect(() => {
    const audio = audioRef.current;
    if (audio) {
      audio.pause();
      audio.removeAttribute('src');
      audio.load();
    }
    setResolvedMap({});
    setResolvingId(null);
    setActiveTrackId(null);
    setIsPlaying(false);
    setCurrentTime(0);
    setDuration(0);
    setAudioError(null);
    setNoPreviewIds(new Set());
  }, [animeTitle]);

  // Keep audio element volume/mute in sync
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.volume = muted ? 0 : Math.max(0, Math.min(1, volume));
    audio.muted = muted;
  }, [muted, volume]);

  // Clean up audio on unmount
  useEffect(() => {
    return () => {
      const audio = audioRef.current;
      if (audio) {
        audio.pause();
        audio.removeAttribute('src');
      }
    };
  }, []);

  const playUrl = useCallback(async (trackId: string, url: string) => {
    const audio = audioRef.current;
    if (!audio || !isSafeAudioPreviewUrl(url)) return;
    setAudioError(null);
    setActiveTrackId(trackId);
    if (audio.src !== url) {
      audio.src = url;
      setCurrentTime(0);
      setDuration(0);
    }
    try {
      await audio.play();
      setIsPlaying(true);
    } catch {
      setIsPlaying(false);
      setAudioError(
        isBn
          ? 'অডিও প্রিভিউটি প্লে করা যায়নি। ইউটিউব লিংকে ক্লিক করে শুনুন।'
          : 'Could not start audio preview. Try opening the YouTube link instead.'
      );
    }
  }, [isBn]);

  const handleTrackToggle = useCallback(
    async (track: MusicTrackItem) => {
      const audio = audioRef.current;
      setAudioError(null);

      // Pause/Resume if clicking the active track
      if (activeTrackId === track.id && audio?.src) {
        if (isPlaying) {
          audio.pause();
          setIsPlaying(false);
        } else {
          try {
            await audio.play();
            setIsPlaying(true);
          } catch {
            setAudioError(
              isBn
                ? 'অডিও প্লেব্যাক শুরু হয়নি। আবার ক্লিক করুন।'
                : 'Playback was blocked. Click play again.'
            );
          }
        }
        return;
      }

      // Play directly if previewUrl already exists
      if (track.previewUrl && isSafeAudioPreviewUrl(track.previewUrl)) {
        await playUrl(track.id, track.previewUrl);
        return;
      }

      // Resolve playable preview lazily from backend
      setResolvingId(track.id);
      try {
        const params = new URLSearchParams({
          title: track.title,
          artist: track.artist === 'Official OST' ? '' : track.artist,
          anime: animeTitle,
        });
        const res = await fetch(`/api/anime/music/preview?${params.toString()}`);
        const data = res.ok ? await res.json() : null;
        if (data?.previewUrl && isSafeAudioPreviewUrl(data.previewUrl)) {
          setResolvedMap((prev) => ({
            ...prev,
            [track.id]: {
              previewUrl: data.previewUrl,
              artworkUrl: data.artworkUrl || track.artworkUrl,
              durationSec: typeof data.durationSec === 'number' ? data.durationSec : track.durationSec,
              externalUrl: data.externalUrl || track.externalUrl,
            },
          }));
          setNoPreviewIds((prev) => {
            const next = new Set(prev);
            next.delete(track.id);
            return next;
          });
          await playUrl(track.id, data.previewUrl);
          return;
        }
      } catch {
        // Fallback below
      } finally {
        setResolvingId(null);
      }

      setNoPreviewIds((prev) => {
        const next = new Set(prev);
        next.add(track.id);
        return next;
      });
      setActiveTrackId(track.id);
      setIsPlaying(false);
      setAudioError(
        isBn
          ? 'এই গানের সরাসরি প্রিভিউ পাওয়া যায়নি — ডানপাশের ইউটিউব আইকনে ক্লিক করে শুনুন।'
          : 'No direct audio preview found for this track — use the YouTube button to listen.'
      );
    },
    [activeTrackId, animeTitle, isBn, isPlaying, playUrl]
  );

  const stepTrack = useCallback(
    (delta: number) => {
      if (tracks.length === 0) return;
      const baseIdx = activeIndex >= 0 ? activeIndex : 0;
      const nextIdx = (baseIdx + delta + tracks.length) % tracks.length;
      const nextTrack = tracks[nextIdx];
      if (nextTrack) {
        void handleTrackToggle(nextTrack);
      }
    },
    [activeIndex, handleTrackToggle, tracks]
  );

  const handleCloseMiniPlayer = () => {
    const audio = audioRef.current;
    if (audio) {
      audio.pause();
      audio.currentTime = 0;
    }
    setIsPlaying(false);
    setActiveTrackId(null);
    setAudioError(null);
  };

  const renderTrackRow = (track: MusicTrackItem) => {
    const isCurrent = activeTrackId === track.id;
    const isThisPlaying = isCurrent && isPlaying;
    const isThisLoading = resolvingId === track.id;
    const missingPreview = noPreviewIds.has(track.id) && !track.previewUrl;
    const ytHref =
      track.externalUrl || buildYoutubeMusicSearchUrl(animeTitle, track.title, track.artist);
    const hasReadyPreview = Boolean(track.previewUrl && isSafeAudioPreviewUrl(track.previewUrl));

    return (
      <div
        key={track.id}
        data-testid={`music-track-${track.id}`}
        className={`group flex items-center gap-3 p-3 rounded-xl border transition-all duration-200 min-w-0 ${
          isCurrent
            ? 'bg-[#21153b] border-[#d946ef]/70 shadow-[0_6px_22px_rgba(217,70,239,0.2)]'
            : 'bg-[#151024] border-white/[0.07] hover:border-[#a855f7]/50 hover:bg-[#1b142e]'
        }`}
      >
        <button
          type="button"
          onClick={() => void handleTrackToggle(track)}
          disabled={isThisLoading}
          aria-label={
            isThisPlaying
              ? `Pause ${track.title}`
              : `Play preview of ${track.title}`
          }
          className={`relative w-11 h-11 rounded-xl shrink-0 overflow-hidden flex items-center justify-center transition-transform duration-200 active:scale-95 focus-visible:outline-2 focus-visible:outline-[#d946ef] ${
            isCurrent
              ? 'bg-gradient-to-br from-[#d946ef] to-[#7c3aed] text-white shadow-[0_0_16px_rgba(217,70,239,0.45)]'
              : track.kind === 'OP'
                ? 'bg-gradient-to-br from-[#d946ef]/90 to-[#7c3aed]/90 text-white'
                : 'bg-[#24193f] border border-[#a855f7]/45 text-[#e9d5ff]'
          }`}
        >
          {(track.artworkUrl || coverFallbackUrl) && !isThisPlaying && !isThisLoading && (
            <img
              src={track.artworkUrl || coverFallbackUrl}
              alt=""
              referrerPolicy="no-referrer"
              className="absolute inset-0 w-full h-full object-cover opacity-35 group-hover:opacity-20 transition-opacity"
            />
          )}
          <span className="relative z-10 flex items-center justify-center">
            {isThisLoading ? (
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
            ) : isThisPlaying ? (
              <Pause className="w-4 h-4 fill-current" aria-hidden="true" />
            ) : (
              <Play className="w-4 h-4 fill-current ml-0.5" aria-hidden="true" />
            )}
          </span>
        </button>

        <button
          type="button"
          onClick={() => void handleTrackToggle(track)}
          className="flex-1 min-w-0 text-left focus-visible:outline-2 focus-visible:outline-[#a855f7] rounded-lg"
        >
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-xs sm:text-sm font-semibold text-white truncate">
              {track.title}
            </span>
            {isThisPlaying && (
              <span className="text-[#f0abfc] shrink-0">
                <EqualizerBars active />
              </span>
            )}
          </div>
          <div className="flex items-center gap-1.5 text-[11px] sm:text-xs text-[#9BA1AE] truncate mt-0.5">
            <span className="font-mono-nums font-semibold text-[#c084fc] shrink-0">
              {track.kind}
              {track.index}
            </span>
            <span aria-hidden="true">·</span>
            <span className="truncate">{track.artist}</span>
            {hasReadyPreview && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-emerald-300/90 shrink-0">
                  {isBn ? 'প্রিভিউ' : '30s Preview'}
                </span>
              </>
            )}
            {missingPreview && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-amber-300/90 shrink-0">YouTube</span>
              </>
            )}
          </div>
        </button>

        <a
          href={ytHref}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`Listen to ${track.title} on YouTube`}
          title={isBn ? 'ইউটিউবে পুরো গান শুনুন' : 'Listen to full track on YouTube'}
          className="w-9 h-9 rounded-lg bg-white/[0.05] hover:bg-white/[0.12] border border-white/[0.08] text-[#CBD0DA] hover:text-white flex items-center justify-center shrink-0 transition-colors"
        >
          <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
        </a>
      </div>
    );
  };

  return (
    <section className="space-y-6" aria-label="Featured Music">
      <audio
        ref={audioRef}
        preload="none"
        onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime || 0)}
        onLoadedMetadata={(e) => setDuration(e.currentTarget.duration || 0)}
        onEnded={() => {
          setIsPlaying(false);
          if (activeIndex >= 0 && activeIndex < tracks.length - 1) {
            stepTrack(1);
          }
        }}
        onError={() => {
          setIsPlaying(false);
          setAudioError(
            isBn
              ? 'অডিও স্ট্রিম লোড করা যায়নি। ইউটিউব লিংক দিয়ে শুনুন।'
              : 'Audio preview failed to load. Try the YouTube button.'
          );
        }}
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-2xl font-extrabold text-white">
            {isBn ? 'ফিচার্ড মিউজিক · OP ও ED থিম' : 'Featured Music · OP & ED Themes'}
          </h2>
          <p className="text-xs sm:text-sm text-[#9BA1AE] mt-0.5">
            {isBn
              ? `${animeTitle} — প্লে বাটনে ক্লিক করে ৩০ সেকেন্ডের অডিও প্রিভিউ শুনুন বা ইউটিউবে ফুল ট্র্যাক খুলুন।`
              : `Click any track to play a 30s audio preview right here, or open the full theme on YouTube.`}
          </p>
        </div>
        {loading && (
          <span className="inline-flex items-center gap-1.5 text-xs text-[#c084fc]">
            <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
            {isBn ? 'সাউন্ডট্র্যাক লোড হচ্ছে...' : 'Loading soundtracks...'}
          </span>
        )}
      </div>

      {audioError && (
        <div
          role="status"
          className="px-4 py-2.5 rounded-xl bg-amber-500/10 border border-amber-400/30 text-amber-200 text-xs flex items-center justify-between gap-3"
        >
          <span>{audioError}</span>
          <button
            type="button"
            onClick={() => setAudioError(null)}
            className="text-amber-200/80 hover:text-white shrink-0"
            aria-label="Dismiss music notice"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {activeTrack && (
        <div
          data-testid="music-mini-player"
          className="rounded-2xl bg-[#120d21]/95 border border-[#d946ef]/40 p-3.5 sm:p-4 backdrop-blur-xl shadow-[0_14px_40px_rgba(0,0,0,0.55)] space-y-3"
        >
          <div className="flex flex-wrap items-center gap-3">
            <div className="w-12 h-12 rounded-xl overflow-hidden bg-[#1e1536] border border-white/10 shrink-0 flex items-center justify-center">
              {activeTrack.artworkUrl || coverFallbackUrl ? (
                <img
                  src={activeTrack.artworkUrl || coverFallbackUrl}
                  alt={activeTrack.title}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              ) : (
                <Music className="w-5 h-5 text-[#c084fc]" />
              )}
            </div>

            <div className="flex-1 min-w-[140px]">
              <div className="flex items-center gap-2">
                <p className="text-sm font-bold text-white truncate">{activeTrack.title}</p>
                {isPlaying && (
                  <span className="text-[#f0abfc]">
                    <EqualizerBars active />
                  </span>
                )}
              </div>
              <p className="text-xs text-[#9BA1AE] truncate">
                {activeTrack.kind}
                {activeTrack.index} · {activeTrack.artist}
              </p>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => stepTrack(-1)}
                aria-label="Previous track"
                className="w-9 h-9 rounded-xl bg-white/[0.06] hover:bg-white/[0.14] text-white flex items-center justify-center transition-colors"
              >
                <SkipBack className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => void handleTrackToggle(activeTrack)}
                aria-label={isPlaying ? 'Pause active track' : 'Play active track'}
                className="w-10 h-10 rounded-xl soraka-btn-primary text-white flex items-center justify-center active:scale-95"
              >
                {isPlaying ? (
                  <Pause className="w-4 h-4 fill-current" />
                ) : (
                  <Play className="w-4 h-4 fill-current ml-0.5" />
                )}
              </button>
              <button
                type="button"
                onClick={() => stepTrack(1)}
                aria-label="Next track"
                className="w-9 h-9 rounded-xl bg-white/[0.06] hover:bg-white/[0.14] text-white flex items-center justify-center transition-colors"
              >
                <SkipForward className="w-4 h-4" />
              </button>
            </div>

            <div className="hidden sm:flex items-center gap-2 shrink-0 pl-2 border-l border-white/10">
              <button
                type="button"
                onClick={() => setMuted((m) => !m)}
                aria-label={muted ? 'Unmute audio' : 'Mute audio'}
                className="w-8 h-8 rounded-lg text-[#CBD0DA] hover:text-white flex items-center justify-center"
              >
                {muted || volume === 0 ? (
                  <VolumeX className="w-4 h-4" />
                ) : (
                  <Volume2 className="w-4 h-4" />
                )}
              </button>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={muted ? 0 : volume}
                onChange={(e) => {
                  const next = Number(e.target.value);
                  setVolume(next);
                  if (next > 0 && muted) setMuted(false);
                }}
                aria-label="Audio volume"
                className="w-20 accent-[#d946ef] cursor-pointer"
              />
            </div>

            <button
              type="button"
              onClick={handleCloseMiniPlayer}
              aria-label="Close audio player"
              className="w-8 h-8 rounded-lg text-[#9BA1AE] hover:text-white hover:bg-white/[0.08] flex items-center justify-center shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="flex items-center gap-2.5">
            <span className="text-[11px] font-mono-nums text-[#CBD0DA] w-9 text-right shrink-0">
              {formatTrackTime(currentTime)}
            </span>
            <input
              type="range"
              min={0}
              max={duration > 0 ? duration : 30}
              step={0.25}
              value={Math.min(currentTime, duration > 0 ? duration : 30)}
              onChange={(e) => {
                const next = Number(e.target.value);
                const audio = audioRef.current;
                if (audio && Number.isFinite(next)) {
                  audio.currentTime = next;
                  setCurrentTime(next);
                }
              }}
              aria-label="Seek track position"
              className="flex-1 h-1.5 accent-[#d946ef] cursor-pointer"
            />
            <span className="text-[11px] font-mono-nums text-[#9BA1AE] w-9 shrink-0">
              {formatTrackTime(duration > 0 ? duration : activeTrack.durationSec || 30)}
            </span>
          </div>
        </div>
      )}

      {tracks.length === 0 ? (
        <div className="bg-[#0e0b16] border border-[#a855f7]/20 rounded-2xl p-8 text-center text-sm text-[#9BA1AE]">
          {loading
            ? isBn
              ? 'ওপেনিং এবং এন্ডিং সাউন্ডট্র্যাক লোড হচ্ছে...'
              : 'Fetching opening and ending soundtracks...'
            : isBn
              ? 'এই টাইটেলের জন্য এখনো কোনো মিউজিক ট্র্যাক পাওয়া যায়নি।'
              : 'No opening or ending tracks indexed for this title yet.'}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="bg-[#0e0b16] border border-[#a855f7]/30 rounded-2xl p-4 sm:p-5 space-y-3 min-w-0">
            <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-[#f0abfc]">
              <Disc3 className="w-4 h-4 text-[#d946ef]" />
              <span>
                {isBn
                  ? `ওপেনিং থিম (${openingTracks.length})`
                  : `Opening Themes (${openingTracks.length})`}
              </span>
            </div>
            {openingTracks.length === 0 ? (
              <p className="text-xs text-[#9BA1AE]">
                {isBn ? 'কোনো ওপেনিং ট্র্যাক নেই।' : 'No opening tracks listed.'}
              </p>
            ) : (
              <div className="space-y-2.5">{openingTracks.map(renderTrackRow)}</div>
            )}
          </div>

          <div className="bg-[#0e0b16] border border-[#a855f7]/30 rounded-2xl p-4 sm:p-5 space-y-3 min-w-0">
            <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-[#c084fc]">
              <Music className="w-4 h-4 text-[#a855f7]" />
              <span>
                {isBn
                  ? `এন্ডিং থিম (${endingTracks.length})`
                  : `Ending Themes (${endingTracks.length})`}
              </span>
            </div>
            {endingTracks.length === 0 ? (
              <p className="text-xs text-[#9BA1AE]">
                {isBn ? 'কোনো এন্ডিং ট্র্যাক নেই।' : 'No ending tracks listed.'}
              </p>
            ) : (
              <div className="space-y-2.5">{endingTracks.map(renderTrackRow)}</div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
