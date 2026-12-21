import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Captions,
  Check,
  Clock,
  Download,
  Globe,
  Languages,
  Loader2,
  Palette,
  RotateCcw,
  Search,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import {
  SUBTITLE_FPS_PRESETS,
  parseSrtOrVttSubtitles,
  serializeCuesToSrt,
  type OnlineSubtitleTrack,
  type SubtitleCue,
  type SubtitleStylePrefs,
  type SubtitleSyncDiagnostic,
} from '../utils/subtitleEngine';
import {
  POPULAR_TRANSLATE_LANGUAGES,
  WORLD_TRANSLATE_LANGUAGES,
  findTranslateLanguage,
  searchTranslateLanguages,
} from '../utils/translateLanguages';

export interface AvailableSubtitleLang {
  code: string;
  label: string;
  native: string;
  count: number;
}

interface SubtitleDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  defaultTitle: string;
  defaultSeason: number;
  defaultEpisode: number;
  mediaType: string;
  subtitlesEnabled: boolean;
  onToggleEnabled: (enabled: boolean) => void;
  tracks: OnlineSubtitleTrack[];
  availableLanguages: AvailableSubtitleLang[];
  resolvedTitle: string;
  searching: boolean;
  searchError: string | null;
  activeTrack: OnlineSubtitleTrack | null;
  activeCues: SubtitleCue[];
  loadingTrackId: string | null;
  translatingLang: string | null;
  offsetSeconds: number;
  onOffsetChange: (nextOffset: number) => void;
  speedFactor?: number;
  onSpeedFactorChange?: (nextSpeed: number) => void;
  syncDiagnostic?: SubtitleSyncDiagnostic | null;
  onTryNextTrack?: () => void;
  isIframeMode?: boolean;
  iframeClockSec?: number;
  iframeClockRunning?: boolean;
  onToggleIframeClock?: () => void;
  onResetIframeClock?: (seconds?: number) => void;
  prefs: SubtitleStylePrefs;
  onUpdatePrefs: (patch: Partial<SubtitleStylePrefs>) => void;
  onSearch: (query: string, season: number, episode: number) => void;
  onSelectTrack: (track: OnlineSubtitleTrack) => void;
  onTranslateActive: (targetLang: string) => void;
  onRestoreOriginal?: () => void;
  hasOriginalTrack?: boolean;
  onUploadLocalFile: (fileName: string, cues: SubtitleCue[]) => void;
  containerMode?: 'fixed' | 'absolute';
}

export function SubtitleDrawer({
  isOpen,
  onClose,
  defaultTitle,
  defaultSeason,
  defaultEpisode,
  mediaType,
  subtitlesEnabled,
  onToggleEnabled,
  tracks,
  availableLanguages,
  resolvedTitle,
  searching,
  searchError,
  activeTrack,
  activeCues,
  loadingTrackId,
  translatingLang,
  offsetSeconds,
  onOffsetChange,
  speedFactor = 1.0,
  onSpeedFactorChange,
  syncDiagnostic,
  onTryNextTrack,
  isIframeMode = false,
  iframeClockSec = 0,
  iframeClockRunning = false,
  onToggleIframeClock,
  onResetIframeClock,
  prefs,
  onUpdatePrefs,
  onSearch,
  onSelectTrack,
  onTranslateActive,
  onRestoreOriginal,
  hasOriginalTrack = false,
  onUploadLocalFile,
  containerMode = 'fixed',
}: SubtitleDrawerProps) {
  const [queryInput, setQueryInput] = useState(defaultTitle);
  const [seasonInput, setSeasonInput] = useState(String(defaultSeason));
  const [episodeInput, setEpisodeInput] = useState(String(defaultEpisode));
  const [selectedLangFilter, setSelectedLangFilter] = useState<string>('all');
  const [translateSearch, setTranslateSearch] = useState('');
  const [showAllTranslateLangs, setShowAllTranslateLangs] = useState(false);
  const [activeTab, setActiveTab] = useState<'tracks' | 'style'>('tracks');
  const [uploadError, setUploadError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setQueryInput(defaultTitle);
    setSeasonInput(String(defaultSeason));
    setEpisodeInput(String(defaultEpisode));
    setSelectedLangFilter('all');
  }, [defaultTitle, defaultSeason, defaultEpisode]);

  const filteredTracks = useMemo(() => {
    if (selectedLangFilter === 'all') return tracks;
    return tracks.filter((t) => t.languageCode === selectedLangFilter);
  }, [tracks, selectedLangFilter]);

  const matchedTranslateLanguages = useMemo(() => {
    const q = translateSearch.trim();
    return q ? searchTranslateLanguages(q) : WORLD_TRANSLATE_LANGUAGES;
  }, [translateSearch]);

  const quickTranslateLanguages = useMemo(() => {
    const activeCode = (activeTrack?.languageCode || '').toLowerCase();
    return POPULAR_TRANSLATE_LANGUAGES.filter((l) => l.code.toLowerCase() !== activeCode).slice(0, 6);
  }, [activeTrack?.languageCode]);

  const activeTranslatingOption = translatingLang ? findTranslateLanguage(translatingLang) : null;

  if (!isOpen) return null;

  const isMovie = mediaType.toLowerCase() === 'movie';

  const handleManualSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedQ = queryInput.trim() || defaultTitle;
    const parsedSeason = Math.max(1, Math.min(30, Number(seasonInput) || 1));
    const parsedEpisode = Math.max(1, Math.min(5000, Number(episodeInput) || 1));
    setSelectedLangFilter('all');
    onSearch(cleanedQ, parsedSeason, parsedEpisode);
  };

  const handleFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setUploadError(null);
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 6 * 1024 * 1024) {
      setUploadError('Subtitle file is too large (max 6 MB).');
      return;
    }
    try {
      const text = await file.text();
      const cues = parseSrtOrVttSubtitles(text);
      if (cues.length === 0) {
        setUploadError('No valid timed cues found in this file (.srt, .vtt, or .ass required).');
        return;
      }
      onUploadLocalFile(file.name, cues);
    } catch {
      setUploadError('Could not read the selected subtitle file.');
    }
  };

  const handleDownloadActiveSrt = () => {
    if (activeCues.length === 0) return;
    const srtText = serializeCuesToSrt(activeCues, offsetSeconds, speedFactor);
    const blob = new Blob([srtText], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const safeBase = (activeTrack?.title || defaultTitle || 'soraka-subtitle')
      .replace(/[^\w\s.-]+/g, '')
      .trim()
      .slice(0, 64);
    a.href = url;
    a.download = `${safeBase || 'subtitle'}-${activeTrack?.languageCode || 'sub'}.srt`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const formattedOffset = `${offsetSeconds > 0 ? '+' : ''}${offsetSeconds.toFixed(1)}s`;

  const drawerContent = (
    <div
      className={`${containerMode === 'absolute' ? 'absolute' : 'fixed'} inset-0 z-[95] flex justify-end bg-black/70 backdrop-blur-sm animate-fade-in`}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Online Subtitles and CC Settings"
        className="relative w-full max-w-md h-full bg-[#0b0814] border-l border-[#a855f7]/30 shadow-[0_0_60px_rgba(0,0,0,0.92)] flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-2 px-4 py-3.5 border-b border-[#a855f7]/20 bg-[#0e0a1a] shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-[#a855f7]/20 border border-[#a855f7]/40 flex items-center justify-center text-[#f0abfc] shrink-0">
              <Captions className="w-4 h-4" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-white truncate">Online Subtitles (CC)</h2>
              <p className="text-[11px] text-[#9BA1AE] truncate">
                {resolvedTitle || defaultTitle}
                {!isMovie ? ` · S${seasonInput || defaultSeason} E${episodeInput || defaultEpisode}` : ' · Movie'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onToggleEnabled(!subtitlesEnabled)}
              aria-pressed={subtitlesEnabled}
              className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold border transition-colors min-h-[34px] ${
                subtitlesEnabled
                  ? 'bg-[#a855f7] text-white border-[#c084fc]'
                  : 'bg-[#171226] text-[#9BA1AE] border-white/10 hover:text-white'
              }`}
            >
              {subtitlesEnabled ? 'CC ON' : 'CC OFF'}
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close subtitles drawer"
              className="p-2 rounded-lg bg-[#171226] hover:bg-[#231b38] text-[#CBD0DA] hover:text-white border border-white/10 min-w-[34px] min-h-[34px] flex items-center justify-center"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Mode Switcher Tabs */}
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
            <Globe className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Online Tracks ({tracks.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('style')}
            className={`py-2 px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors ${
              activeTab === 'style'
                ? 'bg-[#a855f7]/25 text-[#f0abfc] border border-[#a855f7]/45'
                : 'bg-[#141022] text-[#9BA1AE] border border-white/[0.06] hover:text-white'
            }`}
          >
            <Palette className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Sync & Appearance</span>
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto px-4 py-3.5 space-y-4">
          {/* Active Track Summary + 1-Click Translate */}
          {activeTrack && activeCues.length > 0 && (
            <div className="rounded-xl bg-[#161028] border border-[#a855f7]/35 p-3 space-y-2.5">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="px-1.5 py-0.5 rounded bg-[#a855f7]/30 text-[#f0abfc] text-[10px] font-bold">
                      ACTIVE · {activeTrack.languageNative}
                    </span>
                    {activeTrack.isTranslated && (
                      <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 text-[10px] font-semibold">
                        Translated from Human Sub
                      </span>
                    )}
                    <span className="text-[10px] text-[#9BA1AE] font-mono-nums">
                      {activeCues.length} lines
                    </span>
                  </div>
                  <p className="text-xs font-semibold text-white truncate mt-1">
                    {activeTrack.title}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleDownloadActiveSrt}
                  title="Download active subtitle as .srt"
                  className="p-2 rounded-lg bg-white/5 hover:bg-white/15 text-[#e9d5ff] border border-white/10 shrink-0"
                  aria-label="Download active subtitle file"
                >
                  <Download className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>

              {/* Translate Active Subtitle to ANY World Language (100+ Languages) */}
              <div className="pt-2.5 border-t border-white/[0.07] space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[11px] text-[#CBD0DA] flex items-center gap-1.5 font-semibold">
                    <Languages className="w-3.5 h-3.5 text-[#d946ef]" aria-hidden="true" />
                    <span>Translate to Any Language ({WORLD_TRANSLATE_LANGUAGES.length}+)</span>
                  </p>
                  {activeTrack.isTranslated && hasOriginalTrack && onRestoreOriginal && (
                    <button
                      type="button"
                      disabled={Boolean(translatingLang)}
                      onClick={onRestoreOriginal}
                      className="px-2 py-1 rounded-md text-[10px] font-semibold bg-white/5 hover:bg-white/15 text-[#cbd5e1] border border-white/10 flex items-center gap-1"
                    >
                      <RotateCcw className="w-2.5 h-2.5" aria-hidden="true" />
                      <span>Original</span>
                    </button>
                  )}
                </div>

                {/* Search Box for Any Language on Earth */}
                <div className="relative">
                  <Search
                    className="w-3.5 h-3.5 text-[#9BA1AE] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    type="text"
                    value={translateSearch}
                    onFocus={() => setShowAllTranslateLangs(true)}
                    onChange={(e) => {
                      setTranslateSearch(e.target.value);
                      setShowAllTranslateLangs(true);
                    }}
                    placeholder="Search language (Bangla, English, Hindi, Arabic, French...)"
                    aria-label="Search target subtitle translation language"
                    className="w-full pl-8 pr-8 py-2 rounded-lg bg-[#090612] border border-[#a855f7]/30 text-xs text-white placeholder-[#7d8294] focus:outline-none focus:border-[#d946ef]"
                  />
                  {translateSearch && (
                    <button
                      type="button"
                      aria-label="Clear language search"
                      onClick={() => setTranslateSearch('')}
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-[#9BA1AE] hover:text-white p-0.5"
                    >
                      <X className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  )}
                </div>

                {translatingLang && activeTranslatingOption && (
                  <div className="flex items-center gap-2 px-2.5 py-2 rounded-lg bg-[#a855f7]/20 border border-[#d946ef]/40 text-[11px] font-semibold text-[#f5d0fe]">
                    <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" aria-hidden="true" />
                    <span>
                      Translating {activeCues.length} lines to {activeTranslatingOption.nativeName} ({activeTranslatingOption.name})...
                    </span>
                  </div>
                )}

                {/* Popular Quick Chips */}
                {!translateSearch.trim() && (
                  <div className="flex flex-wrap gap-1.5">
                    {quickTranslateLanguages.map((opt) => {
                      const busy = translatingLang === opt.code;
                      return (
                        <button
                          key={opt.code}
                          type="button"
                          disabled={Boolean(translatingLang)}
                          onClick={() => {
                            onTranslateActive(opt.code);
                            setShowAllTranslateLangs(false);
                          }}
                          className="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-[#22183b] hover:bg-[#312255] text-[#f0abfc] border border-[#a855f7]/35 disabled:opacity-50 flex items-center gap-1 transition-colors"
                        >
                          {busy ? (
                            <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />
                          ) : (
                            <Sparkles className="w-3 h-3 text-[#d946ef]" aria-hidden="true" />
                          )}
                          <span>{opt.nativeName}</span>
                        </button>
                      );
                    })}
                    <button
                      type="button"
                      onClick={() => setShowAllTranslateLangs((v) => !v)}
                      className="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-white/[0.06] hover:bg-white/[0.12] text-[#cbd5e1] border border-white/10 transition-colors"
                    >
                      {showAllTranslateLangs ? 'Hide List' : `All ${WORLD_TRANSLATE_LANGUAGES.length}+ Languages`}
                    </button>
                  </div>
                )}

                {/* Searchable Full World Language Picker */}
                {(showAllTranslateLangs || translateSearch.trim().length > 0) && (
                  <div
                    role="listbox"
                    aria-label="World subtitle translation languages"
                    className="max-h-48 overflow-y-auto rounded-lg bg-[#0b0716] border border-white/10 divide-y divide-white/[0.05]"
                  >
                    {matchedTranslateLanguages.length === 0 ? (
                      <p className="px-3 py-3 text-[11px] text-[#9BA1AE] text-center">
                        No language matched &ldquo;{translateSearch}&rdquo;. Try English, Bangla, French, or ISO code like &ldquo;es&rdquo;.
                      </p>
                    ) : (
                      matchedTranslateLanguages.slice(0, 60).map((lang) => {
                        const busy = translatingLang === lang.code;
                        const isCurrent =
                          (activeTrack?.languageCode || '').toLowerCase() === lang.code.toLowerCase();
                        return (
                          <button
                            key={lang.code}
                            type="button"
                            role="option"
                            aria-selected={isCurrent}
                            disabled={Boolean(translatingLang)}
                            onClick={() => {
                              onTranslateActive(lang.code);
                              setTranslateSearch('');
                              setShowAllTranslateLangs(false);
                            }}
                            className={`w-full px-3 py-2 text-left hover:bg-[#a855f7]/20 disabled:opacity-50 flex items-center justify-between gap-2 transition-colors ${
                              isCurrent ? 'bg-[#a855f7]/15' : ''
                            }`}
                          >
                            <div className="min-w-0">
                              <span className="text-xs font-semibold text-white">{lang.nativeName}</span>
                              <span className="text-[11px] text-[#9BA1AE] ml-1.5">{lang.name}</span>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              {isCurrent && (
                                <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 text-[9px] font-bold uppercase">
                                  Active
                                </span>
                              )}
                              <span className="px-1.5 py-0.5 rounded bg-white/5 text-[10px] font-mono text-[#c084fc] uppercase">
                                {busy ? '...' : lang.code}
                              </span>
                            </div>
                          </button>
                        );
                      })
                    )}
                  </div>
                )}
              </div>
            </div>
          )}

          {activeTab === 'tracks' ? (
            <>
              {/* Manual Search Bar */}
              <form
                onSubmit={handleManualSearchSubmit}
                className="rounded-xl bg-[#130e20] border border-white/[0.08] p-3 space-y-2.5"
              >
                <label className="block text-[11px] font-semibold text-[#CBD0DA]">
                  Search Online Community Subtitles
                </label>
                <div className="flex items-center gap-1.5">
                  <div className="relative flex-1 min-w-0">
                    <Search
                      className="w-3.5 h-3.5 text-[#9BA1AE] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                      aria-hidden="true"
                    />
                    <input
                      type="text"
                      value={queryInput}
                      onChange={(e) => setQueryInput(e.target.value)}
                      placeholder="Anime or movie title..."
                      aria-label="Subtitle search title"
                      className="w-full pl-8 pr-2.5 py-2 rounded-lg bg-[#090612] border border-white/10 text-xs text-white placeholder-[#6f7485] focus:outline-none focus:border-[#a855f7]"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={searching}
                    className="soraka-btn-primary px-3 py-2 rounded-lg text-xs font-bold text-white shrink-0 min-h-[34px] disabled:opacity-60"
                  >
                    {searching ? '...' : 'Search'}
                  </button>
                </div>

                {!isMovie && (
                  <div className="grid grid-cols-2 gap-2">
                    <label className="flex items-center gap-2 bg-[#090612] border border-white/10 rounded-lg px-2.5 py-1.5 text-[11px] text-[#9BA1AE]">
                      <span className="shrink-0">Season</span>
                      <input
                        type="number"
                        min={1}
                        max={30}
                        value={seasonInput}
                        onChange={(e) => setSeasonInput(e.target.value)}
                        aria-label="Season number"
                        className="w-full bg-transparent text-white font-mono-nums font-semibold text-right focus:outline-none"
                      />
                    </label>
                    <label className="flex items-center gap-2 bg-[#090612] border border-white/10 rounded-lg px-2.5 py-1.5 text-[11px] text-[#9BA1AE]">
                      <span className="shrink-0">Episode</span>
                      <input
                        type="number"
                        min={1}
                        max={5000}
                        value={episodeInput}
                        onChange={(e) => setEpisodeInput(e.target.value)}
                        aria-label="Episode number"
                        className="w-full bg-transparent text-white font-mono-nums font-semibold text-right focus:outline-none"
                      />
                    </label>
                  </div>
                )}
              </form>

              {/* Language Filter Chips */}
              {availableLanguages.length > 0 && (
                <div className="space-y-1.5">
                  <p className="text-[11px] font-semibold text-[#9BA1AE]">
                    Available Languages ({availableLanguages.length})
                  </p>
                  <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
                    <button
                      type="button"
                      onClick={() => setSelectedLangFilter('all')}
                      className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold whitespace-nowrap shrink-0 border transition-colors ${
                        selectedLangFilter === 'all'
                          ? 'bg-[#a855f7] text-white border-[#c084fc]'
                          : 'bg-[#141022] text-[#CBD0DA] border-white/10 hover:border-[#a855f7]/50'
                      }`}
                    >
                      All ({tracks.length})
                    </button>
                    {availableLanguages.map((lang) => {
                      const active = selectedLangFilter === lang.code;
                      return (
                        <button
                          key={lang.code}
                          type="button"
                          onClick={() => setSelectedLangFilter(lang.code)}
                          className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold whitespace-nowrap shrink-0 border transition-colors ${
                            active
                              ? 'bg-[#a855f7] text-white border-[#c084fc]'
                              : 'bg-[#141022] text-[#CBD0DA] border-white/10 hover:border-[#a855f7]/50'
                          }`}
                        >
                          {lang.native !== lang.label
                            ? `${lang.native} · ${lang.label}`
                            : lang.label}{' '}
                          ({lang.count})
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Search Error */}
              {searchError && (
                <div
                  role="alert"
                  className="rounded-xl bg-rose-500/10 border border-rose-500/30 px-3 py-2.5 text-xs text-rose-200"
                >
                  {searchError}
                </div>
              )}

              {/* Track List */}
              {searching ? (
                <div className="py-10 flex flex-col items-center justify-center gap-2.5 text-center">
                  <Loader2 className="w-7 h-7 text-[#d946ef] animate-spin" aria-hidden="true" />
                  <p className="text-xs font-semibold text-white">
                    Searching online human-made subtitles...
                  </p>
                  <p className="text-[11px] text-[#9BA1AE]">
                    Checking Bangla, English, Hindi & global fansub databases
                  </p>
                </div>
              ) : filteredTracks.length === 0 ? (
                <div className="rounded-xl bg-[#130e20] border border-white/[0.08] p-5 text-center space-y-2.5">
                  <p className="text-xs font-bold text-white">
                    No online subtitle matched this exact query yet
                  </p>
                  <p className="text-[11px] text-[#9BA1AE] leading-relaxed">
                    Try searching with the English or shorter title above, adjust Season/Episode (e.g., Season 1 absolute episode number), or load a local .srt/.ass file below.
                  </p>
                </div>
              ) : (
                <div className="space-y-2">
                  {filteredTracks.map((track) => {
                    const isSelected = activeTrack?.id === track.id && subtitlesEnabled;
                    const isLoading = loadingTrackId === track.id;
                    return (
                      <button
                        key={track.id}
                        type="button"
                        disabled={Boolean(loadingTrackId)}
                        onClick={() => onSelectTrack(track)}
                        className={`w-full text-left rounded-xl p-3 border transition-all flex items-start justify-between gap-2.5 ${
                          isSelected
                            ? 'bg-[#a855f7]/20 border-[#d946ef] shadow-[0_0_20px_rgba(168,85,247,0.2)]'
                            : 'bg-[#130e20] border-white/[0.08] hover:border-[#a855f7]/55 hover:bg-[#19122b]'
                        }`}
                      >
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-xs font-bold text-white">
                              {track.languageNative}
                              {track.languageNative !== track.languageLabel
                                ? ` (${track.languageLabel})`
                                : ''}
                            </span>
                            {track.isBestMatch && (
                              <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 text-[9px] font-bold uppercase tracking-wide">
                                Best Match
                              </span>
                            )}
                            <span className="px-1.5 py-0.5 rounded bg-white/[0.06] text-[#9BA1AE] text-[9px] font-mono uppercase">
                              {track.format}
                            </span>
                          </div>
                          <p className="text-[11px] text-[#CBD0DA] truncate">{track.title}</p>
                          <p className="text-[10px] text-[#7f8699]">
                            {track.source}
                            {track.season && track.episode
                              ? ` · S${track.season}E${track.episode}`
                              : ''}
                          </p>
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
                              Load
                            </span>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Upload Local Subtitle File */}
              <div className="rounded-xl bg-[#130e20] border border-dashed border-[#a855f7]/35 p-3.5 space-y-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".srt,.vtt,.ass,.ssa,text/plain"
                  onChange={handleFileSelected}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="w-full py-2.5 px-3 rounded-lg bg-[#1d1533] hover:bg-[#281d45] text-xs font-semibold text-[#e9d5ff] border border-[#a855f7]/30 flex items-center justify-center gap-2 transition-colors"
                >
                  <Upload className="w-3.5 h-3.5 text-[#d946ef]" aria-hidden="true" />
                  <span>Load Local .SRT / .VTT / .ASS File</span>
                </button>
                {uploadError && (
                  <p className="text-[11px] text-rose-300 text-center">{uploadError}</p>
                )}
              </div>
            </>
          ) : (
            /* Sync & Appearance Tab */
            <div className="space-y-4">
              {/* Automatic Sync Diagnostic Banner */}
              {syncDiagnostic && syncDiagnostic.status !== 'ok' && (
                <div
                  role="alert"
                  className="rounded-xl bg-amber-500/10 border border-amber-400/40 p-3 space-y-2 text-xs text-amber-100"
                >
                  <p className="font-semibold leading-relaxed">{syncDiagnostic.message}</p>
                  <div className="flex flex-wrap gap-2">
                    {syncDiagnostic.suggestedSpeedFactor && onSpeedFactorChange && (
                      <button
                        type="button"
                        onClick={() => onSpeedFactorChange(syncDiagnostic.suggestedSpeedFactor!)}
                        className="px-2.5 py-1.5 rounded-lg bg-amber-500 text-black font-bold text-[11px] hover:bg-amber-400"
                      >
                        Auto-Fit FPS
                      </button>
                    )}
                    {onTryNextTrack && (
                      <button
                        type="button"
                        onClick={onTryNextTrack}
                        className="px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white font-semibold text-[11px]"
                      >
                        Try Next Subtitle
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* Timing Sync */}
              <div className="rounded-xl bg-[#130e20] border border-white/[0.08] p-3.5 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-white flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-[#d946ef]" aria-hidden="true" />
                    <span>Subtitle Timing Sync</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      onOffsetChange(0);
                      onSpeedFactorChange?.(1.0);
                    }}
                    className="text-[11px] font-mono-nums font-bold px-2 py-0.5 rounded bg-[#a855f7]/20 text-[#f0abfc] hover:bg-[#a855f7]/35"
                    title="Click to reset timing offset & FPS speed"
                  >
                    {formattedOffset}
                    {Math.abs(speedFactor - 1.0) > 0.002 ? ` · ${speedFactor.toFixed(3)}×` : ''}
                    {offsetSeconds !== 0 || Math.abs(speedFactor - 1.0) > 0.002 ? ' · Reset' : ''}
                  </button>
                </div>
                <p className="text-[11px] text-[#9BA1AE]">
                  Tap negative (-) if subtitles appear late after voice, or positive (+) if they appear too early. Saved automatically for this series.
                </p>
                <div className="grid grid-cols-6 gap-1.5">
                  {[-5.0, -2.0, -0.5, 0.5, 2.0, 5.0].map((delta) => (
                    <button
                      key={delta}
                      type="button"
                      onClick={() =>
                        onOffsetChange(Math.round((offsetSeconds + delta) * 10) / 10)
                      }
                      className="py-2 rounded-lg bg-[#1b142e] hover:bg-[#2a1f47] text-[11px] font-mono-nums font-semibold text-white border border-white/10"
                    >
                      {delta > 0 ? `+${delta}s` : `${delta}s`}
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-4 gap-1.5">
                  {[-0.2, -0.1, 0.1, 0.2].map((delta) => (
                    <button
                      key={delta}
                      type="button"
                      onClick={() =>
                        onOffsetChange(Math.round((offsetSeconds + delta) * 10) / 10)
                      }
                      className="py-1.5 rounded-lg bg-[#161026] hover:bg-[#241a3d] text-[11px] font-mono-nums text-[#CBD0DA] border border-white/[0.06]"
                    >
                      {delta > 0 ? `+${delta}s` : `${delta}s`}
                    </button>
                  ))}
                </div>

                {/* FPS Drift Correction */}
                {onSpeedFactorChange && (
                  <div className="pt-2 border-t border-white/[0.06] space-y-1.5">
                    <span className="block text-[11px] font-semibold text-[#e9d5ff]">
                      FPS / Speed Drift Fix (if sync drifts over time)
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {SUBTITLE_FPS_PRESETS.map((preset) => {
                        const active = Math.abs(speedFactor - preset.speedFactor) < 0.002;
                        return (
                          <button
                            key={preset.id}
                            type="button"
                            onClick={() => onSpeedFactorChange(preset.speedFactor)}
                            className={`px-2 py-1 rounded-lg text-[10px] font-semibold border transition-colors ${
                              active
                                ? 'bg-[#a855f7] text-white border-[#c084fc]'
                                : 'bg-[#1b142e] text-[#CBD0DA] border-white/10 hover:text-white'
                            }`}
                          >
                            {preset.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Manual Clock Control for Embed/Iframe Players */}
                {isIframeMode && onToggleIframeClock && (
                  <div className="pt-2 border-t border-white/[0.06] space-y-2">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-semibold text-[#e9d5ff]">Embed Mirror Clock</span>
                      <span className="font-mono-nums text-[#f0abfc]">
                        {Math.floor(iframeClockSec / 60)}:{String(Math.floor(iframeClockSec % 60)).padStart(2, '0')}
                        {iframeClockRunning ? ' · Running' : ' · Paused'}
                      </span>
                    </div>
                    <p className="text-[10px] text-[#9BA1AE]">
                      Embed players hide their internal playback time. Pause/Sync when the player finishes loading or skips an ad.
                    </p>
                    <div className="grid grid-cols-3 gap-1.5">
                      <button
                        type="button"
                        onClick={onToggleIframeClock}
                        className="py-1.5 rounded-lg bg-[#a855f7]/25 hover:bg-[#a855f7]/40 border border-[#a855f7]/45 text-[11px] font-bold text-white"
                      >
                        {iframeClockRunning ? 'Pause Clock' : 'Resume Clock'}
                      </button>
                      <button
                        type="button"
                        onClick={() => onResetIframeClock?.(0)}
                        className="py-1.5 rounded-lg bg-[#1b142e] hover:bg-[#2a1f47] border border-white/10 text-[11px] font-semibold text-[#CBD0DA]"
                      >
                        Restart 0:00
                      </button>
                      <button
                        type="button"
                        onClick={() => onResetIframeClock?.(Math.max(0, iframeClockSec - 10))}
                        className="py-1.5 rounded-lg bg-[#1b142e] hover:bg-[#2a1f47] border border-white/10 text-[11px] font-semibold text-[#CBD0DA]"
                      >
                        -10s
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Font Size */}
              <div className="rounded-xl bg-[#130e20] border border-white/[0.08] p-3.5 space-y-2">
                <span className="block text-xs font-bold text-white">Font Size</span>
                <div className="grid grid-cols-4 gap-1.5">
                  {(
                    [
                      { id: 'sm' as const, label: 'Small' },
                      { id: 'md' as const, label: 'Medium' },
                      { id: 'lg' as const, label: 'Large' },
                      { id: 'xl' as const, label: 'XL' },
                    ]
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onUpdatePrefs({ fontSize: opt.id })}
                      className={`py-2 rounded-lg text-xs font-semibold border transition-colors ${
                        prefs.fontSize === opt.id
                          ? 'bg-[#a855f7] text-white border-[#c084fc]'
                          : 'bg-[#1b142e] text-[#CBD0DA] border-white/10 hover:text-white'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Text Color */}
              <div className="rounded-xl bg-[#130e20] border border-white/[0.08] p-3.5 space-y-2">
                <span className="block text-xs font-bold text-white">Text Color</span>
                <div className="grid grid-cols-3 gap-1.5">
                  {(
                    [
                      { id: 'white' as const, label: 'White', swatch: 'bg-white' },
                      { id: 'yellow' as const, label: 'Yellow', swatch: 'bg-amber-300' },
                      { id: 'cyan' as const, label: 'Cyan', swatch: 'bg-cyan-300' },
                    ]
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onUpdatePrefs({ textColor: opt.id })}
                      className={`py-2 px-2.5 rounded-lg text-xs font-semibold border flex items-center justify-center gap-1.5 transition-colors ${
                        prefs.textColor === opt.id
                          ? 'bg-[#a855f7] text-white border-[#c084fc]'
                          : 'bg-[#1b142e] text-[#CBD0DA] border-white/10 hover:text-white'
                      }`}
                    >
                      <span className={`w-2.5 h-2.5 rounded-full ${opt.swatch}`} />
                      <span>{opt.label}</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Background Box */}
              <div className="rounded-xl bg-[#130e20] border border-white/[0.08] p-3.5 space-y-2">
                <span className="block text-xs font-bold text-white">Background Box</span>
                <div className="grid grid-cols-3 gap-1.5">
                  {(
                    [
                      { id: 'none' as const, label: 'Outline Only' },
                      { id: 'soft' as const, label: 'Soft Dark' },
                      { id: 'solid' as const, label: 'Solid Black' },
                    ]
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onUpdatePrefs({ bgOpacity: opt.id })}
                      className={`py-2 rounded-lg text-xs font-semibold border transition-colors ${
                        prefs.bgOpacity === opt.id
                          ? 'bg-[#a855f7] text-white border-[#c084fc]'
                          : 'bg-[#1b142e] text-[#CBD0DA] border-white/10 hover:text-white'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Vertical Position */}
              <div className="rounded-xl bg-[#130e20] border border-white/[0.08] p-3.5 space-y-2">
                <span className="block text-xs font-bold text-white">Subtitle Position</span>
                <div className="grid grid-cols-2 gap-1.5">
                  {(
                    [
                      { id: 'bottom' as const, label: 'Standard Bottom' },
                      { id: 'raised' as const, label: 'Raised (Above Controls)' },
                    ]
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onUpdatePrefs({ verticalPosition: opt.id })}
                      className={`py-2 rounded-lg text-xs font-semibold border transition-colors ${
                        prefs.verticalPosition === opt.id
                          ? 'bg-[#a855f7] text-white border-[#c084fc]'
                          : 'bg-[#1b142e] text-[#CBD0DA] border-white/10 hover:text-white'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Live Preview Box */}
              <div className="rounded-xl bg-gradient-to-br from-[#1d1433] to-[#090710] border border-white/10 p-4 text-center space-y-2">
                <span className="text-[10px] uppercase tracking-wider text-[#9BA1AE] font-semibold">
                  Live Preview
                </span>
                <div className="py-3 flex justify-center">
                  <span
                    className={`inline-block rounded-lg px-3 py-1 font-semibold leading-snug ${
                      prefs.fontSize === 'sm'
                        ? 'text-xs'
                        : prefs.fontSize === 'lg'
                          ? 'text-base'
                          : prefs.fontSize === 'xl'
                            ? 'text-lg'
                            : 'text-sm'
                    } ${
                      prefs.textColor === 'yellow'
                        ? 'text-amber-300'
                        : prefs.textColor === 'cyan'
                          ? 'text-cyan-200'
                          : 'text-white'
                    } ${
                      prefs.bgOpacity === 'none'
                        ? 'bg-transparent [text-shadow:0_2px_6px_rgba(0,0,0,0.95),0_0_2px_#000]'
                        : prefs.bgOpacity === 'solid'
                          ? 'bg-black/95'
                          : 'bg-black/70 backdrop-blur-[2px]'
                    }`}
                  >
                    আমি হবো পাইরেট কিং! · I&apos;m gonna be King of the Pirates!
                  </span>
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
