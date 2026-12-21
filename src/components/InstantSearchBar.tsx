import { memo, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  Clock,
  Flame,
  Globe,
  Mic,
  MicOff,
  Search,
  Shuffle,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type { MediaItem, MediaType, SearchMode } from '../types/media';
import {
  TRENDING_SEARCH_TERMS,
  buildInstantSuggestions,
  clearRecentSearches,
  getRecentSearches,
  recordRecentSearch,
  removeRecentSearch,
} from '../utils/searchExperience';
import { cleanVoiceTranscript, getVoiceSearchLang } from '../utils/playerEnhancements';
import { playUiSound } from '../utils/soundFx';
import { ImageSearchModal } from './ImageSearchModal';
import { MediaPoster } from './MediaPoster';

interface BrowserSpeechRecognition {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
}
type SpeechRecognitionCtor = new () => BrowserSpeechRecognition;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

interface InstantSearchBarProps {
  /** Initial or externally synced query (e.g., when navigating from another route) */
  initialValue?: string;
  /** Optional controlled sync callback (called with slight defer or immediately on clear/pick) */
  onQueryChange?: (value: string) => void;
  /** Called when user presses Enter, clicks Search button, or picks a recent/trending term */
  onSubmitQuery: (query: string) => void;
  /** Called when user clicks an instant cover suggestion directly */
  onSelectSuggestion?: (item: MediaItem) => void;
  /** Optional Surprise Me random picker action */
  onSurpriseMe?: () => void;
  /** Local catalog pool used for 0ms instant dropdown suggestions */
  catalog: MediaItem[];
  /** Optional mediaType filter for instant suggestions (e.g., MangaHomeView) */
  suggestionTypes?: MediaType[];
  includeAdult?: boolean;
  /** Optional mode switcher (Home bar) */
  searchMode?: SearchMode;
  onSearchModeChange?: (mode: SearchMode) => void;
  /** Optional badge label on the left (e.g., "Reader Mode") */
  leftBadgeLabel?: string;
  placeholder: string;
  ariaLabel: string;
  submitLabel?: string;
  surpriseLabel?: string;
  isBn?: boolean;
  /** Variant: 'card' (Home/Manga hero workspace bar) or 'inline' (Search page bar) */
  variant?: 'card' | 'inline';
  /** Auto-focus on mount */
  autoFocus?: boolean;
}

export const InstantSearchBar = memo(function InstantSearchBar({
  initialValue = '',
  onQueryChange,
  onSubmitQuery,
  onSelectSuggestion,
  onSurpriseMe,
  catalog,
  suggestionTypes,
  includeAdult = false,
  searchMode,
  onSearchModeChange,
  leftBadgeLabel,
  placeholder,
  ariaLabel,
  submitLabel = 'Search',
  surpriseLabel,
  isBn = false,
  variant = 'card',
  autoFocus = false,
}: InstantSearchBarProps) {
  // Local state keeps typing 100% isolated from heavy parent page trees -> 0ms input latency
  const [inputValue, setInputValue] = useState(initialValue);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [imageSearchOpen, setImageSearchOpen] = useState(false);
  const [voiceSupported, setVoiceSupported] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [recentSearches, setRecentSearches] = useState<string[]>(() =>
    getRecentSearches()
  );
  const containerRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null);
  const lastExternalRef = useRef(initialValue);

  useEffect(() => {
    setVoiceSupported(Boolean(getSpeechRecognitionCtor()));
    return () => {
      try {
        recognitionRef.current?.stop();
      } catch {
        // ignore
      }
      recognitionRef.current = null;
    };
  }, []);

  // Sync only when external initialValue genuinely changes (e.g., clicking a tag or clearing filters)
  useEffect(() => {
    if (initialValue !== lastExternalRef.current) {
      lastExternalRef.current = initialValue;
      setInputValue(initialValue);
    }
  }, [initialValue]);

  // Close dropdown on outside click
  useEffect(() => {
    if (!dropdownOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    return () => document.removeEventListener('mousedown', handlePointerDown);
  }, [dropdownOpen]);

  // Propagate live query changes cleanly without blocking the keystroke paint frame
  useEffect(() => {
    if (!onQueryChange) return;
    const trimmed = inputValue;
    if (trimmed === lastExternalRef.current) return;
    const delay = trimmed.trim().length === 0 ? 0 : 120;
    const timer = window.setTimeout(() => {
      lastExternalRef.current = trimmed;
      onQueryChange(trimmed);
    }, delay);
    return () => window.clearTimeout(timer);
  }, [inputValue, onQueryChange]);

  const deferredInput = useDeferredValue(inputValue);

  const instantSuggestions = useMemo(() => {
    if (!dropdownOpen) return [];
    const q = deferredInput.trim();
    if (!q) return [];
    return buildInstantSuggestions(catalog, q, {
      limit: 6,
      includeAdult,
      mediaTypes: suggestionTypes,
    });
  }, [catalog, deferredInput, dropdownOpen, includeAdult, suggestionTypes]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = inputValue.trim();
    if (cleaned.length >= 2) {
      setRecentSearches(recordRecentSearch(cleaned));
    }
    setDropdownOpen(false);
    lastExternalRef.current = inputValue;
    onQueryChange?.(inputValue);
    onSubmitQuery(cleaned);
  };

  const handlePickTerm = (term: string) => {
    setInputValue(term);
    lastExternalRef.current = term;
    setRecentSearches(recordRecentSearch(term));
    setDropdownOpen(false);
    onQueryChange?.(term);
    onSubmitQuery(term);
  };

  const handleClear = () => {
    setInputValue('');
    lastExternalRef.current = '';
    onQueryChange?.('');
    inputRef.current?.focus();
  };

  const handleToggleVoiceSearch = () => {
    if (isListening) {
      try {
        recognitionRef.current?.stop();
      } catch {
        // ignore
      }
      setIsListening(false);
      return;
    }
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) return;
    playUiSound('click');
    const rec = new Ctor();
    rec.lang = getVoiceSearchLang(isBn);
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    rec.onresult = (ev) => {
      const raw = ev.results?.[0]?.[0]?.transcript || '';
      const cleaned = cleanVoiceTranscript(raw);
      if (cleaned) {
        handlePickTerm(cleaned);
      }
    };
    rec.onerror = () => setIsListening(false);
    rec.onend = () => {
      setIsListening(false);
      recognitionRef.current = null;
    };
    recognitionRef.current = rec;
    try {
      rec.start();
      setIsListening(true);
    } catch {
      setIsListening(false);
    }
  };

  const showDropdown =
    dropdownOpen &&
    (instantSuggestions.length > 0 ||
      recentSearches.length > 0 ||
      inputValue.trim().length === 0);

  const inputSection = (
    <div className="relative flex-1 min-w-0">
      <Search
        className={`text-[#c084fc] absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none ${
          variant === 'inline' ? 'w-5 h-5' : 'w-4 h-4'
        }`}
        aria-hidden="true"
      />
      <input
        ref={inputRef}
        type="search"
        value={inputValue}
        autoFocus={autoFocus}
        autoComplete="off"
        spellCheck={false}
        onFocus={() => {
          setRecentSearches(getRecentSearches());
          setDropdownOpen(true);
        }}
        onChange={(e) => {
          setInputValue(e.target.value);
          if (!dropdownOpen) setDropdownOpen(true);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            setDropdownOpen(false);
          }
        }}
        aria-label={ariaLabel}
        placeholder={placeholder}
        className={
          variant === 'inline'
            ? 'w-full pl-12 pr-11 py-3.5 soraka-glass-panel focus:border-[var(--soraka-accent)] rounded-2xl text-sm sm:text-base text-[#F4F5F7] placeholder-[#9BA1AE] focus:outline-none transition-all [&::-webkit-search-cancel-button]:hidden'
            : 'w-full pl-11 pr-10 py-3 bg-white/[0.04] hover:bg-white/[0.06] border border-white/[0.08] focus:border-[var(--soraka-accent)] rounded-xl text-sm text-[#F4F5F7] placeholder-[#9BA1AE] focus:outline-none transition-all min-h-[44px] [&::-webkit-search-cancel-button]:hidden'
        }
      />
      {inputValue && (
        <button
          type="button"
          aria-label="Clear search query"
          onClick={handleClear}
          className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-[#9BA1AE] hover:text-white rounded-lg transition-colors"
        >
          <X className="w-4 h-4" aria-hidden="true" />
        </button>
      )}
    </div>
  );

  return (
    <div ref={containerRef} className="relative z-30">
      <form
        onSubmit={handleSubmit}
        className={
          variant === 'card'
            ? 'soraka-glass-panel rounded-2xl p-3.5 sm:p-4 flex flex-col md:flex-row items-stretch md:items-center gap-3'
            : 'flex flex-row items-center gap-2'
        }
      >
        {searchMode && onSearchModeChange && (
          <div
            role="group"
            aria-label="Search mode"
            className="inline-flex items-center p-1 bg-white/[0.04] rounded-xl shrink-0 self-start md:self-auto"
          >
            <button
              type="button"
              onClick={() => {
                playUiSound('click');
                onSearchModeChange('normal');
              }}
              className={`px-3.5 py-2 text-xs font-semibold rounded-lg flex items-center gap-1.5 whitespace-nowrap min-h-[38px] transition-all active:scale-95 ${
                searchMode === 'normal'
                  ? 'soraka-btn-primary text-white'
                  : 'text-[#9BA1AE] hover:text-white'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Normal</span>
            </button>
            <button
              type="button"
              onClick={() => {
                playUiSound('click');
                onSearchModeChange('universal');
              }}
              className={`px-3.5 py-2 text-xs font-semibold rounded-lg flex items-center gap-1.5 whitespace-nowrap min-h-[38px] transition-all active:scale-95 ${
                searchMode === 'universal'
                  ? 'soraka-btn-primary text-white'
                  : 'text-[#9BA1AE] hover:text-white'
              }`}
            >
              <Globe className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Universal</span>
            </button>
          </div>
        )}

        {leftBadgeLabel && !searchMode && (
          <div className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#050508] border border-[#a855f7]/30 text-xs font-semibold text-[#e9d5ff] shrink-0 self-start md:self-auto">
            <Sparkles className="w-3.5 h-3.5 text-[#d946ef]" aria-hidden="true" />
            <span>{leftBadgeLabel}</span>
          </div>
        )}

        {inputSection}

        <div className="flex items-center gap-2 shrink-0">
          {voiceSupported && (
            <button
              type="button"
              data-testid="voice-search-btn"
              onClick={handleToggleVoiceSearch}
              aria-label={
                isListening
                  ? isBn
                    ? 'ভয়েস সার্চ বন্ধ করুন'
                    : 'Stop voice search'
                  : isBn
                    ? 'ভয়েস দিয়ে খুঁজুন'
                    : 'Search by voice'
              }
              title={
                isListening
                  ? isBn
                    ? 'শুনছি... ক্লিক করে বন্ধ করুন'
                    : 'Listening... Click to stop'
                  : isBn
                    ? 'ভয়েস সার্চ (বাংলা / ইংরেজি)'
                    : 'Voice Search'
              }
              className={`${
                variant === 'inline' ? 'px-3 py-3.5' : 'px-3 py-3'
              } text-xs sm:text-sm font-semibold rounded-xl border flex items-center justify-center gap-1.5 whitespace-nowrap min-h-[44px] transition-colors ${
                isListening
                  ? 'bg-rose-500/25 border-rose-400 text-rose-200'
                  : 'soraka-btn-glass border-transparent'
              }`}
            >
              {isListening ? (
                <MicOff className="w-4 h-4 text-rose-300 animate-pulse" aria-hidden="true" />
              ) : (
                <Mic className="w-4 h-4 text-[var(--soraka-accent-2)]" aria-hidden="true" />
              )}
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              playUiSound('open');
              setDropdownOpen(false);
              setImageSearchOpen(true);
            }}
            aria-label={isBn ? 'ছবি দিয়ে অ্যানিমে খুঁজুন' : 'Search by image'}
            title={isBn ? 'ছবি দিয়ে খুঁজুন (স্ক্রিনশট সার্চ)' : 'Search by image'}
            className={`${
              variant === 'inline' ? 'px-3 sm:px-3.5 py-3.5' : 'px-3.5 py-3'
            } text-xs sm:text-sm font-semibold rounded-xl soraka-btn-glass flex items-center justify-center gap-1.5 whitespace-nowrap min-h-[44px]`}
          >
            <Camera className="w-4 h-4 text-[var(--soraka-accent)]" aria-hidden="true" />
            <span className="hidden lg:inline">{isBn ? 'ইমেজ সার্চ' : 'Image'}</span>
          </button>
          {variant === 'card' && (
            <button
              type="submit"
              className="soraka-btn-primary flex-1 md:flex-initial px-6 py-3 text-sm rounded-xl whitespace-nowrap min-h-[44px]"
            >
              {submitLabel}
            </button>
          )}
          {onSurpriseMe && (
            <button
              type="button"
              onClick={() => {
                playUiSound('sparkle');
                setDropdownOpen(false);
                onSurpriseMe();
              }}
              aria-label={isBn ? 'র‍্যান্ডম অ্যানিমে বা মাঙ্গা সাজেস্ট করুন' : 'Surprise me with a random title'}
              title={surpriseLabel || (isBn ? 'র‍্যান্ডম অ্যানিমে/মাঙ্গা' : 'Surprise Me')}
              className={`${
                variant === 'inline' ? 'px-3.5 sm:px-4 py-3.5' : 'px-4 py-3'
              } text-xs sm:text-sm font-semibold rounded-xl soraka-btn-glass flex items-center justify-center gap-1.5 whitespace-nowrap min-h-[44px]`}
            >
              <Shuffle className="w-4 h-4 text-[var(--soraka-accent-2)]" aria-hidden="true" />
              <span className={variant === 'inline' ? 'hidden sm:inline' : ''}>
                {surpriseLabel || (isBn ? 'র‍্যান্ডম' : 'Surprise Me')}
              </span>
            </button>
          )}
        </div>
      </form>

      {/* Instant Live Suggestions, Recent Searches & Trending Dropdown */}
      {showDropdown && (
        <div
          role="region"
          aria-label="Instant search suggestions"
          className="absolute left-0 right-0 mt-2 max-h-[58vh] overflow-y-auto rounded-2xl soraka-glass-panel shadow-[0_24px_70px_rgba(0,0,0,0.85)] z-50 soraka-modal-pop"
        >
          {/* 1. Instant Local Cover Suggestions (0ms, works even on 1 character!) */}
          {instantSuggestions.length > 0 && (
            <div className="p-2.5 border-b border-white/[0.06]">
              <div className="px-2 pb-1.5 flex items-center justify-between gap-2 text-[11px] font-semibold uppercase tracking-wider text-[#c084fc]">
                <span>{isBn ? 'তাৎক্ষণিক সাজেশন' : 'Instant Matches'}</span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handlePickTerm(inputValue.trim())}
                    className="normal-case tracking-normal text-[#e9d5ff] hover:text-white font-semibold truncate max-w-[180px] sm:max-w-none"
                  >
                    {isBn
                      ? `"${inputValue.trim()}" সব ফলাফল →`
                      : `View all for "${inputValue.trim()}" →`}
                  </button>
                  <button
                    type="button"
                    onClick={() => setDropdownOpen(false)}
                    aria-label="Close suggestions"
                    className="p-1 rounded-lg text-[#9BA1AE] hover:text-white hover:bg-white/10 transition-colors"
                  >
                    <X className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                {instantSuggestions.map((item) => (
                  <button
                    key={`suggest-${item.id}`}
                    type="button"
                    onClick={() => {
                      setRecentSearches(recordRecentSearch(item.title));
                      setDropdownOpen(false);
                      if (onSelectSuggestion) {
                        onSelectSuggestion(item);
                      } else {
                        handlePickTerm(item.title);
                      }
                    }}
                    className="flex items-center gap-3 p-2 rounded-xl hover:bg-[#191229] text-left transition-colors group"
                  >
                    <div className="w-9 h-12 rounded-lg overflow-hidden bg-[#161224] border border-white/10 shrink-0">
                      <MediaPoster
                        src={item.coverUrl}
                        alt={item.title}
                        title={item.title}
                        origin={item.origin}
                        mediaType={item.mediaType}
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-xs sm:text-sm font-bold text-[#F4F5F7] group-hover:text-[#d946ef] truncate">
                        {item.title}
                      </p>
                      <p className="text-[11px] text-[#9BA1AE] truncate">
                        {item.mediaType} · {item.origin} · ★ {item.rating.toFixed(1)}
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* 2. Recent Searches */}
          {recentSearches.length > 0 && (
            <div className="p-3 border-b border-white/[0.06] space-y-2">
              <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-[#9BA1AE]">
                <span className="inline-flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 text-[#c084fc]" aria-hidden="true" />
                  <span>{isBn ? 'সাম্প্রতিক সার্চ' : 'Recent Searches'}</span>
                </span>
                <button
                  type="button"
                  onClick={() => setRecentSearches(clearRecentSearches())}
                  className="inline-flex items-center gap-1 normal-case tracking-normal text-[#9BA1AE] hover:text-rose-300 transition-colors"
                >
                  <Trash2 className="w-3 h-3" aria-hidden="true" />
                  <span>{isBn ? 'সব মুছুন' : 'Clear all'}</span>
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {recentSearches.map((term) => (
                  <div
                    key={`recent-${term}`}
                    className="inline-flex items-center rounded-lg bg-[#161124] border border-white/[0.08] hover:border-[#a855f7]/45 overflow-hidden"
                  >
                    <button
                      type="button"
                      onClick={() => handlePickTerm(term)}
                      className="px-2.5 py-1.5 text-xs font-medium text-[#e9d5ff] hover:text-white"
                    >
                      {term}
                    </button>
                    <button
                      type="button"
                      aria-label={`Remove ${term} from recent searches`}
                      onClick={() => setRecentSearches(removeRecentSearch(term))}
                      className="pr-2 pl-0.5 py-1.5 text-[#9BA1AE] hover:text-rose-300"
                    >
                      <X className="w-3 h-3" aria-hidden="true" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 3. Trending Search Chips (when input is empty or few matches) */}
          {inputValue.trim().length < 2 && (
            <div className="p-3 space-y-2">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#9BA1AE]">
                <Flame className="w-3.5 h-3.5 text-[#d946ef]" aria-hidden="true" />
                <span>{isBn ? 'ট্রেন্ডিং সার্চ' : 'Trending Searches'}</span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {TRENDING_SEARCH_TERMS.map((term) => (
                  <button
                    key={`trend-${term}`}
                    type="button"
                    onClick={() => handlePickTerm(term)}
                    className="px-2.5 py-1.5 rounded-lg bg-[#140e21] hover:bg-[#24173c] border border-[#a855f7]/25 hover:border-[#d946ef]/50 text-xs font-medium text-[#CBD0DA] hover:text-white transition-colors"
                  >
                    {term}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      <ImageSearchModal
        isOpen={imageSearchOpen}
        onClose={() => setImageSearchOpen(false)}
        catalog={catalog}
        includeAdult={includeAdult}
        isBn={isBn}
        onSelectMedia={(item) => {
          setRecentSearches(recordRecentSearch(item.title));
          if (onSelectSuggestion) {
            onSelectSuggestion(item);
          } else {
            handlePickTerm(item.title);
          }
        }}
        onSearchTitle={(title) => handlePickTerm(title)}
      />
    </div>
  );
});
