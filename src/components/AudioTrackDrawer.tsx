import { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Captions,
  Check,
  Globe,
  Headphones,
  Loader2,
  Search,
  Sliders,
  Sparkles,
  Volume2,
  X,
} from 'lucide-react';
import {
  makeLiveDubAudioTrack,
  type AudioMixerPrefs,
  type AudioTrackOption,
} from '../utils/audioTrackEngine';
import {
  WORLD_TRANSLATE_LANGUAGES,
  searchTranslateLanguages,
} from '../utils/translateLanguages';

interface AudioTrackDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  episodeLabel: string;
  tracks: AudioTrackOption[];
  activeTrack: AudioTrackOption;
  preparingTrackId: string | null;
  audioError: string | null;
  dubCueCount: number;
  isDubSpeaking: boolean;
  subtitlesEnabled: boolean;
  activeSubtitleLabel: string | null;
  onOpenSubtitles?: () => void;
  mixerPrefs: AudioMixerPrefs;
  onUpdateMixerPrefs: (patch: Partial<AudioMixerPrefs>) => void;
  onSelectTrack: (track: AudioTrackOption) => void;
  containerMode?: 'fixed' | 'absolute';
}

export function AudioTrackDrawer({
  isOpen,
  onClose,
  title,
  episodeLabel,
  tracks,
  activeTrack,
  preparingTrackId,
  audioError,
  dubCueCount,
  isDubSpeaking,
  subtitlesEnabled,
  activeSubtitleLabel,
  onOpenSubtitles,
  mixerPrefs,
  onUpdateMixerPrefs,
  onSelectTrack,
  containerMode = 'fixed',
}: AudioTrackDrawerProps) {
  const [activeTab, setActiveTab] = useState<'tracks' | 'mixer'>('tracks');
  const [langSearch, setLangSearch] = useState('');
  const [showAllLangs, setShowAllLangs] = useState(false);

  const originalAndNativeTracks = useMemo(
    () => tracks.filter((t) => t.source !== 'live-dub'),
    [tracks]
  );

  const hasExternalDubTracks = useMemo(
    () =>
      originalAndNativeTracks.some(
        (t) => t.source === 'hls-native' || t.source === 'dub-mirror' || t.source === 'fan-dub'
      ),
    [originalAndNativeTracks]
  );

  const popularLiveDubTracks = useMemo(
    () => tracks.filter((t) => t.source === 'live-dub'),
    [tracks]
  );

  const matchedWorldLanguages = useMemo(() => {
    const q = langSearch.trim();
    return q ? searchTranslateLanguages(q) : WORLD_TRANSLATE_LANGUAGES;
  }, [langSearch]);

  if (!isOpen) return null;

  const drawerContent = (
    <div
      className={`${
        containerMode === 'absolute' ? 'absolute' : 'fixed'
      } inset-0 z-[95] flex justify-end bg-black/70 backdrop-blur-sm animate-fade-in`}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Audio Tracks and Multi-Language Dubbing"
        className="relative w-full max-w-md h-full bg-[#0b0814] border-l border-[#a855f7]/30 shadow-[0_0_60px_rgba(0,0,0,0.92)] flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-2 px-4 py-3.5 border-b border-[#a855f7]/20 bg-[#0e0a1a] shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-[#a855f7]/20 border border-[#a855f7]/40 flex items-center justify-center text-[#f0abfc] shrink-0">
              <Headphones className="w-4 h-4" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-white truncate">Audio Tracks &amp; Dubbing</h2>
              <p className="text-[11px] text-[#9BA1AE] truncate">
                {title} · {episodeLabel}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close audio tracks drawer"
            className="p-2 rounded-lg bg-[#171226] hover:bg-[#231b38] text-[#CBD0DA] hover:text-white border border-white/10 min-w-[34px] min-h-[34px] flex items-center justify-center shrink-0"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Mode Tabs */}
        <div className="grid grid-cols-2 gap-1.5 px-4 py-2.5 bg-[#0e0a1a]/60 border-b border-white/[0.06] shrink-0">
          <button
            type="button"
            onClick={() => setActiveTab('tracks')}
            className={`py-2 px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors ${
              activeTab === 'tracks'
                ? 'bg-[#a855f7]/25 text-[#f0abfc] border border-[#a855f7]/45'
                : 'bg-[#141022] text-[#9BA1AE] border border-white/[0.06] hover:text-white'
            }`}
          >
            <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Audio Tracks</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('mixer')}
            className={`py-2 px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors ${
              activeTab === 'mixer'
                ? 'bg-[#a855f7]/25 text-[#f0abfc] border border-[#a855f7]/45'
                : 'bg-[#141022] text-[#9BA1AE] border border-white/[0.06] hover:text-white'
            }`}
          >
            <Sliders className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Audio Mixer</span>
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto px-4 py-3.5 space-y-4">
          {/* Simultaneous Audio + Subtitle Pairing Card */}
          <div className="rounded-xl bg-[#161028] border border-[#a855f7]/35 p-3 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-bold uppercase tracking-wider text-[#f0abfc]">
                Simultaneous Audio + Subtitle Pairing
              </span>
              {activeTrack.source === 'live-dub' && (
                <span
                  className={`px-1.5 py-0.5 rounded text-[9px] font-bold uppercase ${
                    isDubSpeaking
                      ? 'bg-emerald-500/25 text-emerald-300'
                      : 'bg-[#a855f7]/25 text-[#e9d5ff]'
                  }`}
                >
                  {isDubSpeaking ? 'Speaking Now' : `${dubCueCount} Lines Ready`}
                </span>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="rounded-lg bg-[#0d0919] border border-[#a855f7]/30 px-2.5 py-2">
                <span className="block text-[10px] text-[#9BA1AE]">Active Audio</span>
                <span className="block text-xs font-bold text-white truncate mt-0.5">
                  {activeTrack.nativeLabel}
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenSubtitles?.();
                }}
                className="text-left rounded-lg bg-[#0d0919] hover:bg-[#19122b] border border-white/10 hover:border-[#a855f7]/40 px-2.5 py-2 transition-colors"
              >
                <span className="flex items-center gap-1 text-[10px] text-[#9BA1AE]">
                  <Captions className="w-3 h-3 text-[#d946ef]" aria-hidden="true" />
                  <span>Active Subtitle</span>
                </span>
                <span className="block text-xs font-bold text-white truncate mt-0.5">
                  {subtitlesEnabled && activeSubtitleLabel ? activeSubtitleLabel : 'Off / Pick CC'}
                </span>
              </button>
            </div>
            <p className="text-[11px] text-[#9BA1AE] leading-relaxed">
              Audio &amp; Subtitles run independently — pair Bangla, Hindi, or English Audio with any Subtitle language simultaneously.
            </p>
          </div>

          {audioError && (
            <div
              role="alert"
              className="rounded-xl bg-rose-500/10 border border-rose-500/30 px-3 py-2.5 text-xs text-rose-200"
            >
              {audioError}
            </div>
          )}

          {activeTab === 'tracks' ? (
            <>
              {/* Native / Original / Global Studio & Unofficial Fan-Dubs */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-[#9BA1AE]">
                    Original, Studio &amp; Unofficial Dubs
                  </p>
                  {!hasExternalDubTracks && (
                    <span className="text-[10px] text-[#c084fc]">Live Global Dubs Below</span>
                  )}
                </div>
                {originalAndNativeTracks.map((track) => {
                  const isSelected = activeTrack.id === track.id;
                  const isLoading = preparingTrackId === track.id;
                  const badgeTone =
                    track.originKind === 'unofficial' || track.source === 'fan-dub'
                      ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                      : track.originKind === 'multi'
                        ? 'bg-sky-500/20 text-sky-300 border border-sky-500/30'
                        : 'bg-emerald-500/20 text-emerald-300';
                  return (
                    <button
                      key={track.id}
                      type="button"
                      disabled={Boolean(preparingTrackId)}
                      onClick={() => onSelectTrack(track)}
                      className={`w-full text-left rounded-xl p-3 border transition-all flex items-start justify-between gap-2.5 ${
                        isSelected
                          ? 'bg-[#a855f7]/20 border-[#d946ef] shadow-[0_0_18px_rgba(168,85,247,0.2)]'
                          : 'bg-[#130e20] border-white/[0.08] hover:border-[#a855f7]/55 hover:bg-[#19122b]'
                      }`}
                    >
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-xs font-bold text-white">{track.nativeLabel}</span>
                          <span className={`px-1.5 py-0.5 rounded text-[9px] font-bold uppercase ${badgeTone}`}>
                            {track.badge}
                          </span>
                        </div>
                        <p className="text-[11px] text-[#9BA1AE]">{track.description}</p>
                      </div>
                      <div className="shrink-0 mt-0.5">
                        {isLoading ? (
                          <Loader2 className="w-4 h-4 text-[#d946ef] animate-spin" aria-hidden="true" />
                        ) : isSelected ? (
                          <span className="w-6 h-6 rounded-full bg-[#a855f7] text-white flex items-center justify-center">
                            <Check className="w-3.5 h-3.5" aria-hidden="true" />
                          </span>
                        ) : (
                          <span className="px-2 py-1 rounded-md bg-white/[0.06] text-[10px] font-semibold text-[#e9d5ff]">
                            Select
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Multi-Language Synced Audio Tracks (Always Visible & Ready) */}
              <div className="pt-2 border-t border-white/[0.07] space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <Sparkles className="w-3.5 h-3.5 text-[#d946ef] shrink-0" aria-hidden="true" />
                    <p className="text-[11px] font-bold uppercase tracking-wider text-[#f0abfc] truncate">
                      Multi-Language Audio Tracks
                    </p>
                  </div>
                  <span className="text-[10px] text-[#9BA1AE] shrink-0">100+ Languages</span>
                </div>

                {/* Search any language */}
                <div className="relative">
                  <Search
                    className="w-3.5 h-3.5 text-[#9BA1AE] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    type="text"
                    value={langSearch}
                    onFocus={() => setShowAllLangs(true)}
                    onChange={(e) => {
                      setLangSearch(e.target.value);
                      setShowAllLangs(true);
                    }}
                    placeholder="Search audio language (Bangla, Hindi, English...)"
                    aria-label="Search audio track language"
                    className="w-full pl-8 pr-8 py-2 rounded-lg bg-[#090612] border border-[#a855f7]/30 text-xs text-white placeholder-[#7d8294] focus:outline-none focus:border-[#d946ef]"
                  />
                  {langSearch && (
                    <button
                      type="button"
                      aria-label="Clear audio language search"
                      onClick={() => setLangSearch('')}
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-[#9BA1AE] hover:text-white p-0.5"
                    >
                      <X className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  )}
                </div>

                {/* Popular Grid when not searching */}
                {!langSearch.trim() && (
                  <div className="grid grid-cols-2 gap-2">
                    {popularLiveDubTracks.map((track) => {
                      const isSelected = activeTrack.id === track.id;
                      const isLoading = preparingTrackId === track.id;
                      return (
                        <button
                          key={track.id}
                          type="button"
                          disabled={Boolean(preparingTrackId)}
                          onClick={() => onSelectTrack(track)}
                          className={`text-left rounded-xl px-3 py-2.5 border transition-all flex items-center justify-between gap-2 min-h-[46px] ${
                            isSelected
                              ? 'bg-[#a855f7]/25 border-[#d946ef] text-white shadow-[0_0_16px_rgba(168,85,247,0.22)]'
                              : 'bg-[#130e20] border-white/[0.08] hover:border-[#a855f7]/55 hover:bg-[#19122b] text-[#E5E7EB]'
                          }`}
                        >
                          <div className="min-w-0">
                            <span className="block text-xs font-bold text-white truncate">
                              {track.nativeLabel}
                            </span>
                            <span className="block text-[10px] text-[#9BA1AE] truncate">
                              {track.label.replace(' Audio Track', '')}
                            </span>
                          </div>
                          {isLoading ? (
                            <Loader2 className="w-3.5 h-3.5 text-[#d946ef] animate-spin shrink-0" />
                          ) : isSelected ? (
                            <Check className="w-4 h-4 text-[#f0abfc] shrink-0" />
                          ) : (
                            <span className="text-[9px] font-mono uppercase text-[#c084fc] shrink-0">
                              {track.languageCode}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}

                {!langSearch.trim() && (
                  <button
                    type="button"
                    onClick={() => setShowAllLangs((v) => !v)}
                    className="w-full py-2 rounded-lg text-xs font-semibold bg-white/[0.05] hover:bg-white/[0.1] text-[#e9d5ff] border border-white/10 flex items-center justify-center gap-1.5 transition-colors"
                  >
                    <Globe className="w-3.5 h-3.5 text-[#d946ef]" aria-hidden="true" />
                    <span>
                      {showAllLangs
                        ? 'Hide All Languages'
                        : `Browse All ${WORLD_TRANSLATE_LANGUAGES.length}+ Languages`}
                    </span>
                  </button>
                )}

                {(showAllLangs || langSearch.trim().length > 0) && (
                  <div
                    role="listbox"
                    aria-label="All world audio track languages"
                    className="max-h-56 overflow-y-auto rounded-lg bg-[#0b0716] border border-white/10 divide-y divide-white/[0.05]"
                  >
                    {matchedWorldLanguages.slice(0, 60).map((lang) => {
                      const track = makeLiveDubAudioTrack(lang.code);
                      const isSelected = activeTrack.id === track.id;
                      const isLoading = preparingTrackId === track.id;
                      return (
                        <button
                          key={lang.code}
                          type="button"
                          role="option"
                          aria-selected={isSelected}
                          disabled={Boolean(preparingTrackId)}
                          onClick={() => {
                            onSelectTrack(track);
                            setLangSearch('');
                            setShowAllLangs(false);
                          }}
                          className={`w-full px-3 py-2 text-left hover:bg-[#a855f7]/20 disabled:opacity-50 flex items-center justify-between gap-2 transition-colors ${
                            isSelected ? 'bg-[#a855f7]/20' : ''
                          }`}
                        >
                          <div className="min-w-0">
                            <span className="text-xs font-semibold text-white">
                              {lang.nativeName}
                            </span>
                            <span className="text-[11px] text-[#9BA1AE] ml-1.5">{lang.name}</span>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            {isLoading ? (
                              <Loader2 className="w-3.5 h-3.5 text-[#d946ef] animate-spin" />
                            ) : isSelected ? (
                              <Check className="w-3.5 h-3.5 text-emerald-300" />
                            ) : (
                              <span className="px-1.5 py-0.5 rounded bg-white/5 text-[10px] font-mono text-[#c084fc] uppercase">
                                {lang.code}
                              </span>
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </>
          ) : (
            /* Audio Mixer Tab */
            <div className="space-y-4">
              <div className="rounded-xl bg-[#130e20] border border-white/[0.08] p-3.5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <span className="block text-xs font-bold text-white">
                      Smart BGM Auto-Ducking
                    </span>
                    <span className="block text-[11px] text-[#9BA1AE]">
                      Gently lowers original anime sound while dubbed dialogue speaks, keeping OST &amp; SFX clear.
                    </span>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={mixerPrefs.autoDuck}
                    onClick={() => onUpdateMixerPrefs({ autoDuck: !mixerPrefs.autoDuck })}
                    className={`px-3 py-1.5 rounded-lg text-[11px] font-bold border shrink-0 transition-colors ${
                      mixerPrefs.autoDuck
                        ? 'bg-[#a855f7] text-white border-[#c084fc]'
                        : 'bg-[#1b142e] text-[#9BA1AE] border-white/10'
                    }`}
                  >
                    {mixerPrefs.autoDuck ? 'ON' : 'OFF'}
                  </button>
                </div>
              </div>

              <div className="rounded-xl bg-[#130e20] border border-white/[0.08] p-3.5 space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-white">Dub Voice Volume</span>
                  <span className="font-mono-nums font-bold text-[#f0abfc]">
                    {Math.round(mixerPrefs.dubVolume * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0.2}
                  max={1}
                  step={0.05}
                  value={mixerPrefs.dubVolume}
                  onChange={(e) => onUpdateMixerPrefs({ dubVolume: Number(e.target.value) })}
                  aria-label="Dub voice volume"
                  className="w-full accent-[#d946ef] cursor-pointer"
                />
              </div>

              <div className="rounded-xl bg-[#130e20] border border-white/[0.08] p-3.5 space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-white">Original Anime BGM Level (During Speech)</span>
                  <span className="font-mono-nums font-bold text-[#f0abfc]">
                    {Math.round(mixerPrefs.originalDuckLevel * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={0.8}
                  step={0.05}
                  value={mixerPrefs.originalDuckLevel}
                  onChange={(e) => onUpdateMixerPrefs({ originalDuckLevel: Number(e.target.value) })}
                  aria-label="Original anime background audio level during dubbing"
                  className="w-full accent-[#a855f7] cursor-pointer"
                />
                <p className="text-[10px] text-[#9BA1AE]">
                  0% = Mute original voice while dubbing · 22% = Recommended cinema voice-over mix
                </p>
              </div>

              <div className="rounded-xl bg-[#130e20] border border-white/[0.08] p-3.5 space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-white">Dub Voice Pacing</span>
                  <span className="font-mono-nums font-bold text-[#f0abfc]">
                    {mixerPrefs.voiceSpeedBoost.toFixed(2)}x
                  </span>
                </div>
                <div className="grid grid-cols-4 gap-1.5">
                  {[0.95, 1.0, 1.05, 1.15].map((speed) => (
                    <button
                      key={speed}
                      type="button"
                      onClick={() => onUpdateMixerPrefs({ voiceSpeedBoost: speed })}
                      className={`py-2 rounded-lg text-xs font-semibold border transition-colors ${
                        Math.abs(mixerPrefs.voiceSpeedBoost - speed) < 0.02
                          ? 'bg-[#a855f7] text-white border-[#c084fc]'
                          : 'bg-[#1b142e] text-[#CBD0DA] border-white/10 hover:text-white'
                      }`}
                    >
                      {speed.toFixed(2)}x
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );

  if (containerMode === 'fixed' && typeof document !== 'undefined') {
    return createPortal(drawerContent, document.body);
  }
  return drawerContent;
}
