import { useCallback, useDeferredValue, useEffect, useMemo, useState } from 'react';
import { Globe, Lock, ShieldAlert, ShieldCheck, Sparkles } from 'lucide-react';
import { ALL_GENRES, WORLDWIDE_CATALOG } from '../data/catalog';
import { useI18n } from '../context/I18nContext';
import { usePlatform } from '../context/PlatformContext';
import type {
  MediaItem,
  MediaOrigin,
  MediaType,
  SearchMode,
} from '../types/media';
import { filterHomepageSfwItems, isAdultMediaItem, isAdultSearchIntent } from '../utils/ageVerification';
import { filterAndRankMedia } from '../utils/search';
import {
  createTimedSearchCache,
  pickSurpriseMedia,
  recordRecentSearch,
} from '../utils/searchExperience';
import { AgeVerificationModal } from './AgeVerificationModal';
import { InstantSearchBar } from './InstantSearchBar';
import { MediaCard } from './MediaCard';
import { SmartDropdown } from './SmartDropdown';

interface SearchExploreViewProps {
  initialMode?: SearchMode;
  initialType?: MediaType | 'All';
  initialQuery?: string;
  onSelectMedia: (item: MediaItem) => void;
  onOpenMatureHub?: () => void;
}

interface ClientSearchCacheEntry {
  items: MediaItem[];
  sourcesQueried: string[];
  adultGateSuggested: boolean;
  hiddenAdultCount: number;
}

const clientUniversalSearchCache = createTimedSearchCache<ClientSearchCacheEntry>(80, 5 * 60 * 1000);

const WORLDWIDE_STANDARD_GENRES = Array.from(
  new Set([
    ...ALL_GENRES,
    'Shounen',
    'Shoujo',
    'Josei',
    'School',
    'Military',
    'Magic',
    'Supernatural',
    'Psychological',
    'Sports',
    'Music',
    'Mecha',
    'Thriller',
    'Horror',
    'Ecchi',
  ])
);

const ADULT_SEARCH_ONLY_GENRES = ['Hentai', 'Erotica', 'Adult 18+'];

export function SearchExploreView({
  initialMode = 'universal',
  initialType = 'All',
  initialQuery = '',
  onSelectMedia,
  onOpenMatureHub,
}: SearchExploreViewProps) {
  const { locale } = useI18n();
  const isBn = locale === 'bn';
  const {
    progress,
    extraCatalogItems,
    registerMediaItems,
    ageVerified18,
    revokeAgeVerification18,
    setMatureHubHidden,
    activeFamilyProfile,
  } = usePlatform();
  const isKidsMode = Boolean(activeFamilyProfile?.kidsSafe);
  const canIncludeAdult = ageVerified18 && !isKidsMode;

  const [query, setQuery] = useState(initialQuery);
  const deferredQuery = useDeferredValue(query);
  const trimmedQuery = deferredQuery.trim();
  const hasSearchQuery = trimmedQuery.length >= 2;

  const [mode, setMode] = useState<SearchMode>(initialMode);
  const [mediaType, setMediaType] = useState<MediaType | 'All'>(initialType);
  const [origin, setOrigin] = useState<MediaOrigin | 'All'>('All');
  const [language, setLanguage] = useState<string>('All');
  const [genre, setGenre] = useState<string>('All');
  const [universalResults, setUniversalResults] = useState<{
    queryKey: string;
    items: MediaItem[];
  } | null>(null);
  const [browseItems, setBrowseItems] = useState<MediaItem[]>([]);
  const [sourcesQueried, setSourcesQueried] = useState<string[]>([
    'MAL / Shikimori Worldwide',
    'soraka.tv Live Index',
  ]);
  const [isSearching, setIsSearching] = useState(false);
  const [adultGateSuggested, setAdultGateSuggested] = useState(false);
  const [hiddenAdultCount, setHiddenAdultCount] = useState(0);
  const [ageModalOpen, setAgeModalOpen] = useState(false);
  const [searchTick, setSearchTick] = useState(0);

  useEffect(() => {
    setMode(initialMode);
  }, [initialMode]);

  useEffect(() => {
    setMediaType(initialType);
  }, [initialType]);

  useEffect(() => {
    setQuery(initialQuery);
  }, [initialQuery]);

  // If user switches to Kids Mode or revokes 18+, reset adult-only genre filter immediately
  useEffect(() => {
    if (!canIncludeAdult && ADULT_SEARCH_ONLY_GENRES.includes(genre)) {
      setGenre('All');
    }
  }, [canIncludeAdult, genre]);

  // Load worldwide popular catalog when Search is opened with empty/1-char query.
  // Crucially depends on `hasSearchQuery` (boolean), NOT raw `query`, so typing a single
  // character like "a" NEVER cancels or re-fetches the browse feed!
  useEffect(() => {
    if (hasSearchQuery) return;
    const controller = new AbortController();
    const wantsAdultBrowse =
      canIncludeAdult && (ADULT_SEARCH_ONLY_GENRES.includes(genre) || genre === 'Ecchi');
    const browseKey = `browse|${mode}|${mediaType}|${origin}|${genre}|${language}|${wantsAdultBrowse ? '18' : 'sfw'}`;
    const cached = clientUniversalSearchCache.get(browseKey);
    if (cached) {
      setBrowseItems(cached.items);
      setSourcesQueried(cached.sourcesQueried);
      setAdultGateSuggested(cached.adultGateSuggested && !isKidsMode);
      setHiddenAdultCount(0);
      setIsSearching(false);
      return;
    }

    setIsSearching(true);
    const params = new URLSearchParams({
      browse: '1',
      mode,
      type: mediaType,
      origin,
      genre,
      language,
      includeAdult: wantsAdultBrowse ? '1' : '0',
    });
    fetch(`/api/universal-search?${params.toString()}`, { signal: controller.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (Array.isArray(data?.items)) {
          const safe = wantsAdultBrowse
            ? (data.items as MediaItem[])
            : filterHomepageSfwItems(data.items as MediaItem[]);
          const sources = Array.isArray(data?.sourcesQueried)
            ? (data.sourcesQueried as string[])
            : ['MAL / Shikimori Worldwide', 'soraka.tv Live Index'];
          setBrowseItems(safe);
          setSourcesQueried(sources);
          registerMediaItems(safe);
          clientUniversalSearchCache.set(browseKey, {
            items: safe,
            sourcesQueried: sources,
            adultGateSuggested: Boolean(data?.adultGateSuggested),
            hiddenAdultCount: 0,
          });
        }
        setAdultGateSuggested(Boolean(data?.adultGateSuggested) && !isKidsMode);
        setHiddenAdultCount(0);
      })
      .catch(() => {
        // Keep local fallback
      })
      .finally(() => {
        setIsSearching(false);
      });

    return () => controller.abort();
  }, [canIncludeAdult, genre, hasSearchQuery, isKidsMode, language, mediaType, mode, origin, registerMediaItems]);

  const activeQueryKey = `${trimmedQuery.toLowerCase()}|${mode}|${mediaType}|${origin}|${genre}|${language}|${canIncludeAdult ? '1' : '0'}`;

  // Query backend Worldwide Search when query >= 2 chars with instant client-side cache + smart debounce
  useEffect(() => {
    if (!hasSearchQuery) {
      setUniversalResults(null);
      setIsSearching(false);
      return;
    }

    const cached = clientUniversalSearchCache.get(activeQueryKey);
    if (cached) {
      setUniversalResults({ queryKey: activeQueryKey, items: cached.items });
      setSourcesQueried(cached.sourcesQueried);
      setAdultGateSuggested(!canIncludeAdult && !isKidsMode && cached.adultGateSuggested);
      setHiddenAdultCount(!canIncludeAdult && !isKidsMode ? cached.hiddenAdultCount : 0);
      setIsSearching(false);
      return;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setIsSearching(true);
      try {
        const params = new URLSearchParams({
          q: trimmedQuery,
          mode,
          type: mediaType,
          origin,
          genre,
          language,
          includeAdult: canIncludeAdult ? '1' : '0',
        });
        const res = await fetch(`/api/universal-search?${params.toString()}`, {
          signal: controller.signal,
        });
        if (res.ok) {
          const data = await res.json();
          if (Array.isArray(data?.items)) {
            const safeItems: MediaItem[] = canIncludeAdult
              ? data.items
              : filterHomepageSfwItems(data.items);
            const sources = Array.isArray(data?.sourcesQueried)
              ? (data.sourcesQueried as string[])
              : ['MAL / Shikimori Worldwide'];
            const nextAdultGate = Boolean(data?.adultGateSuggested);
            const nextHiddenCount = Number(data?.hiddenAdultCount || 0);

            setUniversalResults({ queryKey: activeQueryKey, items: safeItems });
            setSourcesQueried(sources);
            setAdultGateSuggested(!canIncludeAdult && !isKidsMode && nextAdultGate);
            setHiddenAdultCount(!canIncludeAdult && !isKidsMode ? nextHiddenCount : 0);
            clientUniversalSearchCache.set(activeQueryKey, {
              items: safeItems,
              sourcesQueried: sources,
              adultGateSuggested: nextAdultGate,
              hiddenAdultCount: nextHiddenCount,
            });
            recordRecentSearch(trimmedQuery);
            // Register only SFW items into global extraCatalogItems so adult titles NEVER leak onto homepage/recommendations
            registerMediaItems(filterHomepageSfwItems(safeItems));
          }
        }
      } catch {
        // Fallback to local instant filtering when aborted or offline
      } finally {
        if (!controller.signal.aborted) {
          setIsSearching(false);
        }
      }
    }, 300);

    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [
    activeQueryKey,
    canIncludeAdult,
    genre,
    hasSearchQuery,
    isKidsMode,
    language,
    mediaType,
    mode,
    origin,
    registerMediaItems,
    searchTick,
    trimmedQuery,
  ]);

  const baseLiveCatalog = useMemo(() => {
    const map = new Map<string, MediaItem>();
    for (const m of browseItems) map.set(m.id, m);
    for (const m of WORLDWIDE_CATALOG) if (!map.has(m.id)) map.set(m.id, m);
    for (const m of Object.values(extraCatalogItems)) {
      if (!map.has(m.id) && !isAdultMediaItem(m)) map.set(m.id, m);
    }
    return Array.from(map.values());
  }, [browseItems, extraCatalogItems]);

  const displayedItems = useMemo(() => {
    if (hasSearchQuery && universalResults && universalResults.queryKey === activeQueryKey) {
      return canIncludeAdult
        ? universalResults.items
        : filterHomepageSfwItems(universalResults.items);
    }
    return filterAndRankMedia(baseLiveCatalog, {
      query: deferredQuery,
      mode,
      mediaType,
      origin,
      genre,
      language,
    });
  }, [
    activeQueryKey,
    baseLiveCatalog,
    canIncludeAdult,
    deferredQuery,
    genre,
    hasSearchQuery,
    language,
    mediaType,
    mode,
    origin,
    universalResults,
  ]);

  const handleSurpriseMe = useCallback(() => {
    const picked = pickSurpriseMedia(baseLiveCatalog, {
      genre,
      mediaTypes:
        mediaType !== 'All'
          ? [mediaType]
          : mode === 'normal'
            ? ['Anime', 'Donghua', 'Movie']
            : undefined,
    });
    if (picked) {
      onSelectMedia(picked);
    }
  }, [baseLiveCatalog, genre, mediaType, mode, onSelectMedia]);

  const handleQuerySubmit = useCallback((submitted: string) => {
    setQuery(submitted);
    if (submitted.trim().length >= 2) {
      setSearchTick((t) => t + 1);
    }
  }, []);

  const formatOptions: Array<MediaType | 'All'> =
    mode === 'normal'
      ? ['All', 'Anime', 'Donghua', 'Movie']
      : ['All', 'Anime', 'Donghua', 'Manga', 'Manhwa', 'Manhua', 'Comic', 'Movie'];

  const originOptions: Array<MediaOrigin | 'All'> = [
    'All',
    'Japanese',
    'Chinese',
    'Korean',
    'English',
  ];

  const languageOptions = [
    'All',
    'Japanese',
    'English',
    'Bangla',
    'Mandarin',
    'Korean',
    'Hindi',
    'Spanish',
  ];

  const availableGenres = useMemo(
    () =>
      canIncludeAdult
        ? [...WORLDWIDE_STANDARD_GENRES, ...ADULT_SEARCH_ONLY_GENRES]
        : WORLDWIDE_STANDARD_GENRES,
    [canIncludeAdult]
  );

  const showAdultPromptBanner =
    !isKidsMode &&
    !canIncludeAdult &&
    hasSearchQuery &&
    (isAdultSearchIntent(trimmedQuery, genre) || (adultGateSuggested && displayedItems.length < 4));

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 pb-12 xl:pb-14 space-y-6 animate-fade-in">
      {/* Header & Mode Switcher */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="space-y-1.5">
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#F4F5F7] tracking-tight">
            {mode === 'universal' ? 'Universal Worldwide Search' : 'Explore Streaming Catalog'}
          </h1>
          <p className="text-sm text-[#9BA1AE]">
            {mode === 'universal'
              ? isBn
                ? 'পৃথিবীর সকল অ্যানিমে, ডংহুয়া, মুভি, মাঙ্গা, মানহোয়া ও মানহুয়া এক জায়গা থেকে খুঁজুন (MAL, AniList, Kitsu, MangaDex)।'
                : 'Search every Anime, Donghua, Movie, Manga, Manhwa & Manhua worldwide across MAL, AniList, Kitsu, MangaDex & Live feeds.'
              : 'Fast, focused search across anime, donghua, and theatrical films.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 self-start">
          {/* 18+ One-Time Verification Status Control (Search-Only) */}
          {!isKidsMode && (
            canIncludeAdult ? (
              <>
                {onOpenMatureHub && (
                  <button
                    type="button"
                    onClick={() => {
                      setMatureHubHidden(false);
                      onOpenMatureHub();
                    }}
                    className="px-3 py-2 text-xs font-semibold rounded-xl bg-[#a855f7]/20 hover:bg-[#a855f7]/35 text-[#f0abfc] border border-[#d946ef]/40 flex items-center gap-1.5 min-h-[40px] transition-colors"
                  >
                    <ShieldAlert className="w-3.5 h-3.5 text-[#d946ef]" aria-hidden="true" />
                    <span>{isBn ? '১৮+ হাব খুলুন' : 'Open 18+ Hub'}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => revokeAgeVerification18()}
                  aria-label="18+ search unlocked, click to lock"
                  title={isBn ? '১৮+ সার্চ আনলক আছে (লক করতে ট্যাপ করুন)' : '18+ Search Verified (click to lock)'}
                  className="px-3 py-2 text-xs font-semibold rounded-xl bg-rose-500/15 hover:bg-rose-500/25 text-rose-200 border border-rose-500/35 flex items-center gap-1.5 min-h-[40px] transition-colors"
                >
                  <ShieldCheck className="w-3.5 h-3.5 text-rose-400" aria-hidden="true" />
                  <span>{isBn ? '১৮+ সার্চ চালু' : '18+ Search On'}</span>
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => setAgeModalOpen(true)}
                aria-label="Verify 18+ age for mature search results"
                className="px-3 py-2 text-xs font-semibold rounded-xl bg-[#0e0b16] hover:bg-[#191229] text-[#CBD0DA] border border-white/[0.12] hover:border-rose-400/45 flex items-center gap-1.5 min-h-[40px] transition-colors"
              >
                <Lock className="w-3.5 h-3.5 text-rose-400" aria-hidden="true" />
                <span>{isBn ? '১৮+ ভেরিফাই' : '18+ Verify'}</span>
              </button>
            )
          )}

          {/* Normal vs Universal Mode Segmented Control */}
          <div
            role="group"
            aria-label="Search mode"
            className="inline-flex items-center p-1 bg-[#0e0b16] border border-[#a855f7]/25 rounded-xl"
          >
            <button
              type="button"
              onClick={() => {
                setMode('normal');
                if (
                  mediaType === 'Manga' ||
                  mediaType === 'Manhwa' ||
                  mediaType === 'Manhua' ||
                  mediaType === 'Comic'
                ) {
                  setMediaType('All');
                }
              }}
              className={`px-4 py-2 text-xs sm:text-sm font-semibold rounded-lg transition-all whitespace-nowrap min-h-[40px] flex items-center gap-1.5 ${
                mode === 'normal'
                  ? 'bg-gradient-to-r from-[#d946ef] to-[#7c3aed] text-white shadow-[0_0_16px_rgba(168,85,247,0.4)]'
                  : 'text-[#9BA1AE] hover:text-[#F4F5F7]'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Normal</span>
            </button>
            <button
              type="button"
              onClick={() => setMode('universal')}
              className={`px-4 py-2 text-xs sm:text-sm font-semibold rounded-lg transition-all whitespace-nowrap min-h-[40px] flex items-center gap-1.5 ${
                mode === 'universal'
                  ? 'bg-gradient-to-r from-[#d946ef] to-[#7c3aed] text-white shadow-[0_0_16px_rgba(168,85,247,0.4)]'
                  : 'text-[#9BA1AE] hover:text-[#F4F5F7]'
              }`}
            >
              <Globe className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Universal</span>
            </button>
          </div>
        </div>
      </div>

      {/* Zero-Lag Isolated Search Input Bar with Instant Suggestions, Recent & Trending */}
      <InstantSearchBar
        variant="inline"
        initialValue={query}
        onQueryChange={setQuery}
        onSubmitQuery={handleQuerySubmit}
        onSelectSuggestion={onSelectMedia}
        onSurpriseMe={handleSurpriseMe}
        catalog={baseLiveCatalog}
        includeAdult={canIncludeAdult}
        isBn={isBn}
        ariaLabel="Search anime, manga, manhwa, manhua, or native titles"
        placeholder={
          mode === 'universal'
            ? 'Search ANY anime, manga, manhwa, or manhua (e.g. Jujutsu Kaisen, One Piece, Berserk, Solo Leveling)...'
            : 'Search anime, donghua, or movies (e.g. Jujutsu Kaisen, Naruto, Demon Slayer)...'
        }
      />

      {/* One-Time 18+ Age Verification Prompt Banner (only shown when user explicitly searches 18+ keywords/titles) */}
      {showAdultPromptBanner && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 sm:p-5 rounded-2xl bg-gradient-to-r from-rose-950/60 via-[#160d24] to-[#0e0b16] border border-rose-500/40 shadow-lg">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-rose-500/20 border border-rose-500/40 flex items-center justify-center text-rose-300 shrink-0">
              <ShieldAlert className="w-5 h-5" aria-hidden="true" />
            </div>
            <div className="space-y-1">
              <h2 className="text-sm font-bold text-white">
                {isBn
                  ? '১৮+ অ্যাডাল্ট রেজাল্ট লুকানো আছে — এককালীন বয়স যাচাই করুন'
                  : '18+ Mature Results Hidden — One-Time Age Verification Required'}
              </h2>
              <p className="text-xs text-[#CBD0DA] leading-relaxed">
                {isBn
                  ? `আপনার সার্চের সাথে মিলে যাওয়া${hiddenAdultCount > 0 ? ` (${hiddenAdultCount}+ টি)` : ''} অ্যাডাল্ট অ্যানিমে/মাঙ্গা/মানহোয়া/হেন্তাই রেজাল্ট দেখতে মাত্র একবার ১৮+ বয়স ভেরিফাই করুন। এগুলো কখনোই হোমপেজে দেখাবে না।`
                  : `Verify your age once (18+) to view matching adult anime, manga, manhwa, or hentai results${hiddenAdultCount > 0 ? ` (${hiddenAdultCount}+ matches found)` : ''}. Adult titles never appear on the homepage.`}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setAgeModalOpen(true)}
            className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-rose-600 to-[#d946ef] hover:opacity-95 text-xs font-bold text-white whitespace-nowrap shadow-[0_0_20px_rgba(244,63,94,0.35)] min-h-[42px] self-start sm:self-center"
          >
            {isBn ? '১৮+ ভেরিফাই করুন' : 'Verify Age (18+)'}
          </button>
        </div>
      )}

      {/* Filter Controls */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        {/* Format Filter Tabs */}
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Format filter">
          {formatOptions.map((fmt) => (
            <button
              key={fmt}
              type="button"
              onClick={() => setMediaType(fmt)}
              className={`px-3.5 py-2 text-xs font-semibold rounded-xl transition-all whitespace-nowrap min-h-[38px] ${
                mediaType === fmt
                  ? 'bg-gradient-to-r from-[#d946ef] to-[#7c3aed] text-white shadow-[0_0_16px_rgba(168,85,247,0.35)]'
                  : 'bg-[#0e0b16] text-[#9BA1AE] hover:text-[#F4F5F7] border border-white/[0.08]'
              }`}
            >
              {fmt}
            </button>
          ))}
        </div>

        {/* Origin, Language & Genre SmartDropdowns (Viewport-clamped Portals) */}
        <div className="grid grid-cols-1 sm:grid-cols-3 lg:flex lg:items-center gap-2.5">
          <SmartDropdown<MediaOrigin | 'All'>
            ariaLabel="Filter by origin"
            value={origin}
            onChange={(val) => setOrigin(val)}
            minMenuWidth={180}
            options={originOptions.map((o) => ({
              value: o,
              label: o === 'All' ? 'All Origins' : o,
            }))}
          />

          <SmartDropdown<string>
            ariaLabel="Filter by language"
            value={language}
            onChange={(val) => setLanguage(val)}
            minMenuWidth={190}
            options={languageOptions.map((lang) => ({
              value: lang,
              label: lang === 'All' ? 'All Languages' : lang,
            }))}
          />

          <SmartDropdown<string>
            ariaLabel="Filter by genre"
            value={genre}
            onChange={(val) => setGenre(val)}
            minMenuWidth={200}
            options={[
              { value: 'All', label: 'All Genres' },
              ...availableGenres.map((g) => ({ value: g, label: g })),
            ]}
          />
        </div>
      </div>

      {/* Results Meta Line */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#9BA1AE] border-b border-white/[0.06] pb-3">
        <span className="font-mono-nums flex items-center gap-2">
          {isSearching && (
            <span className="inline-block w-3 h-3 rounded-full border-2 border-[#d946ef] border-t-transparent animate-spin" />
          )}
          <span>
            {isSearching
              ? displayedItems.length > 0
                ? `${displayedItems.length} instant match${displayedItems.length === 1 ? '' : 'es'} · syncing worldwide...`
                : 'Searching worldwide sources...'
              : `${displayedItems.length} result${displayedItems.length === 1 ? '' : 's'} found`}
          </span>
        </span>
        <span>Sources: {sourcesQueried.join(' · ')}</span>
      </div>

      {/* Results Grid */}
      {displayedItems.length === 0 ? (
        <div className="py-16 text-center space-y-3 bg-[#0e0b16] border border-[#a855f7]/20 rounded-2xl">
          <p className="text-base font-medium text-[#F4F5F7]">
            {showAdultPromptBanner
              ? isBn
                ? 'এই সার্চের ১৮+ রেজাল্ট দেখতে উপরে বয়স যাচাই করুন।'
                : 'Complete one-time 18+ age verification above to unlock matching adult titles.'
              : isSearching
                ? isBn
                  ? `"${trimmedQuery}" খোঁজা হচ্ছে...`
                  : `Searching worldwide sources for "${trimmedQuery}"...`
                : 'No titles matched your current filters.'}
          </p>
          <p className="text-sm text-[#9BA1AE]">
            {mode === 'normal'
              ? 'Switch to Universal mode to search Manga, Manhwa, Manhua, and worldwide sources.'
              : 'Try broadening your origin, language, or genre filters.'}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            {showAdultPromptBanner && (
              <button
                type="button"
                onClick={() => setAgeModalOpen(true)}
                className="px-4 py-2 text-xs font-bold rounded-xl bg-gradient-to-r from-rose-600 to-[#d946ef] text-white min-h-[40px]"
              >
                {isBn ? '১৮+ ভেরিফাই করুন' : 'Verify Age (18+)'}
              </button>
            )}
            {mode === 'normal' && (
              <button
                type="button"
                onClick={() => setMode('universal')}
                className="soraka-btn-primary px-4 py-2 text-xs rounded-xl min-h-[40px]"
              >
                Switch to Universal Search
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setQuery('');
                setMediaType('All');
                setOrigin('All');
                setLanguage('All');
                setGenre('All');
              }}
              className="px-4 py-2 text-xs font-medium rounded-xl bg-[#161224] text-[#F4F5F7] border border-white/[0.1] min-h-[40px]"
            >
              Reset Filters
            </button>
          </div>
        </div>
      ) : (
        <div className="soraka-card-grid grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4 sm:gap-5">
          {displayedItems.map((item, idx) => (
            <MediaCard
              key={item.id}
              item={item}
              index={idx}
              progress={progress[item.id]}
              onSelect={onSelectMedia}
            />
          ))}
        </div>
      )}

      <AgeVerificationModal
        isOpen={ageModalOpen}
        onClose={() => setAgeModalOpen(false)}
        onVerified={() => {
          setAdultGateSuggested(false);
          setHiddenAdultCount(0);
          setSearchTick((t) => t + 1);
        }}
      />
    </div>
  );
}
