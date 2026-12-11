import { useEffect, useMemo, useState } from 'react';
import { Globe, Search, Sparkles, X } from 'lucide-react';
import { ALL_GENRES, WORLDWIDE_CATALOG } from '../data/catalog';
import { usePlatform } from '../context/PlatformContext';
import type {
  MediaItem,
  MediaOrigin,
  MediaType,
  SearchMode,
} from '../types/media';
import { filterAndRankMedia } from '../utils/search';
import { MediaCard } from './MediaCard';
import { SmartDropdown } from './SmartDropdown';

interface SearchExploreViewProps {
  initialMode?: SearchMode;
  initialType?: MediaType | 'All';
  initialQuery?: string;
  onSelectMedia: (item: MediaItem) => void;
}

export function SearchExploreView({
  initialMode = 'normal',
  initialType = 'All',
  initialQuery = '',
  onSelectMedia,
}: SearchExploreViewProps) {
  const { progress, extraCatalogItems, registerMediaItems } = usePlatform();
  const [query, setQuery] = useState(initialQuery);
  const [mode, setMode] = useState<SearchMode>(initialMode);
  const [mediaType, setMediaType] = useState<MediaType | 'All'>(initialType);
  const [origin, setOrigin] = useState<MediaOrigin | 'All'>('All');
  const [language, setLanguage] = useState<string>('All');
  const [genre, setGenre] = useState<string>('All');
  const [universalResults, setUniversalResults] = useState<MediaItem[] | null>(null);
  const [sourcesQueried, setSourcesQueried] = useState<string[]>(['soraka.tv Live Index']);
  const [isSearching, setIsSearching] = useState(false);

  useEffect(() => {
    setMode(initialMode);
  }, [initialMode]);

  useEffect(() => {
    setMediaType(initialType);
  }, [initialType]);

  useEffect(() => {
    setQuery(initialQuery);
  }, [initialQuery]);

  // Query backend Worldwide Search when query >= 2 chars (Normal queries worldwide Anime/Donghua; Universal queries all formats & languages)
  useEffect(() => {
    if (query.trim().length < 2) {
      setUniversalResults(null);
      setSourcesQueried(['soraka.tv Live Index']);
      return;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setIsSearching(true);
      try {
        const params = new URLSearchParams({
          q: query.trim(),
          mode,
          type: mediaType,
          origin,
          genre,
          language,
        });
        const res = await fetch(`/api/universal-search?${params.toString()}`, {
          signal: controller.signal,
        });
        if (res.ok) {
          const data = await res.json();
          if (Array.isArray(data?.items)) {
            setUniversalResults(data.items);
            registerMediaItems(data.items);
          }
          if (Array.isArray(data?.sourcesQueried)) {
            setSourcesQueried(data.sourcesQueried);
          }
        }
      } catch {
        // Fallback to local instant filtering when aborted or offline
      } finally {
        setIsSearching(false);
      }
    }, 220);

    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [genre, language, mediaType, mode, origin, query, registerMediaItems]);

  const baseLiveCatalog = useMemo(() => {
    const map = new Map<string, MediaItem>();
    for (const m of WORLDWIDE_CATALOG) map.set(m.id, m);
    for (const m of Object.values(extraCatalogItems)) map.set(m.id, m);
    return Array.from(map.values());
  }, [extraCatalogItems]);

  const displayedItems = useMemo(() => {
    if (query.trim().length >= 2 && universalResults) {
      return universalResults;
    }
    return filterAndRankMedia(baseLiveCatalog, {
      query,
      mode,
      mediaType,
      origin,
      genre,
      language,
    });
  }, [baseLiveCatalog, genre, language, mediaType, mode, origin, query, universalResults]);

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

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 pb-24 md:pb-16 space-y-6 animate-fade-in">
      {/* Header & Mode Switcher */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="space-y-1.5">
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#F4F5F7] tracking-tight">
            {mode === 'universal' ? 'Universal Worldwide Search' : 'Explore Streaming Catalog'}
          </h1>
          <p className="text-sm text-[#9BA1AE]">
            {mode === 'universal'
              ? 'Search Anime, Donghua, Manga, Manhwa, and Manhua across Japanese, Chinese, Korean, and English sources.'
              : 'Fast, focused search across anime, donghua, and theatrical films.'}
          </p>
        </div>

        {/* Normal vs Universal Mode Segmented Control */}
        <div
          role="group"
          aria-label="Search mode"
          className="inline-flex items-center p-1 bg-[#0e0b16] border border-[#a855f7]/25 rounded-xl self-start"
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

      {/* Search Input Bar */}
      <div className="relative">
        <Search
          className="w-5 h-5 text-[#c084fc] absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none"
          aria-hidden="true"
        />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label="Search anime, manga, manhwa, manhua, or native titles"
          placeholder={
            mode === 'universal'
              ? 'Type any anime, manga, manhwa, or manhua title (e.g. Solo Leveling, One Piece, Chainsaw Man)...'
              : 'Search anime, donghua, or movies...'
          }
          className="w-full pl-12 pr-12 py-3.5 bg-[#0e0b16] border border-[#a855f7]/25 focus:border-[#a855f7] rounded-xl text-sm sm:text-base text-[#F4F5F7] placeholder-[#9BA1AE] focus:outline-none transition-colors"
        />
        {query && (
          <button
            type="button"
            aria-label="Clear search query"
            onClick={() => setQuery('')}
            className="absolute right-3 top-1/2 -translate-y-1/2 p-1.5 text-[#9BA1AE] hover:text-white rounded-lg"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        )}
      </div>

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
              ...ALL_GENRES.map((g) => ({ value: g, label: g })),
            ]}
          />
        </div>
      </div>

      {/* Results Meta Line */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#9BA1AE] border-b border-white/[0.06] pb-3">
        <span className="font-mono-nums">
          {isSearching
            ? 'Searching worldwide sources...'
            : `${displayedItems.length} result${displayedItems.length === 1 ? '' : 's'} found`}
        </span>
        <span>Sources: {sourcesQueried.join(' · ')}</span>
      </div>

      {/* Results Grid */}
      {displayedItems.length === 0 ? (
        <div className="py-16 text-center space-y-3 bg-[#0e0b16] border border-[#a855f7]/20 rounded-2xl">
          <p className="text-base font-medium text-[#F4F5F7]">
            No titles matched your current filters.
          </p>
          <p className="text-sm text-[#9BA1AE]">
            {mode === 'normal'
              ? 'Switch to Universal mode to search Manga, Manhwa, Manhua, and worldwide sources.'
              : 'Try broadening your origin, language, or genre filters.'}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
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
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4 sm:gap-5">
          {displayedItems.map((item) => (
            <MediaCard
              key={item.id}
              item={item}
              progress={progress[item.id]}
              onSelect={onSelectMedia}
            />
          ))}
        </div>
      )}
    </div>
  );
}
