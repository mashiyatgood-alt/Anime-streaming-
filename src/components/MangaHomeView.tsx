import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Flame,
  HardDriveDownload,
  Infinity as InfinityIcon,
  Loader2,
  RefreshCw,
  Search,
  Sparkles,
  Star,
  Tv,
} from 'lucide-react';
import { useI18n } from '../context/I18nContext';
import { usePlatform } from '../context/PlatformContext';
import { ALL_GENRES, WORLDWIDE_CATALOG } from '../data/catalog';
import type { MediaItem, MediaType } from '../types/media';
import { isReadableMediaType } from '../utils/progress';
import { pickSurpriseMedia } from '../utils/searchExperience';
import { InstantSearchBar } from './InstantSearchBar';
import { MediaCard } from './MediaCard';
import { MediaPoster } from './MediaPoster';
import { useOnlineStatus } from './OfflineIndicator';
import { SmartDropdown } from './SmartDropdown';
import {
  getInitialInfiniteSnapshot,
  getInitialMangaFeedSnapshot,
  getSeedInfiniteItems,
  saveInfiniteSnapshot,
  saveMangaFeedCache,
} from '../utils/resilientFeeds';

interface MangaHomeViewProps {
  onSelectMedia: (item: MediaItem) => void;
  onRead: (item: MediaItem, chapterNumber?: number) => void;
  onOpenSearch: (query?: string) => void;
  onSwitchToAnimeMode: () => void;
}

const DEFAULT_MANGA_HERO: MediaItem[] = [
  {
    id: 'anilist-30013-One-Piece',
    title: 'One Piece',
    nativeTitle: 'ワンピース',
    mediaType: 'Manga',
    origin: 'Japanese',
    year: 1997,
    status: 'Ongoing',
    studioOrAuthor: 'Eiichiro Oda',
    rating: 9.2,
    ratingCount: 58000,
    popularity: 999,
    genres: ['Action', 'Adventure', 'Fantasy'],
    synopsis:
      'Monkey D. Luffy sets out across the Grand Line with the Straw Hat crew to claim the legendary One Piece and become King of the Pirates.',
    coverUrl: 'https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx30013-BeslEMqiPhlk.jpg',
    bannerUrl: 'https://s4.anilist.co/file/anilistcdn/media/manga/banner/30013-hbbRZqC5MjYh.jpg',
    audioLanguages: [],
    subtitleLanguages: ['English', 'Bangla'],
    resolutions: [],
    episodeCount: 0,
    chapterCount: 1198,
    sourceLabel: 'Trending Comic #1',
  },
  {
    id: 'anilist-105398-Solo-Leveling',
    title: 'Solo Leveling',
    nativeTitle: '나 혼자만 레벨업',
    mediaType: 'Manhwa',
    origin: 'Korean',
    year: 2018,
    status: 'Completed',
    studioOrAuthor: 'Chugong · DUBU',
    rating: 9.0,
    ratingCount: 44000,
    popularity: 995,
    genres: ['Action', 'Adventure', 'Fantasy'],
    synopsis:
      'Weakest E-rank hunter Sung Jinwoo awakens a mysterious System after a double dungeon ordeal, rising to command an army of shadows.',
    coverUrl: 'https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx105398-b673Vt5ZSuz3.jpg',
    bannerUrl: 'https://s4.anilist.co/file/anilistcdn/media/manga/banner/105398-4UrEhdqZukrg.jpg',
    audioLanguages: [],
    subtitleLanguages: ['English', 'Bangla'],
    resolutions: [],
    episodeCount: 0,
    chapterCount: 200,
    sourceLabel: 'Trending Comic #2',
  },
  {
    id: 'anilist-105778-Chainsaw-Man',
    title: 'Chainsaw Man',
    nativeTitle: 'チェンソーマン',
    mediaType: 'Manga',
    origin: 'Japanese',
    year: 2018,
    status: 'Ongoing',
    studioOrAuthor: 'Tatsuki Fujimoto',
    rating: 8.9,
    ratingCount: 39000,
    popularity: 985,
    genres: ['Action', 'Dark Fantasy', 'Supernatural'],
    synopsis:
      'Denji merges with his chainsaw devil Pochita and enters Public Safety, battling visceral devils while chasing a simple dream.',
    coverUrl: 'https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx105778-euxXZEIfDY2u.png',
    bannerUrl: 'https://s4.anilist.co/file/anilistcdn/media/manga/banner/105778-ppHaMwown6c9.jpg',
    audioLanguages: [],
    subtitleLanguages: ['English', 'Bangla'],
    resolutions: [],
    episodeCount: 0,
    chapterCount: 195,
    sourceLabel: 'Trending Comic #3',
  },
  {
    id: 'anilist-119257-Omniscient-Readers-Viewpoint',
    title: "Omniscient Reader's Viewpoint",
    nativeTitle: '전지적 독자 시점',
    mediaType: 'Manhwa',
    origin: 'Korean',
    year: 2020,
    status: 'Ongoing',
    studioOrAuthor: 'Sing-Shong · Sleepy-C',
    rating: 9.1,
    ratingCount: 31000,
    popularity: 980,
    genres: ['Action', 'Adventure', 'Fantasy'],
    synopsis:
      'Kim Dokja is the sole reader who finished an obscure apocalyptic web novel—until the story abruptly becomes reality.',
    coverUrl: 'https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx119257-Pi21aq3ey9GG.jpg',
    bannerUrl: 'https://s4.anilist.co/file/anilistcdn/media/manga/banner/119257-RtxJMRCunHXc.jpg',
    audioLanguages: [],
    subtitleLanguages: ['English', 'Bangla'],
    resolutions: [],
    episodeCount: 0,
    chapterCount: 245,
    sourceLabel: 'Trending Comic #4',
  },
];

export function MangaHomeView({
  onSelectMedia,
  onRead,
  onOpenSearch,
  onSwitchToAnimeMode,
}: MangaHomeViewProps) {
  const { t, locale } = useI18n();
  const {
    progress,
    extraCatalogItems,
    registerMediaItems,
    removeProgressBookmark,
    offlineChapters,
  } = usePlatform();
  const isOnline = useOnlineStatus();

  const initialMangaSnapshot = useMemo(() => getInitialMangaFeedSnapshot(), []);
  const [heroItems, setHeroItems] = useState<MediaItem[]>(
    initialMangaSnapshot.trending.length >= 3 ? initialMangaSnapshot.trending : DEFAULT_MANGA_HERO
  );
  const [latestReleases, setLatestReleases] = useState<MediaItem[]>(initialMangaSnapshot.latestReleases);
  const [manhwaList, setManhwaList] = useState<MediaItem[]>(initialMangaSnapshot.manhwa);
  const [mangaList, setMangaList] = useState<MediaItem[]>(initialMangaSnapshot.manga);
  const [manhuaList, setManhuaList] = useState<MediaItem[]>(initialMangaSnapshot.manhua);
  const [comicsList, setComicsList] = useState<MediaItem[]>(initialMangaSnapshot.comics);
  const [loading, setLoading] = useState(initialMangaSnapshot.latestReleases.length === 0);
  const [heroIndex, setHeroIndex] = useState(0);

  const [selectedFormat, setSelectedFormat] = useState<'All' | 'Manhwa' | 'Manga' | 'Manhua' | 'Comic' | 'Offline'>(() =>
    typeof navigator !== 'undefined' && !navigator.onLine ? 'Offline' : 'All'
  );
  const [selectedGenre, setSelectedGenre] = useState<string>('All');
  const [refreshTick, setRefreshTick] = useState(0);

  const [infiniteMangaItems, setInfiniteMangaItems] = useState<MediaItem[]>(() =>
    getInitialInfiniteSnapshot('manga')
  );
  const [infiniteMangaPage, setInfiniteMangaPage] = useState(1);
  const [infiniteMangaHasMore, setInfiniteMangaHasMore] = useState(true);
  const [infiniteMangaLoading, setInfiniteMangaLoading] = useState(false);
  const mangaSentinelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!isOnline) {
      setLoading(false);
      return;
    }
    let active = true;
    let retryTimer: number | null = null;
    let retryAttempt = 0;

    async function loadMangaFeed(forceRefresh = refreshTick > 0) {
      try {
        const res = await fetch(
          forceRefresh ? '/api/manga-feed?refresh=1' : '/api/manga-feed'
        );
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        if (!active) return;

        const nextTrending: MediaItem[] = Array.isArray(data?.trending) ? data.trending : [];
        const nextLatest: MediaItem[] = Array.isArray(data?.latestReleases) ? data.latestReleases : [];
        const nextManhwa: MediaItem[] = Array.isArray(data?.manhwa) ? data.manhwa : [];
        const nextManga: MediaItem[] = Array.isArray(data?.manga) ? data.manga : [];
        const nextManhua: MediaItem[] = Array.isArray(data?.manhua) ? data.manhua : [];
        const nextComics: MediaItem[] = Array.isArray(data?.comics) ? data.comics : [];

        if (nextTrending.length >= 3) setHeroItems(nextTrending.slice(0, 6));
        if (nextLatest.length > 0) setLatestReleases(nextLatest);
        if (nextManhwa.length > 0) setManhwaList(nextManhwa);
        if (nextManga.length > 0) setMangaList(nextManga);
        if (nextManhua.length > 0) setManhuaList(nextManhua);
        if (nextComics.length > 0) setComicsList(nextComics);

        const combined = [
          ...nextTrending,
          ...nextLatest,
          ...nextManhwa,
          ...nextManga,
          ...nextManhua,
          ...nextComics,
        ];
        if (combined.length > 0) {
          registerMediaItems(combined);
          saveMangaFeedCache({
            trending: nextTrending,
            latestReleases: nextLatest,
            manhwa: nextManhwa,
            manga: nextManga,
            manhua: nextManhua,
            comics: nextComics,
            updatedAt: data?.updatedAt,
            sources: data?.sources,
          });
        } else if (retryAttempt < 2) {
          retryAttempt += 1;
          retryTimer = window.setTimeout(() => void loadMangaFeed(true), 2800 * retryAttempt);
        }
      } catch {
        if (active && retryAttempt < 2) {
          retryAttempt += 1;
          retryTimer = window.setTimeout(() => void loadMangaFeed(true), 2800 * retryAttempt);
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    void loadMangaFeed();
    const autoSync = window.setInterval(() => {
      void loadMangaFeed();
    }, 15 * 60 * 1000);

    return () => {
      active = false;
      if (retryTimer) window.clearTimeout(retryTimer);
      window.clearInterval(autoSync);
    };
  }, [isOnline, refreshTick, registerMediaItems]);

  const loadInfiniteMangaPage = useCallback(
    async (pageNum: number, reset = false) => {
      if (selectedFormat === 'Offline' || !isOnline || (typeof navigator !== 'undefined' && !navigator.onLine)) {
        setInfiniteMangaHasMore(false);
        setInfiniteMangaLoading(false);
        return;
      }
      setInfiniteMangaLoading(true);
      try {
        const params = new URLSearchParams({
          type: 'manga',
          page: String(pageNum),
          genre: selectedGenre,
          format: selectedFormat,
        });
        const res = await fetch(`/api/infinite-feed?${params.toString()}`);
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        const data = await res.json();
        const incoming: MediaItem[] = Array.isArray(data?.items) ? data.items : [];
        if (incoming.length > 0) {
          registerMediaItems(incoming);
        }
        setInfiniteMangaItems((prev) => {
          if (incoming.length === 0 && pageNum === 1) {
            return prev.length > 0 ? prev : getSeedInfiniteItems('manga');
          }
          const base = reset && incoming.length > 0 ? [] : prev;
          const seen = new Set(base.map((m) => m.id));
          const merged = [...base];
          for (const item of incoming) {
            if (!seen.has(item.id)) {
              seen.add(item.id);
              merged.push(item);
            }
          }
          if (pageNum === 1 && selectedGenre === 'All' && selectedFormat === 'All' && merged.length > 0) {
            saveInfiniteSnapshot('manga', merged);
          }
          return merged;
        });
        setInfiniteMangaPage(pageNum);
        setInfiniteMangaHasMore(data?.hasMore !== false && incoming.length > 0);
      } catch {
        if (pageNum === 1) {
          setInfiniteMangaItems((prev) =>
            prev.length > 0 ? prev : getInitialInfiniteSnapshot('manga')
          );
        }
        setInfiniteMangaHasMore(false);
      } finally {
        setInfiniteMangaLoading(false);
      }
    },
    [isOnline, registerMediaItems, selectedFormat, selectedGenre]
  );

  useEffect(() => {
    if (selectedFormat === 'Offline' || !isOnline) {
      setInfiniteMangaHasMore(false);
      setInfiniteMangaLoading(false);
      return;
    }
    if (selectedFormat === 'All' && selectedGenre === 'All') {
      setInfiniteMangaItems((prev) =>
        prev.length > 0 ? prev : getInitialInfiniteSnapshot('manga')
      );
    } else {
      setInfiniteMangaItems([]);
    }
    setInfiniteMangaPage(1);
    setInfiniteMangaHasMore(true);
    void loadInfiniteMangaPage(1, true);
  }, [isOnline, loadInfiniteMangaPage, selectedFormat, selectedGenre]);

  useEffect(() => {
    if (selectedFormat === 'Offline' || !isOnline) return;
    const node = mangaSentinelRef.current;
    if (!node || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting && !infiniteMangaLoading && infiniteMangaHasMore) {
          void loadInfiniteMangaPage(infiniteMangaPage + 1, false);
        }
      },
      { rootMargin: '420px' }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [infiniteMangaLoading, infiniteMangaHasMore, infiniteMangaPage, isOnline, loadInfiniteMangaPage, selectedFormat]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setHeroIndex((prev) => (prev + 1) % Math.max(1, heroItems.length));
    }, 5500);
    return () => window.clearInterval(timer);
  }, [heroIndex, heroItems.length]);

  const activeHero = heroItems[heroIndex] || heroItems[0];

  const filterShelf = (list: MediaItem[], enforceType?: MediaType) => {
    return list.filter((item) => {
      if (selectedFormat !== 'All' && item.mediaType !== selectedFormat) return false;
      if (enforceType && selectedFormat === 'All' && item.mediaType !== enforceType) {
        // Keep section focused when 'All' is chosen
      }
      if (
        selectedGenre !== 'All' &&
        !item.genres.some((g) => g.toLowerCase() === selectedGenre.toLowerCase())
      ) {
        return false;
      }
      return true;
    });
  };

  const filteredLatest = useMemo(
    () => filterShelf(latestReleases),
    [latestReleases, selectedFormat, selectedGenre]
  );
  const filteredManhwa = useMemo(
    () => filterShelf(manhwaList, 'Manhwa'),
    [manhwaList, selectedFormat, selectedGenre]
  );
  const filteredManga = useMemo(
    () => filterShelf(mangaList, 'Manga'),
    [mangaList, selectedFormat, selectedGenre]
  );
  const filteredManhua = useMemo(
    () => filterShelf(manhuaList, 'Manhua'),
    [manhuaList, selectedFormat, selectedGenre]
  );
  const filteredComics = useMemo(
    () => filterShelf(comicsList, 'Comic'),
    [comicsList, selectedFormat, selectedGenre]
  );

  const continueReading = useMemo(() => {
    const known = [...heroItems, ...latestReleases, ...manhwaList, ...mangaList, ...manhuaList, ...comicsList, ...WORLDWIDE_CATALOG];
    return Object.values(progress)
      .filter((p) => isReadableMediaType(p.mediaType))
      .sort((a, b) => b.updatedAtMs - a.updatedAtMs)
      .map((prog) => {
        const match = known.find((m) => m.id === prog.mediaId);
        const item: MediaItem = match || {
          id: prog.mediaId,
          title: prog.title,
          mediaType: prog.mediaType,
          origin: prog.origin,
          year: 2026,
          status: 'Ongoing',
          studioOrAuthor: 'soraka.tv Archive',
          rating: 8.8,
          ratingCount: 150,
          popularity: 500,
          genres: prog.genres,
          synopsis: '',
          coverUrl: prog.coverUrl,
          bannerUrl: prog.coverUrl,
          audioLanguages: [],
          subtitleLanguages: ['English', 'Bangla'],
          resolutions: [],
          episodeCount: 0,
          chapterCount: 48,
          sourceLabel: 'Resume Reading',
        };
        return { item, prog };
      });
  }, [heroItems, latestReleases, mangaList, manhuaList, manhwaList, progress]);

  const mangaSuggestionCatalog = useMemo(() => {
    const map = new Map<string, MediaItem>();
    const sources = [
      ...heroItems,
      ...latestReleases,
      ...manhwaList,
      ...mangaList,
      ...manhuaList,
      ...comicsList,
      ...infiniteMangaItems,
      ...WORLDWIDE_CATALOG,
      ...Object.values(extraCatalogItems),
    ];
    for (const m of sources) {
      if (isReadableMediaType(m.mediaType) && !map.has(m.id)) {
        map.set(m.id, m);
      }
    }
    return Array.from(map.values());
  }, [
    comicsList,
    extraCatalogItems,
    heroItems,
    infiniteMangaItems,
    latestReleases,
    mangaList,
    manhuaList,
    manhwaList,
  ]);

  const handleMangaSurpriseMe = useCallback(() => {
    const picked = pickSurpriseMedia(mangaSuggestionCatalog, {
      genre: selectedGenre,
      mediaTypes:
        selectedFormat !== 'All' && selectedFormat !== 'Offline'
          ? [selectedFormat]
          : ['Manga', 'Manhwa', 'Manhua', 'Comic'],
    });
    if (picked) {
      onSelectMedia(picked);
    }
  }, [mangaSuggestionCatalog, onSelectMedia, selectedFormat, selectedGenre]);

  return (
    <div className="pb-12 xl:pb-14 space-y-10 animate-fade-in">
      {/* Dedicated Manga & Manhwa Hero Spotlight Carousel (collapsed in Offline Vault tab) */}
      {selectedFormat !== 'Offline' && (
      <section className="relative min-h-[500px] sm:min-h-[580px] lg:min-h-[620px] flex items-end overflow-hidden border-b border-white/[0.07] group">
        {heroItems.map((item, idx) => {
          const isActive = idx === heroIndex;
          return (
            <div
              key={item.id}
              className={`absolute inset-0 transition-all duration-1000 ease-[cubic-bezier(0.16,1,0.3,1)] ${
                isActive
                  ? 'opacity-100 scale-100 z-10 pointer-events-auto'
                  : 'opacity-0 scale-[1.06] z-0 pointer-events-none'
              }`}
            >
              <MediaPoster
                src={item.bannerUrl || item.coverUrl}
                alt={`${item.title} comic artwork`}
                title={item.title}
                origin={item.origin}
                mediaType={item.mediaType}
                className={`absolute inset-0 w-full h-full object-cover object-center ${
                  isActive ? 'animate-ken-burns' : 'scale-105'
                }`}
              />
              <div
                aria-hidden="true"
                className="absolute inset-0 bg-gradient-to-t from-[#050508] via-[#050508]/64 to-black/32"
              />
              <div
                aria-hidden="true"
                className="absolute inset-0 bg-gradient-to-r from-[#050508]/95 via-[#050508]/58 to-[#050508]/18"
              />
            </div>
          );
        })}

        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 -left-24 w-[32rem] h-[32rem] rounded-full z-10 opacity-70"
          style={{
            background:
              'radial-gradient(circle, rgba(var(--soraka-accent-rgb), 0.26) 0%, transparent 72%)',
          }}
        />

        <div className="relative z-20 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 pt-16 pb-10 sm:pt-20 sm:pb-12 space-y-8">
          <div className="grid grid-cols-1 lg:grid-cols-[1fr_auto] items-end gap-8 lg:gap-12">
            <div key={activeHero.id} className="space-y-4 sm:space-y-5 max-w-2xl">
              <div className="soraka-hero-reveal flex flex-wrap items-center gap-3">
                <span className="inline-flex items-center gap-2 text-xs font-mono-nums font-bold uppercase tracking-[0.16em] text-[var(--soraka-accent-2)]">
                  <span className="soraka-live-dot" aria-hidden="true" />
                  <span>
                    {String(heroIndex + 1).padStart(2, '0')} / {String(heroItems.length).padStart(2, '0')} · COMICS
                  </span>
                </span>
                <span aria-hidden="true" className="hidden sm:inline-block w-6 h-px bg-white/25" />
                <span className="text-xs sm:text-sm text-[#E2E6F0] font-medium">
                  {activeHero.origin} · {activeHero.mediaType} · {activeHero.chapterCount || 100}+ Ch
                </span>
                <span className="inline-flex items-center gap-1 text-xs font-mono-nums font-bold text-white">
                  <Star className="w-3.5 h-3.5 text-[var(--soraka-accent-2)] fill-[var(--soraka-accent-2)]" aria-hidden="true" />
                  <span>{activeHero.rating.toFixed(1)}</span>
                </span>
              </div>

              <h1
                className="soraka-hero-reveal soraka-hero-delay-1 font-display font-black text-white tracking-[-0.03em] text-balance leading-[1.06] line-clamp-2 sm:line-clamp-3 drop-shadow-[0_6px_28px_rgba(0,0,0,0.65)]"
                style={{ fontSize: 'clamp(1.95rem, 3.75vw, 3.35rem)' }}
              >
                {activeHero.title}
              </h1>

              <p className="soraka-hero-reveal soraka-hero-delay-2 text-sm sm:text-[15px] text-[#D7DBE6]/90 max-w-xl leading-relaxed line-clamp-3">
                {activeHero.synopsis}
              </p>

              <div className="soraka-hero-reveal soraka-hero-delay-3 flex flex-wrap items-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() =>
                    onRead(activeHero, progress[activeHero.id]?.chapterNumber || 1)
                  }
                  className="soraka-btn-primary px-6 sm:px-7 py-3.5 text-sm rounded-2xl flex items-center gap-2.5 min-h-[46px]"
                >
                  <BookOpen className="w-4 h-4" aria-hidden="true" />
                  <span>
                    {progress[activeHero.id]?.chapterNumber
                      ? `${t.resumeCh} ${progress[activeHero.id].chapterNumber}`
                      : t.readCh1}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => onSelectMedia(activeHero)}
                  className="soraka-btn-glass px-6 py-3.5 text-sm font-semibold rounded-2xl min-h-[46px]"
                >
                  {t.chaptersReviews}
                </button>
                <button
                  type="button"
                  onClick={onSwitchToAnimeMode}
                  className="px-4 py-3.5 rounded-2xl text-xs font-semibold text-[#E2E6F0]/85 hover:text-white transition-colors flex items-center gap-1.5"
                >
                  <Tv className="w-4 h-4 text-[var(--soraka-accent)]" aria-hidden="true" />
                  <span>{t.switchToAnime}</span>
                </button>
              </div>
            </div>

            <div className="hidden lg:flex flex-col items-end shrink-0">
              <button
                type="button"
                onClick={() => onSelectMedia(activeHero)}
                aria-label={`Inspect ${activeHero.title}`}
                className="soraka-hero-poster-float relative group/poster w-[205px] xl:w-[228px] aspect-[3/4] rounded-2xl overflow-hidden shadow-[0_28px_70px_rgba(0,0,0,0.72),0_0_40px_rgba(var(--soraka-accent-rgb),0.28)] ring-1 ring-white/15 focus-visible:outline-2 focus-visible:outline-[#d946ef]"
              >
                <MediaPoster
                  key={activeHero.id}
                  src={activeHero.coverUrl}
                  fallbackSrc={activeHero.bannerUrl}
                  alt={`${activeHero.title} comic cover`}
                  title={activeHero.title}
                  origin={activeHero.origin}
                  mediaType={activeHero.mediaType}
                  eager
                  className="w-full h-full object-cover transition-transform duration-700 group-hover/poster:scale-105"
                />
                <div
                  aria-hidden="true"
                  className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-white/10"
                />
                <div className="absolute bottom-3 left-3 right-3 flex items-center justify-between text-[11px] font-bold text-white">
                  <span className="truncate">{activeHero.studioOrAuthor || activeHero.mediaType}</span>
                  <span className="px-1.5 py-0.5 rounded bg-black/50 backdrop-blur-md text-[10px] font-mono-nums">
                    {activeHero.chapterCount ? `${activeHero.chapterCount} CH` : activeHero.status}
                  </span>
                </div>
              </button>
            </div>
          </div>

          <div className="flex items-center justify-between gap-4 pt-2 border-t border-white/[0.08]">
            <div className="flex items-center gap-2 sm:gap-3 flex-1 max-w-md">
              {heroItems.map((item, idx) => {
                const isCurrent = idx === heroIndex;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setHeroIndex(idx)}
                    aria-label={`Go to trending comic slide ${idx + 1}: ${item.title}`}
                    aria-current={isCurrent ? 'true' : undefined}
                    className="group/seg flex-1 py-2.5 cursor-pointer"
                  >
                    <span className="block h-[3px] w-full rounded-full bg-white/18 overflow-hidden group-hover/seg:bg-white/30 transition-colors">
                      {isCurrent && (
                        <span
                          key={`manga-fill-${item.id}-${heroIndex}`}
                          className="soraka-slide-progress-fill block h-full w-full rounded-full"
                        />
                      )}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  setHeroIndex((prev) => (prev - 1 + heroItems.length) % heroItems.length)
                }
                className="w-10 h-10 flex items-center justify-center rounded-full soraka-btn-glass"
                aria-label="Previous trending comic"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() =>
                  setHeroIndex((prev) => (prev + 1) % heroItems.length)
                }
                className="w-10 h-10 flex items-center justify-center rounded-full soraka-btn-glass"
                aria-label="Next trending comic"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      </section>
      )}

      {/* Manga & Manhwa Search & Format/Genre Filters */}
      <section className={`max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-5 ${selectedFormat === 'Offline' ? 'pt-6 sm:pt-8' : ''}`}>
        <InstantSearchBar
          variant="card"
          leftBadgeLabel="Reader Mode"
          onSubmitQuery={(submitted) => onOpenSearch(submitted)}
          onSelectSuggestion={onSelectMedia}
          onSurpriseMe={handleMangaSurpriseMe}
          catalog={mangaSuggestionCatalog}
          suggestionTypes={['Manga', 'Manhwa', 'Manhua', 'Comic']}
          isBn={locale === 'bn'}
          submitLabel={locale === 'bn' ? 'কমিক খুঁজুন' : 'Search Comics'}
          ariaLabel="Search manga, manhwa, and manhua"
          placeholder="Search Solo Leveling, One Piece, Chainsaw Man, Omniscient Reader, Eleceed..."
        />

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Comic format filter">
            {(['All', 'Manhwa', 'Manga', 'Manhua', 'Comic'] as const).map((fmt) => {
              const active = selectedFormat === fmt;
              return (
                <button
                  key={fmt}
                  type="button"
                  onClick={() => setSelectedFormat(fmt)}
                  className={`px-4 py-2 text-xs font-semibold rounded-xl whitespace-nowrap transition-all min-h-[38px] ${
                    active
                      ? 'bg-gradient-to-r from-[#d946ef] to-[#7c3aed] text-white shadow-[0_0_16px_rgba(168,85,247,0.4)]'
                      : 'bg-[#0e0b16] text-[#9BA1AE] hover:text-white border border-white/[0.08]'
                  }`}
                >
                  {fmt === 'All' ? 'All Formats' : fmt === 'Comic' ? 'Global Comics' : fmt}
                </button>
              );
            })}

            <button
              type="button"
              onClick={() => setSelectedFormat(selectedFormat === 'Offline' ? 'All' : 'Offline')}
              className={`px-3.5 py-2 text-xs font-semibold rounded-xl whitespace-nowrap transition-all min-h-[38px] flex items-center gap-1.5 ${
                selectedFormat === 'Offline'
                  ? 'bg-gradient-to-r from-[#d946ef] to-[#7c3aed] text-white shadow-[0_0_16px_rgba(217,70,239,0.45)]'
                  : 'bg-[#120b22] text-[#c084fc] hover:text-white border border-[#a855f7]/35 hover:bg-[#1a1130]'
              }`}
            >
              <HardDriveDownload className="w-3.5 h-3.5 text-[#d946ef]" />
              <span>Offline ({offlineChapters.length})</span>
            </button>
          </div>

          <div className="flex items-center gap-2.5 self-start sm:self-auto">
            <SmartDropdown
              ariaLabel="Filter manga by genre"
              value={selectedGenre}
              onChange={setSelectedGenre}
              minMenuWidth={200}
              options={[
                { value: 'All', label: 'All Genres' },
                ...ALL_GENRES.map((g) => ({ value: g, label: g })),
              ]}
            />
            <button
              type="button"
              onClick={() => setRefreshTick((t) => t + 1)}
              aria-label="Refresh latest manga chapters"
              className="p-2.5 rounded-xl bg-[#0e0b16] hover:bg-[#191229] text-[#c084fc] border border-white/[0.1] hover:border-[#a855f7]/50 transition-colors min-h-[42px] min-w-[42px] flex items-center justify-center"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            </button>
          </div>
        </div>
      </section>

      {selectedFormat === 'Offline' ? (
        <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-6 animate-fade-in">
          <div className="flex flex-wrap items-center justify-between gap-4 p-4 sm:p-5 rounded-2xl bg-[#0e0b16] border border-[#a855f7]/35 shadow-[0_10px_35px_rgba(0,0,0,0.6)]">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-[#d946ef] to-[#7c3aed] flex items-center justify-center text-white shrink-0 shadow-[0_0_24px_rgba(217,70,239,0.4)]">
                <HardDriveDownload className="w-5 h-5" />
              </div>
              <div>
                <h2 className="font-display text-lg sm:text-xl font-extrabold text-white flex items-center gap-2">
                  <span>Offline Reading Vault</span>
                  <span className="text-xs font-mono-nums px-2.5 py-0.5 rounded-full bg-[#a855f7]/25 text-[#f0abfc] border border-[#a855f7]/40">
                    {offlineChapters.length} cached
                  </span>
                </h2>
                <p className="text-xs text-[#9BA1AE]">
                  These chapters are cached strictly inside your device for seamless reading anytime without internet.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setSelectedFormat('All')}
              className="px-4 py-2 rounded-xl bg-[#171126] hover:bg-[#251b3d] text-xs font-semibold text-[#f0abfc] border border-[#a855f7]/35 transition-colors"
            >
              Browse All Comics →
            </button>
          </div>

          {offlineChapters.length === 0 ? (
            <div className="p-12 text-center bg-[#0e0b16] border border-[#a855f7]/25 rounded-3xl space-y-3">
              <div className="w-14 h-14 rounded-2xl bg-[#141022] border border-[#a855f7]/30 flex items-center justify-center text-[#c084fc] mx-auto">
                <HardDriveDownload className="w-7 h-7" />
              </div>
              <p className="text-base font-bold text-white">No chapters cached offline yet</p>
              <p className="text-xs sm:text-sm text-[#9BA1AE] max-w-md mx-auto">
                Open any Manga or Manhwa detail page and click &ldquo;Save&rdquo; next to any chapter to cache its pages locally for offline reading.
              </p>
              <button
                type="button"
                onClick={() => setSelectedFormat('All')}
                className="soraka-btn-primary px-5 py-2.5 rounded-xl text-xs sm:text-sm font-bold text-white inline-flex items-center gap-2 mt-2"
              >
                <BookOpen className="w-4 h-4" />
                <span>Explore Manga & Manhwa</span>
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {offlineChapters.map((rec) => {
                const found =
                  extraCatalogItems[rec.mediaId] ||
                  WORLDWIDE_CATALOG.find((m) => m.id === rec.mediaId);
                const mediaItem: MediaItem = found || {
                  id: rec.mediaId,
                  title: rec.title,
                  mediaType: rec.mediaType,
                  origin: rec.origin,
                  year: 2026,
                  status: 'Ongoing',
                  studioOrAuthor: 'soraka.tv Archive',
                  rating: 9.0,
                  ratingCount: 1200,
                  popularity: 800,
                  genres: ['Action', 'Fantasy'],
                  synopsis: rec.title,
                  coverUrl: rec.coverUrl,
                  bannerUrl: rec.coverUrl,
                  audioLanguages: [],
                  subtitleLanguages: ['English', 'Bangla'],
                  resolutions: [],
                  episodeCount: 0,
                  chapterCount: Math.max(1, rec.chapterNumber),
                  sourceLabel: 'Offline Vault',
                  episodes: [],
                  chapters: [],
                };
                return (
                  <div
                    key={rec.key}
                    className="p-4 rounded-2xl bg-[#0e0b16] border border-[#a855f7]/30 flex items-center gap-4 hover:border-[#d946ef]/50 transition-all shadow-lg"
                  >
                    <div className="w-16 h-22 rounded-xl overflow-hidden bg-[#141022] shrink-0 border border-white/10">
                      <MediaPoster
                        src={rec.coverUrl}
                        alt={rec.title}
                        title={rec.title}
                        origin={rec.origin}
                        mediaType={rec.mediaType}
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <div className="min-w-0 flex-1 space-y-1">
                      <p className="text-sm font-bold text-white truncate">{rec.title}</p>
                      <p className="text-xs text-[#c084fc] font-semibold truncate">
                        Chapter {rec.chapterNumber}: {rec.chapterTitle}
                      </p>
                      <p className="text-[11px] text-[#9BA1AE] font-mono-nums">
                        {rec.pages.length} pages · Cached on device
                      </p>
                      <div className="pt-2 flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => onRead(mediaItem, rec.chapterNumber)}
                          className="soraka-btn-primary px-3.5 py-1.5 text-xs font-bold rounded-xl text-white flex items-center gap-1.5 min-h-[32px]"
                        >
                          <BookOpen className="w-3.5 h-3.5" />
                          <span>Read Offline</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onSelectMedia(mediaItem)}
                          className="px-3 py-1.5 text-xs font-medium rounded-xl bg-[#171126] hover:bg-[#251b3d] text-[#CBD0DA] border border-white/10 min-h-[32px]"
                        >
                          Details
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      ) : (
        <>
          {/* Continue Reading */}
          {continueReading.length > 0 && (
            <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-4">
              <h2 className="font-display text-xl sm:text-2xl font-extrabold text-[#F4F5F7]">
                {t.continueTitle}
              </h2>
          <div className="soraka-card-grid grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4 sm:gap-6">
            {continueReading.slice(0, 6).map(({ item, prog }) => (
              <MediaCard
                key={item.id}
                item={item}
                progress={prog}
                onRemove={(it) => void removeProgressBookmark(it.id)}
                removeLabel={`Remove ${item.title} from Continue Reading`}
                onSelect={(it) => onRead(it, prog.chapterNumber || 1)}
              />
            ))}
          </div>
        </section>
      )}

      {/* Auto-Updated Latest Chapters Shelf */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-4">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <Flame className="w-5 h-5 text-[#d946ef]" aria-hidden="true" />
            <div>
              <h2 className="font-display text-xl sm:text-2xl font-extrabold text-[#F4F5F7]">
                {t.latestChapters}
              </h2>
              <p className="text-xs sm:text-sm text-[#9BA1AE] mt-0.5">
                {t.latestChaptersSub}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onOpenSearch('')}
            className="text-xs sm:text-sm font-medium text-[#c084fc] hover:text-white shrink-0"
          >
            {t.browseAll}
          </button>
        </div>

        {loading && filteredLatest.length === 0 ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4 sm:gap-6">
            {Array.from({ length: 6 }).map((_, i) => (
              <div
                key={i}
                className="aspect-[3/4] rounded-2xl bg-[#0e0b16] animate-pulse border border-[#a855f7]/15"
              />
            ))}
          </div>
        ) : filteredLatest.length === 0 ? (
          <div className="bg-[#0e0b16] border border-white/[0.08] rounded-xl p-6 text-sm text-[#9BA1AE]">
            No latest releases matched your selected filter.
          </div>
        ) : (
          <div className="soraka-card-grid grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4 sm:gap-6">
            {filteredLatest.slice(0, 12).map((item) => (
              <MediaCard
                key={item.id}
                item={item}
                progress={progress[item.id]}
                onSelect={onSelectMedia}
              />
            ))}
          </div>
        )}
      </section>

      {/* Trending Korean Manhwa */}
      {(loading || filteredManhwa.length > 0) && (
        <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-4">
          <div>
            <h2 className="font-display text-xl sm:text-2xl font-extrabold text-[#F4F5F7]">
              {t.trendingManhwa}
            </h2>
            <p className="text-xs sm:text-sm text-[#9BA1AE] mt-0.5">
              Full-color vertical scroll webtoons updated automatically.
            </p>
          </div>
          {loading && filteredManhwa.length === 0 ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4 sm:gap-6">
              {Array.from({ length: 6 }).map((_, i) => (
                <div
                  key={i}
                  className="aspect-[3/4] rounded-2xl bg-[#0e0b16] animate-pulse border border-[#a855f7]/15"
                />
              ))}
            </div>
          ) : (
            <div className="soraka-card-grid grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4 sm:gap-6">
              {filteredManhwa.slice(0, 12).map((item) => (
                <MediaCard
                  key={item.id}
                  item={item}
                  progress={progress[item.id]}
                  onSelect={onSelectMedia}
                />
              ))}
            </div>
          )}
        </section>
      )}

      {/* Popular Japanese Manga */}
      {(loading || filteredManga.length > 0) && (
        <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-4">
          <div>
            <h2 className="font-display text-xl sm:text-2xl font-extrabold text-[#F4F5F7]">
              {t.popularManga}
            </h2>
            <p className="text-xs sm:text-sm text-[#9BA1AE] mt-0.5">
              Top serialized Japanese manga with multi-chapter reader support.
            </p>
          </div>
          {loading && filteredManga.length === 0 ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4 sm:gap-6">
              {Array.from({ length: 6 }).map((_, i) => (
                <div
                  key={i}
                  className="aspect-[3/4] rounded-2xl bg-[#0e0b16] animate-pulse border border-[#a855f7]/15"
                />
              ))}
            </div>
          ) : (
            <div className="soraka-card-grid grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4 sm:gap-6">
              {filteredManga.slice(0, 12).map((item) => (
                <MediaCard
                  key={item.id}
                  item={item}
                  progress={progress[item.id]}
                  onSelect={onSelectMedia}
                />
              ))}
            </div>
          )}
        </section>
      )}

      {/* Chinese Manhua */}
      {filteredManhua.length > 0 && (
        <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-4">
          <div>
            <h2 className="font-display text-xl sm:text-2xl font-extrabold text-[#F4F5F7]">
              {t.trendingManhua}
            </h2>
            <p className="text-xs sm:text-sm text-[#9BA1AE] mt-0.5">
              Cultivation, martial arts, and fantasy serials updated live.
            </p>
          </div>
          <div className="soraka-card-grid grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4 sm:gap-6">
            {filteredManhua.slice(0, 12).map((item) => (
              <MediaCard
                key={item.id}
                item={item}
                progress={progress[item.id]}
                onSelect={onSelectMedia}
              />
            ))}
          </div>
        </section>
      )}

      {/* Global Comics Shelf */}
      {filteredComics.length > 0 && (
        <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-4">
          <div>
            <h2 className="font-display text-xl sm:text-2xl font-extrabold text-[#F4F5F7]">
              Global Comics & Graphic Novels
            </h2>
            <p className="text-xs sm:text-sm text-[#9BA1AE] mt-0.5">
              English webcomics, sci-fi graphic serials, and international comic editions.
            </p>
          </div>
          <div className="soraka-card-grid grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4 sm:gap-6">
            {filteredComics.slice(0, 12).map((item) => (
              <MediaCard
                key={item.id}
                item={item}
                progress={progress[item.id]}
                onSelect={onSelectMedia}
              />
            ))}
          </div>
        </section>
      )}

      {/* Midnight Ink Archive Decorative Banner */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="relative overflow-hidden rounded-3xl border border-[#a855f7]/40 p-6 sm:p-10 shadow-[0_24px_80px_rgba(124,58,237,0.22)]">
          <img
            src="/src/assets/images/soraka_manga_moonlight_1796372587645.jpg"
            alt="Soraka Midnight Ink Archive Library"
            className="absolute inset-0 w-full h-full object-cover opacity-60"
          />
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-r from-[#050508]/92 via-[#0e0b16]/72 to-[#160b29]/45"
          />
          <div className="relative z-10 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-6">
            <div className="max-w-xl space-y-3">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-[#a855f7]/25 border border-[#d946ef]/45 text-[11px] font-bold uppercase tracking-wider text-[#f0abfc]">
                <Sparkles className="w-3.5 h-3.5 text-[#d946ef]" />
                <span>Midnight Ink Archive · Webtoon & Manga Reader</span>
              </span>
              <h2 className="font-display text-2xl sm:text-3xl font-black text-white leading-tight">
                Vertical Webtoon Scroll, Dual-Page Manga & Offline Vault
              </h2>
              <p className="text-xs sm:text-sm text-[#CBD0DA] leading-relaxed">
                Switch cleanly between Korean Manhwa, Japanese Manga, and Chinese Manhua mirrors with live chapter recovery and endless catalog scrolling below.
              </p>
              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                {(['Manhwa', 'Manga', 'Manhua'] as const).map((fmt) => (
                  <button
                    key={fmt}
                    type="button"
                    onClick={() => setSelectedFormat(fmt)}
                    className={`px-4 py-2 rounded-xl text-xs font-bold border transition-all ${
                      selectedFormat === fmt
                        ? 'soraka-btn-primary text-white border-transparent'
                        : 'bg-[#161224]/90 hover:bg-[#231b38] text-[#e9d5ff] border-[#a855f7]/40'
                    }`}
                  >
                    {fmt}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => onOpenSearch('')}
                  className="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-xs font-semibold text-white flex items-center gap-1.5"
                >
                  <Search className="w-3.5 h-3.5" />
                  <span>Full Search</span>
                </button>
              </div>
            </div>

            <div className="flex items-center gap-4 self-center lg:self-auto shrink-0">
              <div className="rounded-2xl bg-[#0e0b16]/80 border border-[#a855f7]/40 p-3 backdrop-blur-md shadow-[0_12px_32px_rgba(217,70,239,0.3)]">
                <img
                  src="/assets/aistudio/file_00000000687082089bf9940954b8abef_6879c6e9.png"
                  alt="Soraka Manga Archive Mascot"
                  className="h-28 sm:h-32 w-auto object-contain drop-shadow-[0_8px_20px_rgba(168,85,247,0.5)]"
                />
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Endless Manga, Manhwa & Manhua Library (True Infinite Scroll) */}
      <section
        aria-label="Endless Manga Manhwa and Manhua Library"
        className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#d946ef]/30 to-[#7c3aed]/30 border border-[#a855f7]/45 flex items-center justify-center text-[#f0abfc]">
              <InfinityIcon className="w-5 h-5" aria-hidden="true" />
            </div>
            <div>
              <h2 className="font-display text-xl sm:text-2xl font-extrabold text-[#F4F5F7]">
                Endless Manga, Manhwa & Manhua Library
              </h2>
              <p className="text-xs sm:text-sm text-[#9BA1AE] mt-0.5">
                Keep scrolling to explore thousands of serialized Manga, Manhwa & Manhua chapters
              </p>
            </div>
          </div>
          <span className="px-3 py-1 rounded-lg bg-[#0e0b16] border border-[#a855f7]/30 text-xs font-mono-nums text-[#c084fc]">
            {infiniteMangaItems.length} Comics Loaded · Page {infiniteMangaPage}
          </span>
        </div>

        {infiniteMangaItems.length === 0 && infiniteMangaLoading ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4 sm:gap-6">
            {Array.from({ length: 12 }).map((_, i) => (
              <div
                key={i}
                className="aspect-[3/4] rounded-2xl bg-[#0e0b16] animate-pulse border border-[#a855f7]/15"
              />
            ))}
          </div>
        ) : (
          <div className="soraka-card-grid grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4 sm:gap-6">
            {infiniteMangaItems.map((item) => (
              <MediaCard
                key={`inf-manga-${item.id}`}
                item={item}
                progress={progress[item.id]}
                onSelect={onSelectMedia}
              />
            ))}
          </div>
        )}

        <div ref={mangaSentinelRef} className="pt-2 flex justify-center">
          {infiniteMangaHasMore && (
            <button
              type="button"
              disabled={infiniteMangaLoading}
              onClick={() => void loadInfiniteMangaPage(infiniteMangaPage + 1, false)}
              className="px-6 py-3 rounded-xl bg-[#0e0b16] hover:bg-[#191229] border border-[#a855f7]/40 text-xs sm:text-sm font-bold text-[#e9d5ff] flex items-center gap-2 transition-all"
            >
              {infiniteMangaLoading ? (
                <Loader2 className="w-4 h-4 animate-spin text-[#d946ef]" />
              ) : (
                <InfinityIcon className="w-4 h-4 text-[#d946ef]" />
              )}
              <span>
                {infiniteMangaLoading
                  ? 'Loading more comics...'
                  : 'Load More Manga & Manhwa'}
              </span>
            </button>
          )}
        </div>
      </section>
    </>
  )}
</div>
  );
}
