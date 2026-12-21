import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  ArrowUp,
  Ban,
  BookOpen,
  Cast,
  ChevronLeft,
  ChevronRight,
  Command,
  Crown,
  Infinity as InfinityIcon,
  Loader2,
  LogOut,
  Play,
  Search,
  ShieldCheck,
  Sparkles,
  Star,
  Users,
  Wand2,
} from 'lucide-react';
import { AuthGateModal } from './components/AuthGateModal';
import sorakaBrandLogo from './assets/soraka-brand-logo.png';
import { CastModal } from './components/CastModal';
import { CommandPaletteModal } from './components/CommandPaletteModal';
import { ErrorBoundary } from './components/ErrorBoundary';
import { FamilyProfileModal } from './components/FamilyProfileModal';
import { MediaCard } from './components/MediaCard';
import { MediaPoster } from './components/MediaPoster';
import { OfflineIndicator, useOnlineStatus } from './components/OfflineIndicator';
import { SubscriptionPricingModal } from './components/SubscriptionPricingModal';
import { TopNav, type AppRoute } from './components/TopNav';
import { WatchPartyLauncherModal } from './components/WatchPartyPanel';
import { UnskippableAdModal } from './components/UnskippableAdModal';
import { InstantSearchBar } from './components/InstantSearchBar';
import {
  FestivalAmbientOverlay,
  FestivalFooterLandscape,
} from './components/FestivalDecorations';

const CastReceiverView = lazy(() =>
  import('./components/CastReceiverView').then((m) => ({ default: m.CastReceiverView }))
);
const LibraryProfileView = lazy(() =>
  import('./components/LibraryProfileView').then((m) => ({ default: m.LibraryProfileView }))
);
const MangaHomeView = lazy(() =>
  import('./components/MangaHomeView').then((m) => ({ default: m.MangaHomeView }))
);
const MangaReaderModal = lazy(() =>
  import('./components/MangaReaderModal').then((m) => ({ default: m.MangaReaderModal }))
);
const MediaDetailView = lazy(() =>
  import('./components/MediaDetailView').then((m) => ({ default: m.MediaDetailView }))
);
const ReleaseScheduleView = lazy(() =>
  import('./components/ReleaseScheduleView').then((m) => ({ default: m.ReleaseScheduleView }))
);
const SearchExploreView = lazy(() =>
  import('./components/SearchExploreView').then((m) => ({ default: m.SearchExploreView }))
);
const VideoPlayerModal = lazy(() =>
  import('./components/VideoPlayerModal').then((m) => ({ default: m.VideoPlayerModal }))
);
const AdminDashboardView = lazy(() =>
  import('./components/AdminDashboardView').then((m) => ({ default: m.AdminDashboardView }))
);
const CustomizationStudioModal = lazy(() =>
  import('./components/CustomizationStudioModal').then((m) => ({
    default: m.CustomizationStudioModal,
  }))
);
const AnimeIntelligenceHub = lazy(() =>
  import('./components/AnimeIntelligenceHub').then((m) => ({ default: m.AnimeIntelligenceHub }))
);
const MatureHubView = lazy(() =>
  import('./components/MatureHubView').then((m) => ({ default: m.MatureHubView }))
);


import { I18nProvider, useI18n } from './context/I18nContext';
import { PlatformProvider, usePlatform } from './context/PlatformContext';
import { ALL_GENRES, WORLDWIDE_CATALOG } from './data/catalog';
import { ALL_VISUAL_GENRES } from './data/profileCustomization';
import { isEpisodeAllowed } from './data/subscriptions';
import type { MediaItem, SearchMode } from './types/media';
import { AgeVerificationModal } from './components/AgeVerificationModal';
import { filterHomepageSfwItems, isAdultMediaItem } from './utils/ageVerification';
import { makeChapterAdKey, makeEpisodeAdKey } from './utils/adGate';
import { buildReleaseNotifications, type ReleaseNotification } from './utils/notifications';
import { useSmartPushNotifications } from './hooks/useSmartPushNotifications';
import { isReadableMediaType } from './utils/progress';
import { formatAuthGateReason } from './utils/authGuard';
import { isItemAllowedForProfile } from './utils/familyProfiles';
import type { ScheduleEntry } from './utils/scheduleHelpers';
import { buildWatchPartyFallbackMediaItem, type WatchPartyRoomState } from './utils/watchParty';
import { canReadChapterOffline } from './utils/offlineChapters';
import { pickSurpriseMedia } from './utils/searchExperience';
import { useLiveCatalogOverrides } from './hooks/useLiveCatalogOverrides';
import { applyLiveCatalogToFeed } from './utils/adminCatalog';
import { generateRandomAnimeTheme, loadGoogleFontFamily } from './utils/customization';
import { playUiSound } from './utils/soundFx';
import { useGlobalUiEffects } from './hooks/useGlobalUiEffects';
import { AmbientCanvasLayer } from './components/AmbientCanvasLayer';
import { TopTenRankedRail } from './components/TopTenRankedRail';
import { MoodDiscoveryBar } from './components/MoodDiscoveryBar';
import {
  getInitialHomeFeedSnapshot,
  getInitialInfiniteSnapshot,
  getSeedInfiniteItems,
  saveHomeFeedCache,
  saveInfiniteSnapshot,
} from './utils/resilientFeeds';

function SorakaPlatformApp() {
  useGlobalUiEffects();
  const { t, locale, toggleLocale } = useI18n();
  const {
    user,
    isSuperAdmin,
    canAccessAdminConsole,
    ageVerified18,
    authReady,
    accountStatus,
    signOutUser,
    library,
    progress,
    recommendations,
    extraCatalogItems,
    readNotificationIds,
    subscription,
    pricingModalState,
    openPricingModal,
    closePricingModal,
    openCastModal,
    activeReceiverCode,
    tvDisplayMode,
    enterCastReceiver,
    exitCastReceiver,
    activeFamilyProfile,
    familyModalOpen,
    closeFamilyModal,
    activeWatchPartyCode,
    setActiveWatchPartyCode,
    watchPartyLauncherOpen,
    openWatchPartyLauncher,
    closeWatchPartyLauncher,
    registerMediaItems,
    markNotificationRead,
    markAllNotificationsRead,
    effectiveSiteTheme,
    updateDiyCustomization,
    openCustomizationStudio,
    showMatureNavLink,
    adConfig,
    isAdFreeUser,
    isContentAdUnlocked,
    requestAdUnlock,
    removeProgressBookmark,
    offlineChapters,
  } = usePlatform();
  const isOnline = useOnlineStatus();
  const verifiedAdminEmail = isSuperAdmin ? user?.email : null;
  const [route, setRoute] = useState<AppRoute>('discover');
  const [selectedMedia, setSelectedMedia] = useState<MediaItem | null>(null);
  const [pendingAdultMedia, setPendingAdultMedia] = useState<MediaItem | null>(null);
  const [searchMode, setSearchMode] = useState<SearchMode>('universal');
  const [quickQuery, setQuickQuery] = useState('');
  const [selectedGenreTab, setSelectedGenreTab] = useState<string>('All');
  const initialHomeSnapshot = useMemo(() => getInitialHomeFeedSnapshot(), []);
  const [ongoingAnime, setOngoingAnime] = useState<MediaItem[]>(initialHomeSnapshot.ongoing);
  const [completedAnime, setCompletedAnime] = useState<MediaItem[]>(initialHomeSnapshot.completed);
  const [liveManga, setLiveManga] = useState<MediaItem[]>(initialHomeSnapshot.manga);
  const {
    overrides: liveCatalogOverrides,
    version: liveCatalogVersion,
    connected: liveCatalogConnected,
  } = useLiveCatalogOverrides();
  const [scheduleEntries, setScheduleEntries] = useState<ScheduleEntry[]>([]);
  const [loadingHomeFeed, setLoadingHomeFeed] = useState<boolean>(
    initialHomeSnapshot.ongoing.length === 0
  );
  const [deepLinkHandled, setDeepLinkHandled] = useState<boolean>(false);

  const [authGateData, setAuthGateData] = useState<{
    open: boolean;
    reason?: string;
    targetTitle?: string;
    pendingAction?: () => void;
  }>({ open: false });

  const [playerState, setPlayerState] = useState<{
    item: MediaItem;
    episodeNumber: number;
    partyCode?: string | null;
    autoOpenWatchParty?: boolean;
    autoCreateWatchParty?: boolean;
  } | null>(null);

  const [readerState, setReaderState] = useState<{
    item: MediaItem;
    chapterNumber: number;
  } | null>(null);
  const [showBackToTop, setShowBackToTop] = useState(false);
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const scrollProgressRef = useRef<HTMLDivElement | null>(null);
  const genreRibbonRef = useRef<HTMLDivElement | null>(null);
  const genreExploreRef = useRef<HTMLElement | null>(null);
  const handledPartyCodesRef = useRef<Set<string>>(new Set());
  const animeSentinelRef = useRef<HTMLDivElement | null>(null);

  const [infiniteAnimeItems, setInfiniteAnimeItems] = useState<MediaItem[]>(() =>
    getInitialInfiniteSnapshot('anime')
  );
  const [infiniteAnimePage, setInfiniteAnimePage] = useState(1);
  const [infiniteAnimeHasMore, setInfiniteAnimeHasMore] = useState(true);
  const [infiniteAnimeLoading, setInfiniteAnimeLoading] = useState(false);

  // Silent /admin URL guard: unauthorized users are silently redirected to / with zero 403 UI
  useEffect(() => {
    if (!authReady) return;
    const isAdminUrl = window.location.pathname.toLowerCase().startsWith('/admin');
    if (isAdminUrl) {
      if (canAccessAdminConsole) {
        setRoute('admin');
      } else {
        setRoute('discover');
        try {
          window.history.replaceState({}, '', '/');
        } catch {
          // ignore history error
        }
      }
    } else if (route === 'admin' && !canAccessAdminConsole) {
      setRoute('discover');
      try {
        window.history.replaceState({}, '', '/');
      } catch {
        // ignore history error
      }
    }
  }, [authReady, canAccessAdminConsole, route]);

  useEffect(() => {
    let rafId = 0;
    const updateProgress = () => {
      rafId = 0;
      const scrollY = window.scrollY;
      setShowBackToTop((prev) => (prev === scrollY > 520 ? prev : scrollY > 520));
      const bar = scrollProgressRef.current;
      if (bar) {
        const maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
        const ratio = Math.min(1, Math.max(0, scrollY / maxScroll));
        bar.style.transform = `scaleX(${ratio.toFixed(4)})`;
      }
    };
    const onScroll = () => {
      if (!rafId) {
        rafId = window.requestAnimationFrame(updateProgress);
      }
    };
    updateProgress();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, []);

  const isMediaOverlayOpen = Boolean(playerState || readerState);

  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    if (isMediaOverlayOpen) {
      document.documentElement.setAttribute('data-soraka-media-open', 'true');
      document.body.style.overflow = 'hidden';
    } else {
      document.documentElement.removeAttribute('data-soraka-media-open');
    }
    return () => {
      document.documentElement.removeAttribute('data-soraka-media-open');
      document.body.style.overflow = prevOverflow;
    };
  }, [isMediaOverlayOpen]);

  useEffect(() => {
    const onShortcut = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandPaletteOpen((prev) => {
          const next = !prev;
          if (!next) playUiSound('close');
          return next;
        });
      }
    };
    window.addEventListener('keydown', onShortcut);
    return () => window.removeEventListener('keydown', onShortcut);
  }, []);

  // Open-Browse Policy: Guests can scroll, explore, and search freely with zero timer popups.
  // Once a guest signs in via the Auth Gate (after clicking an anime, movie, manga, or library),
  // immediately close the modal and execute their pending action seamlessly.
  useEffect(() => {
    if (!user) return;
    if (authGateData.pendingAction) {
      const act = authGateData.pendingAction;
      setAuthGateData({ open: false });
      act();
    } else if (authGateData.open) {
      setAuthGateData({ open: false });
    }
  }, [user, authGateData.open, authGateData.pendingAction]);

  const defaultTrendingHeroItems: MediaItem[] = [
    {
      id: 'anilist-151807-Solo-Leveling',
      title: 'Solo Leveling',
      nativeTitle: '俺だけレベルアップな件',
      aliases: ['Ore dake Level Up na Ken'],
      mediaType: 'Anime',
      origin: 'Korean',
      year: 2024,
      status: 'Ongoing',
      studioOrAuthor: 'A-1 Pictures',
      rating: 9.5,
      ratingCount: 15400,
      popularity: 999,
      genres: ['Action', 'Adventure', 'Dark Fantasy', 'Dungeon'],
      synopsis:
        'In a world where hunters with magical powers battle deadly monsters, a weak hunter named Sung Jinwoo is dangerously close to death when a mysterious quest window opens before him.',
      coverUrl: 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx151807-it355ZgzquUd.png',
      bannerUrl: 'https://s4.anilist.co/file/anilistcdn/media/anime/banner/151807-37yfQA3ym8PA.jpg',
      audioLanguages: ['Japanese', 'English', 'Bangla', 'Korean', 'Spanish'],
      subtitleLanguages: ['English', 'Bangla'],
      resolutions: ['Auto', '2160p', '1080p', '720p'],
      episodeCount: 24,
      chapterCount: 0,
      sourceLabel: 'Now Trending #1',
      trailerYoutubeId: 'HkIKAnwLZCw',
    },
    {
      id: 'anilist-16498-Attack-on-Titan',
      title: 'Attack on Titan Final Season',
      nativeTitle: '進撃の巨人',
      mediaType: 'Anime',
      origin: 'Japanese',
      year: 2023,
      status: 'Completed',
      studioOrAuthor: 'MAPPA',
      rating: 9.8,
      ratingCount: 42000,
      popularity: 980,
      genres: ['Action', 'Drama', 'Dark Fantasy', 'Mystery'],
      synopsis:
        'After his hometown is destroyed and his mother is killed, young Eren Jaeger vows to cleanse the earth of the giant humanoid Titans that have brought humanity to the brink of extinction.',
      coverUrl: 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx16498-buvcRTBx4NSm.jpg',
      bannerUrl: 'https://s4.anilist.co/file/anilistcdn/media/anime/banner/16498-8jpFCOcDmneX.jpg',
      audioLanguages: ['Japanese', 'English', 'Bangla'],
      subtitleLanguages: ['English', 'Bangla'],
      resolutions: ['Auto', '1080p', '720p'],
      episodeCount: 89,
      chapterCount: 0,
      sourceLabel: 'Now Trending #2',
      trailerYoutubeId: 'M_OauHnAFcI',
    },
    {
      id: 'anilist-113415-Jujutsu-Kaisen-S2',
      title: 'Jujutsu Kaisen Season 2',
      nativeTitle: '呪術廻戦',
      mediaType: 'Anime',
      origin: 'Japanese',
      year: 2023,
      status: 'Completed',
      studioOrAuthor: 'MAPPA',
      rating: 9.6,
      ratingCount: 31000,
      popularity: 975,
      genres: ['Action', 'Dark Fantasy', 'Supernatural'],
      synopsis:
        'The Shibuya Incident unfolds as sorcerers and curse users clash in a chaotic battle for Tokyo, revealing long-kept secrets and testing bonds to the limit.',
      coverUrl: 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx113415-LHBAeoZDIsnF.jpg',
      bannerUrl: 'https://s4.anilist.co/file/anilistcdn/media/anime/banner/113415-jQBSkxWAAk83.jpg',
      audioLanguages: ['Japanese', 'English', 'Bangla'],
      subtitleLanguages: ['English', 'Bangla'],
      resolutions: ['Auto', '1080p', '720p'],
      episodeCount: 23,
      chapterCount: 0,
      sourceLabel: 'Now Trending #3',
      trailerYoutubeId: 'OZX9P4eW1u0',
    },
    {
      id: 'anilist-101922-Demon-Slayer-Hashira',
      title: 'Demon Slayer: Kimetsu no Yaiba',
      nativeTitle: '鬼滅の刃',
      mediaType: 'Anime',
      origin: 'Japanese',
      year: 2024,
      status: 'Ongoing',
      studioOrAuthor: 'ufotable',
      rating: 9.4,
      ratingCount: 28000,
      popularity: 960,
      genres: ['Action', 'Fantasy', 'Supernatural', 'Historical'],
      synopsis:
        'Tanjiro Kamado joins the elite Hashira training camp to prepare for the final showdown against Muzan Kibutsuji and save his sister Nezuko.',
      coverUrl: 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx101922-WBsBl0ClmgYL.jpg',
      bannerUrl: 'https://s4.anilist.co/file/anilistcdn/media/anime/banner/101922-33MtJGsUSxga.jpg',
      audioLanguages: ['Japanese', 'English', 'Bangla'],
      subtitleLanguages: ['English', 'Bangla'],
      resolutions: ['Auto', '1080p', '720p'],
      episodeCount: 11,
      chapterCount: 0,
      sourceLabel: 'Now Trending #4',
      trailerYoutubeId: 'VQW42u0G87I',
    },
    {
      id: 'anilist-21-One-Piece',
      title: 'One Piece',
      nativeTitle: 'ワンピース',
      mediaType: 'Anime',
      origin: 'Japanese',
      year: 1999,
      status: 'Ongoing',
      studioOrAuthor: 'Toei Animation',
      rating: 9.7,
      ratingCount: 50000,
      popularity: 995,
      genres: ['Action', 'Adventure', 'Fantasy'],
      synopsis:
        'Monkey D. Luffy sets off on an epic voyage across the Grand Line with his pirate crew to find the legendary treasure known as One Piece and become the King of the Pirates.',
      coverUrl: 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx21-ELSYx3yMPcKM.jpg',
      bannerUrl: 'https://s4.anilist.co/file/anilistcdn/media/anime/banner/21-wf37VakJmZqs.jpg',
      audioLanguages: ['Japanese', 'English', 'Bangla'],
      subtitleLanguages: ['English', 'Bangla'],
      resolutions: ['Auto', '1080p', '720p'],
      episodeCount: 1100,
      chapterCount: 1110,
      sourceLabel: 'Now Trending #5',
      trailerYoutubeId: 'A8u5q_Gb1d4',
    },
  ];

  const [trendingHeroItems, setTrendingHeroItems] = useState<MediaItem[]>(() =>
    initialHomeSnapshot.trending.length >= 3
      ? initialHomeSnapshot.trending.slice(0, 5)
      : defaultTrendingHeroItems
  );
  const [currentHeroIndex, setCurrentHeroIndex] = useState(0);

  useEffect(() => {
    let active = true;
    let retryTimer: number | null = null;
    let retryCount = 0;

    async function loadHomeFeed(forceRefresh = false) {
      try {
        const res = await fetch(forceRefresh ? '/api/home-feed?refresh=1' : '/api/home-feed');
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        const data = await res.json();
        if (!active) return;

        const nextTrending: MediaItem[] = Array.isArray(data?.trending) ? data.trending : [];
        const nextOngoing: MediaItem[] = Array.isArray(data?.ongoing) ? data.ongoing : [];
        const nextCompleted: MediaItem[] = Array.isArray(data?.completed) ? data.completed : [];
        const nextManga: MediaItem[] = Array.isArray(data?.manga) ? data.manga : [];

        if (nextTrending.length >= 3) {
          setTrendingHeroItems(nextTrending.slice(0, 5));
        }
        if (nextOngoing.length > 0) setOngoingAnime(nextOngoing);
        if (nextCompleted.length > 0) setCompletedAnime(nextCompleted);
        if (nextManga.length > 0) setLiveManga(nextManga);

        const combined = [...nextTrending, ...nextOngoing, ...nextCompleted, ...nextManga];
        if (combined.length > 0) {
          registerMediaItems(combined);
          saveHomeFeedCache({
            trending: nextTrending,
            ongoing: nextOngoing,
            completed: nextCompleted,
            manga: nextManga,
            updatedAt: data?.updatedAt,
            sources: data?.sources,
          });
        } else if (retryCount < 2) {
          retryCount += 1;
          retryTimer = window.setTimeout(() => void loadHomeFeed(true), 2600 * retryCount);
        }
      } catch {
        if (active && retryCount < 2) {
          retryCount += 1;
          retryTimer = window.setTimeout(() => void loadHomeFeed(true), 2600 * retryCount);
        }
      } finally {
        if (active) setLoadingHomeFeed(false);
      }
    }

    void loadHomeFeed(false);
    const hourlySync = window.setInterval(() => {
      void loadHomeFeed(false);
    }, 30 * 60 * 1000);

    // Also fetch weekly schedule for Release Alerts & Schedule view
    fetch('/api/schedule')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!active || !Array.isArray(data?.entries)) return;
        const entries = data.entries as ScheduleEntry[];
        setScheduleEntries(entries);
        const items = entries.map((e) => e.mediaItem).filter(Boolean);
        if (items.length > 0) registerMediaItems(items);
      })
      .catch(() => {});

    return () => {
      active = false;
      if (retryTimer) window.clearTimeout(retryTimer);
      window.clearInterval(hourlySync);
    };
  }, [registerMediaItems]);

  const loadInfiniteAnimePage = useCallback(
    async (pageNum: number, reset = false) => {
      setInfiniteAnimeLoading(true);
      try {
        const params = new URLSearchParams({
          type: 'anime',
          page: String(pageNum),
          genre: selectedGenreTab,
        });
        const res = await fetch(`/api/infinite-feed?${params.toString()}`);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        const incoming: MediaItem[] = Array.isArray(data?.items) ? data.items : [];
        if (incoming.length > 0) {
          registerMediaItems(incoming);
        }
        setInfiniteAnimeItems((prev) => {
          if (incoming.length === 0 && pageNum === 1) {
            return prev.length > 0 ? prev : getSeedInfiniteItems('anime');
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
          if (pageNum === 1 && selectedGenreTab === 'All' && merged.length > 0) {
            saveInfiniteSnapshot('anime', merged);
          }
          return merged;
        });
        setInfiniteAnimePage(pageNum);
        setInfiniteAnimeHasMore(data?.hasMore !== false && incoming.length > 0);
      } catch {
        if (pageNum === 1) {
          setInfiniteAnimeItems((prev) =>
            prev.length > 0 ? prev : getInitialInfiniteSnapshot('anime')
          );
        }
      } finally {
        setInfiniteAnimeLoading(false);
      }
    },
    [registerMediaItems, selectedGenreTab]
  );

  useEffect(() => {
    if (selectedGenreTab === 'All') {
      setInfiniteAnimeItems((prev) =>
        prev.length > 0 ? prev : getInitialInfiniteSnapshot('anime')
      );
    } else {
      setInfiniteAnimeItems([]);
    }
    setInfiniteAnimePage(1);
    setInfiniteAnimeHasMore(true);
    void loadInfiniteAnimePage(1, true);
  }, [loadInfiniteAnimePage, selectedGenreTab]);

  useEffect(() => {
    if (route !== 'discover' || selectedMedia) return;
    const node = animeSentinelRef.current;
    if (!node || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting && !infiniteAnimeLoading && infiniteAnimeHasMore) {
          void loadInfiniteAnimePage(infiniteAnimePage + 1, false);
        }
      },
      { rootMargin: '420px' }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [
    route,
    selectedMedia,
    infiniteAnimeLoading,
    infiniteAnimeHasMore,
    infiniteAnimePage,
    loadInfiniteAnimePage,
  ]);

  const safeHeroItems = useMemo(() => {
    const live = applyLiveCatalogToFeed(trendingHeroItems, liveCatalogOverrides, 'sfw', {
      kindFilter: 'anime',
    });
    const filtered = live.filter((item) =>
      isItemAllowedForProfile(item, activeFamilyProfile)
    );
    return filtered.length > 0 ? filtered : live.length > 0 ? live : trendingHeroItems;
  }, [trendingHeroItems, liveCatalogOverrides, activeFamilyProfile]);

  useEffect(() => {
    const timer = setInterval(() => {
      setCurrentHeroIndex((prev) => (prev + 1) % safeHeroItems.length);
    }, 6000);
    return () => clearInterval(timer);
  }, [currentHeroIndex, safeHeroItems.length]);

  const activeHero = safeHeroItems[currentHeroIndex % safeHeroItems.length] || safeHeroItems[0];

  const allKnownItems = useMemo(() => {
    const map = new Map<string, MediaItem>();
    for (const t of trendingHeroItems) map.set(t.id, t);
    for (const m of ongoingAnime) map.set(m.id, m);
    for (const m of completedAnime) map.set(m.id, m);
    for (const m of liveManga) map.set(m.id, m);
    for (const s of scheduleEntries) {
      if (s.mediaItem) map.set(s.mediaItem.id, s.mediaItem);
    }
    for (const m of WORLDWIDE_CATALOG) map.set(m.id, m);
    for (const m of Object.values(extraCatalogItems)) map.set(m.id, m);
    return Array.from(map.values());
  }, [completedAnime, extraCatalogItems, liveManga, ongoingAnime, scheduleEntries, trendingHeroItems]);

  // Deep-link support (?media=<id>)
  useEffect(() => {
    if (deepLinkHandled) return;
    try {
      const params = new URLSearchParams(window.location.search);
      const mediaParam = params.get('media');
      if (!mediaParam) {
        setDeepLinkHandled(true);
        return;
      }
      const match = allKnownItems.find((item) => item.id === mediaParam);
      if (match) {
        setSelectedMedia(match);
        setDeepLinkHandled(true);
      }
    } catch {
      setDeepLinkHandled(true);
    }
  }, [allKnownItems, deepLinkHandled]);

  // Deep-link ?party=CODE support
  useEffect(() => {
    if (!activeWatchPartyCode || playerState) return;
    if (handledPartyCodesRef.current.has(activeWatchPartyCode)) return;
    handledPartyCodesRef.current.add(activeWatchPartyCode);

    let active = true;
    fetch(`/api/watch-party/${encodeURIComponent(activeWatchPartyCode)}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active) return;
        const room = data?.room as WatchPartyRoomState | undefined;
        if (!room) {
          setActiveWatchPartyCode(null);
          try {
            const u = new URL(window.location.href);
            u.searchParams.delete('party');
            window.history.replaceState({}, '', u.toString());
          } catch {
            // ignore URL errors
          }
          return;
        }
        const match = allKnownItems.find((m) => m.id === room.mediaId);
        const targetItem: MediaItem = match || buildWatchPartyFallbackMediaItem(room);
        const epNum = room.episodeNumber || 1;
        if (!user) {
          setAuthGateData({
            open: true,
            reason: formatAuthGateReason('watch', targetItem.title, locale, epNum),
            targetTitle: targetItem.title,
            pendingAction: () =>
              setPlayerState({
                item: targetItem,
                episodeNumber: epNum,
                partyCode: room.code,
                autoOpenWatchParty: true,
              }),
          });
        } else {
          setPlayerState({
            item: targetItem,
            episodeNumber: epNum,
            partyCode: room.code,
            autoOpenWatchParty: true,
          });
        }
      })
      .catch(() => {
        setActiveWatchPartyCode(null);
      });

    return () => {
      active = false;
    };
  }, [activeWatchPartyCode, allKnownItems, locale, playerState, setActiveWatchPartyCode, user]);

  const releaseNotifications = useMemo(
    () =>
      buildReleaseNotifications({
        library,
        progress,
        liveItems: [...ongoingAnime, ...liveManga],
        scheduleEntries,
        readIds: readNotificationIds,
      }),
    [library, liveManga, ongoingAnime, progress, readNotificationIds, scheduleEntries]
  );

  const smartPush = useSmartPushNotifications({
    locale: locale === 'bn' ? 'bn' : 'en',
    library,
    progress,
    scheduleEntries,
    trendingItems: trendingHeroItems,
  });

  const handleNotificationSelect = (notif: ReleaseNotification) => {
    markNotificationRead(notif.id);
    setSelectedMedia(notif.mediaItem);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const selectExploreGenre = useCallback((nextGenre: string) => {
    playUiSound('click');
    setSelectedGenreTab(nextGenre);
    if (nextGenre !== 'All') {
      window.setTimeout(() => {
        genreExploreRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 60);
    }
  }, []);

  const activeVisualGenre = useMemo(
    () =>
      ALL_VISUAL_GENRES.find(
        (vg) => vg.genre.toLowerCase() === selectedGenreTab.toLowerCase()
      ) || null,
    [selectedGenreTab]
  );

  const genreFilteredAnime = useMemo(() => {
    if (selectedGenreTab === 'All') return [];
    const targetLower = selectedGenreTab.toLowerCase();
    const pool = [
      ...infiniteAnimeItems,
      ...ongoingAnime,
      ...completedAnime,
      ...allKnownItems,
    ];
    const seenIds = new Set<string>();
    const seenTitles = new Set<string>();
    const matched: MediaItem[] = [];
    for (const m of pool) {
      if (isReadableMediaType(m.mediaType)) continue;
      if (isAdultMediaItem(m)) continue;
      if (!isItemAllowedForProfile(m, activeFamilyProfile)) continue;
      if (!m.genres.some((g) => g.toLowerCase() === targetLower)) continue;
      const titleKey = m.title.trim().toLowerCase();
      if (seenIds.has(m.id) || seenTitles.has(titleKey)) continue;
      seenIds.add(m.id);
      seenTitles.add(titleKey);
      matched.push(m);
    }
    return matched;
  }, [
    selectedGenreTab,
    infiniteAnimeItems,
    ongoingAnime,
    completedAnime,
    allKnownItems,
    activeFamilyProfile,
  ]);

  const filterByGenre = (list: MediaItem[]) => {
    const profileSafe = filterHomepageSfwItems(list).filter((m) =>
      isItemAllowedForProfile(m, activeFamilyProfile)
    );
    if (selectedGenreTab === 'All') return profileSafe;
    return profileSafe.filter((m) =>
      m.genres.some((g) => g.toLowerCase() === selectedGenreTab.toLowerCase())
    );
  };

  const filteredOngoing = useMemo(
    () =>
      filterByGenre(
        applyLiveCatalogToFeed(ongoingAnime, liveCatalogOverrides, 'sfw', {
          kindFilter: 'anime',
        })
      ),
    [ongoingAnime, liveCatalogOverrides, selectedGenreTab, activeFamilyProfile]
  );

  const filteredCompleted = useMemo(
    () =>
      filterByGenre(
        applyLiveCatalogToFeed(completedAnime, liveCatalogOverrides, 'sfw', {
          kindFilter: 'anime',
          injectNew: false,
        })
      ),
    [completedAnime, liveCatalogOverrides, selectedGenreTab, activeFamilyProfile]
  );

  const filteredManga = useMemo(
    () =>
      filterByGenre(
        applyLiveCatalogToFeed(liveManga, liveCatalogOverrides, 'sfw', {
          kindFilter: 'manga',
        })
      ),
    [liveManga, liveCatalogOverrides, selectedGenreTab, activeFamilyProfile]
  );

  const topTenItems = useMemo(() => {
    const merged = [...safeHeroItems, ...filteredOngoing, ...filteredCompleted];
    const seen = new Set<string>();
    const out: MediaItem[] = [];
    for (const item of merged) {
      const key = item.title.trim().toLowerCase();
      if (seen.has(item.id) || seen.has(key)) continue;
      if (isReadableMediaType(item.mediaType)) continue;
      if (!isItemAllowedForProfile(item, activeFamilyProfile)) continue;
      seen.add(item.id);
      seen.add(key);
      out.push(item);
      if (out.length >= 10) break;
    }
    return out;
  }, [safeHeroItems, filteredOngoing, filteredCompleted, activeFamilyProfile]);

  const safeRecommendations = useMemo(() => {
    const allowed = recommendations.filter((r) => isItemAllowedForProfile(r.item, activeFamilyProfile));
    const liveSet = applyLiveCatalogToFeed(
      allowed.map((r) => r.item),
      liveCatalogOverrides,
      'sfw',
      { injectNew: false }
    );
    const liveIds = new Set(liveSet.map((i) => i.id));
    return allowed.filter((r) => liveIds.has(r.item.id));
  }, [recommendations, liveCatalogOverrides, activeFamilyProfile]);

  const continueList = useMemo(() => {
    return Object.values(progress)
      .sort((a, b) => b.updatedAtMs - a.updatedAtMs)
      .map((prog) => {
        const match = allKnownItems.find((m) => m.id === prog.mediaId);
        const item: MediaItem = match || {
          id: prog.mediaId,
          title: prog.title,
          mediaType: prog.mediaType,
          origin: prog.origin,
          year: 2026,
          status: 'Ongoing',
          studioOrAuthor: 'soraka.tv Archive',
          rating: 8.8,
          ratingCount: 100,
          popularity: 500,
          genres: prog.genres,
          synopsis: '',
          coverUrl: prog.coverUrl,
          bannerUrl: prog.coverUrl,
          audioLanguages: ['Japanese', 'English', 'Bangla'],
          subtitleLanguages: ['English', 'Bangla'],
          resolutions: ['Auto', '1080p', '720p'],
          episodeCount: prog.totalEpisodes || 12,
          chapterCount: 24,
          sourceLabel: 'Resume',
        };
        return { item, prog };
      });
  }, [allKnownItems, progress]);

  const similarForSelected = useMemo(() => {
    if (!selectedMedia) return [];
    const targetGenres = new Set(selectedMedia.genres);
    return allKnownItems
      .filter((m) => m.id !== selectedMedia.id)
      .map((m) => ({
        item: m,
        overlap: m.genres.filter((g) => targetGenres.has(g)).length,
      }))
      .sort((a, b) => b.overlap - a.overlap || b.item.rating - a.item.rating)
      .slice(0, 6)
      .map((x) => x.item);
  }, [allKnownItems, selectedMedia]);

  const handleWatch = (item: MediaItem, ep = 1) => {
    if (!user) {
      setAuthGateData({
        open: true,
        reason: formatAuthGateReason('watch', item.title, locale, ep),
        targetTitle: item.title,
        pendingAction: () => setPlayerState({ item, episodeNumber: ep }),
      });
      return;
    }
    const epAdKey = makeEpisodeAdKey(item.id, ep);
    if (!isAdFreeUser && adConfig.enabled && !isContentAdUnlocked(epAdKey)) {
      requestAdUnlock({
        kind: 'episode',
        itemKey: epAdKey,
        itemLabel: `${item.title} — Episode ${ep}`,
        itemLabelBn: `${item.title} — পর্ব ${ep}`,
        onUnlocked: () => setPlayerState({ item, episodeNumber: ep }),
      });
      return;
    }
    setPlayerState({ item, episodeNumber: ep });
  };

  const handleStartWatchParty = (item: MediaItem, ep = 1) => {
    const launchParty = () =>
      setPlayerState({
        item,
        episodeNumber: ep,
        autoOpenWatchParty: true,
        autoCreateWatchParty: true,
      });

    if (!user) {
      setAuthGateData({
        open: true,
        reason: formatAuthGateReason('watch', item.title, locale, ep),
        targetTitle: item.title,
        pendingAction: launchParty,
      });
      return;
    }
    if (!isEpisodeAllowed(subscription.tier, ep, verifiedAdminEmail)) {
      openPricingModal(
        locale === 'bn'
          ? `লাইভ ওয়াচ পার্টি হোস্ট করতে Soraka VIP বা Otaku Legend প্ল্যান নিন।`
          : `Upgrade to Soraka VIP or Otaku Legend to host Live Watch Party rooms for "${item.title}".`,
        'vip'
      );
      return;
    }
    launchParty();
  };

  const handleRead = (item: MediaItem, ch = 1) => {
    if (canReadChapterOffline(item.id, ch, isOnline)) {
      setReaderState({ item, chapterNumber: ch });
      return;
    }
    if (!user) {
      setAuthGateData({
        open: true,
        reason: formatAuthGateReason('read', item.title, locale, ch),
        targetTitle: item.title,
        pendingAction: () => setReaderState({ item, chapterNumber: ch }),
      });
      return;
    }
    const chAdKey = makeChapterAdKey(item.id, ch);
    if (!isAdFreeUser && adConfig.enabled && !isContentAdUnlocked(chAdKey)) {
      requestAdUnlock({
        kind: 'chapter',
        itemKey: chAdKey,
        itemLabel: `${item.title} — Chapter ${ch}`,
        itemLabelBn: `${item.title} — চ্যাপ্টার ${ch}`,
        onUnlocked: () => setReaderState({ item, chapterNumber: ch }),
      });
      return;
    }
    setReaderState({ item, chapterNumber: ch });
  };

  const handleSelectMedia = (item: MediaItem) => {
    if (isAdultMediaItem(item)) {
      if (activeFamilyProfile?.kidsSafe) {
        return;
      }
      if (!ageVerified18) {
        setPendingAdultMedia(item);
        return;
      }
    }
    const hasOfflineItem =
      !isOnline && offlineChapters.some((c) => c.mediaId === item.id);
    if (!user && !hasOfflineItem) {
      setAuthGateData({
        open: true,
        reason: formatAuthGateReason('select', item.title, locale),
        targetTitle: item.title,
        pendingAction: () => {
          setSelectedMedia(item);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        },
      });
      return;
    }
    setSelectedMedia(item);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleNavigate = (nextRoute: AppRoute) => {
    if (nextRoute === 'admin' && !canAccessAdminConsole) {
      setSelectedMedia(null);
      setRoute('discover');
      try {
        window.history.replaceState({}, '', '/');
      } catch {
        // ignore history error
      }
      return;
    }
    if (!user && nextRoute === 'library') {
      setAuthGateData({
        open: true,
        reason: formatAuthGateReason('library', undefined, locale),
        pendingAction: () => {
          setSelectedMedia(null);
          setRoute(nextRoute);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        },
      });
      return;
    }
    setSelectedMedia(null);
    if (nextRoute === 'manga') {
      setSearchMode('universal');
    }
    if (nextRoute !== 'admin' && window.location.pathname.toLowerCase().startsWith('/admin')) {
      try {
        window.history.replaceState({}, '', '/');
      } catch {
        // ignore history error
      }
    }
    setRoute(nextRoute);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleQuickSearchSubmit = useCallback(
    (submittedQuery: string) => {
      setQuickQuery(submittedQuery);
      setSelectedMedia(null);
      setRoute('search');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    []
  );

  const handleHomeSurpriseMe = useCallback(() => {
    playUiSound('sparkle');
    const picked = pickSurpriseMedia(allKnownItems, {
      genre: selectedGenreTab,
      mediaTypes:
        searchMode === 'normal' ? ['Anime', 'Donghua', 'Movie'] : undefined,
      excludeId: selectedMedia?.id || null,
    });
    if (picked) {
      handleSelectMedia(picked);
    }
  }, [allKnownItems, handleSelectMedia, searchMode, selectedGenreTab, selectedMedia?.id]);

  const handleRemixSurpriseTheme = useCallback(() => {
    playUiSound('sparkle');
    const next = generateRandomAnimeTheme(effectiveSiteTheme);
    loadGoogleFontFamily(next.fontDisplay);
    loadGoogleFontFamily(next.fontBody);
    updateDiyCustomization({ siteTheme: { ...next, templateId: 'custom' } });
  }, [effectiveSiteTheme, updateDiyCustomization]);

  if (activeReceiverCode || tvDisplayMode) {
    return (
      <Suspense fallback={null}>
        <CastReceiverView
          code={activeReceiverCode || undefined}
          tvDisplayMode={tvDisplayMode}
          onActivateCode={enterCastReceiver}
          onExit={exitCastReceiver}
        />
      </Suspense>
    );
  }

  if (user && !isSuperAdmin && (accountStatus === 'banned' || accountStatus === 'blocked')) {
    return (
      <div className="min-h-screen bg-[#050508] text-[#F4F5F7] flex items-center justify-center p-4">
        <div className="w-full max-w-md rounded-3xl bg-[#0e0b16] border border-red-500/45 p-8 text-center space-y-5 shadow-[0_28px_90px_rgba(239,68,68,0.25)]">
          <div className="w-16 h-16 mx-auto rounded-2xl bg-red-500/20 border border-red-500/50 flex items-center justify-center text-red-400">
            <Ban className="w-8 h-8" />
          </div>
          <div className="space-y-2">
            <h1 className="font-display text-2xl font-black text-white">
              {accountStatus === 'banned' ? 'Account Permanently Banned' : 'Account Temporarily Blocked'}
            </h1>
            <p className="text-xs sm:text-sm text-[#CBD0DA] leading-relaxed">
              Access for <span className="font-mono text-white">{user.email}</span> has been suspended by the Super Admin. Contact{' '}
              <span className="text-[#c084fc] font-semibold">mashiyatcat@gmail.com</span> if you believe this is a mistake.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void signOutUser()}
            className="w-full py-3 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold text-white border border-white/15 flex items-center justify-center gap-2"
          >
            <LogOut className="w-4 h-4" />
            <span>Sign Out</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen soraka-themed-shell flex flex-col overflow-x-clip">
      <div
        ref={scrollProgressRef}
        aria-hidden="true"
        className="soraka-scroll-progress"
        style={{ transform: 'scaleX(0)' }}
      />
      <div aria-hidden="true" className="soraka-cinema-mesh" />
      <div id="soraka-pointer-spotlight" aria-hidden="true" className="soraka-pointer-spotlight" />
      <div aria-hidden="true" className="soraka-grain-overlay" />

      {effectiveSiteTheme.customWallpaperUrl && (
        <>
          <div
            aria-hidden="true"
            className="soraka-wallpaper-layer"
            style={{ backgroundImage: `url("${effectiveSiteTheme.customWallpaperUrl}")` }}
          />
          <div aria-hidden="true" className="soraka-wallpaper-scrim" />
        </>
      )}
      {!isMediaOverlayOpen && effectiveSiteTheme.ambienceEffect !== 'none' && (
        <div
          aria-hidden="true"
          className={`soraka-ambience-layer soraka-ambience-${effectiveSiteTheme.ambienceEffect}`}
        />
      )}
      <AmbientCanvasLayer ambience={effectiveSiteTheme.ambienceEffect} paused={isMediaOverlayOpen} />
      {effectiveSiteTheme.eyeComfortWarmth > 0 && (
        <div aria-hidden="true" className="soraka-eye-comfort-layer" />
      )}
      {!isMediaOverlayOpen && <FestivalAmbientOverlay />}

      <TopNav
        activeRoute={route}
        onNavigate={handleNavigate}
        user={user}
        notifications={releaseNotifications}
        onNotificationSelect={handleNotificationSelect}
        onMarkAllRead={markAllNotificationsRead}
        pushPermission={smartPush.permission}
        pushEnabled={smartPush.prefs.enabled}
        onRequestPushPermission={smartPush.requestPushPermission}
        onTogglePushEnabled={(enabled) => smartPush.updatePrefs({ enabled })}
        pushMaxPerDay={smartPush.prefs.maxPerDay}
        onChangePushMaxPerDay={(maxPerDay) => smartPush.updatePrefs({ maxPerDay })}
        onOpenCommandPalette={() => setCommandPaletteOpen(true)}
        currentAmbience={effectiveSiteTheme.ambienceEffect}
        onChangeAmbience={(effect) =>
          updateDiyCustomization({ siteTheme: { ambienceEffect: effect, templateId: 'custom' } })
        }
        onSurpriseTheme={handleRemixSurpriseTheme}
        onAuthClick={() => {
          playUiSound('click');
          if (user) {
            handleNavigate('library');
          } else {
            setAuthGateData({
              open: true,
              reason:
                locale === 'bn'
                  ? 'আপনার প্রোফাইল, লাইব্রেরি এবং ওয়াচলিস্টে যেতে সাইন ইন করুন।'
                  : 'Sign in to access your profile, watchlists, and cloud bookmarks.',
            });
          }
        }}
      />

      <main className="relative z-10 flex-1">
        <div
          key={selectedMedia ? `detail:${selectedMedia.id}` : `route:${route}`}
          className="soraka-route-enter"
        >
        {selectedMedia ? (
          <Suspense
            fallback={
              <div className="min-h-[60vh] flex items-center justify-center">
                <Loader2 className="w-7 h-7 animate-spin text-[#a855f7]" />
              </div>
            }
          >
            <MediaDetailView
              key={selectedMedia.id}
              item={selectedMedia}
              similarItems={similarForSelected}
              onBack={() => setSelectedMedia(null)}
              onWatch={handleWatch}
              onStartWatchParty={handleStartWatchParty}
              onRead={handleRead}
              onSelectMedia={handleSelectMedia}
            />
          </Suspense>
        ) : route === 'search' ? (
          <Suspense
            fallback={
              <div className="min-h-[60vh] flex items-center justify-center">
                <Loader2 className="w-7 h-7 animate-spin text-[#a855f7]" />
              </div>
            }
          >
            <SearchExploreView
              initialMode={searchMode}
              initialQuery={quickQuery}
              onSelectMedia={handleSelectMedia}
              onOpenMatureHub={() => handleNavigate('mature')}
            />
          </Suspense>
        ) : route === 'mature' ? (
          <Suspense
            fallback={
              <div className="min-h-[60vh] flex items-center justify-center">
                <Loader2 className="w-7 h-7 animate-spin text-[#a855f7]" />
              </div>
            }
          >
            <MatureHubView
              onSelectMedia={handleSelectMedia}
              onExitHub={() => handleNavigate('discover')}
              liveOverrides={liveCatalogOverrides}
              liveCatalogVersion={liveCatalogVersion}
            />
          </Suspense>
        ) : route === 'news' ? (
          <Suspense
            fallback={
              <div className="min-h-[60vh] flex items-center justify-center">
                <Loader2 className="w-7 h-7 animate-spin text-[#a855f7]" />
              </div>
            }
          >
            <AnimeIntelligenceHub
              onOpenTitle={(titleQuery) => {
                setQuickQuery(titleQuery);
                setSearchMode('universal');
                handleNavigate('search');
              }}
              onSelectMedia={handleSelectMedia}
            />
          </Suspense>
        ) : route === 'schedule' ? (
          <Suspense
            fallback={
              <div className="min-h-[60vh] flex items-center justify-center">
                <Loader2 className="w-7 h-7 animate-spin text-[#a855f7]" />
              </div>
            }
          >
            <ReleaseScheduleView
              initialEntries={scheduleEntries}
              onSelectMedia={handleSelectMedia}
              onWatch={handleWatch}
            />
          </Suspense>
        ) : route === 'manga' ? (
          <Suspense
            fallback={
              <div className="min-h-[60vh] flex items-center justify-center">
                <Loader2 className="w-7 h-7 animate-spin text-[#a855f7]" />
              </div>
            }
          >
            <MangaHomeView
              onSelectMedia={handleSelectMedia}
              onRead={handleRead}
              onOpenSearch={(q = '') => {
                setQuickQuery(q);
                setSearchMode('universal');
                handleNavigate('search');
              }}
              onSwitchToAnimeMode={() => handleNavigate('discover')}
            />
          </Suspense>
        ) : route === 'library' ? (
          <Suspense
            fallback={
              <div className="min-h-[60vh] flex items-center justify-center">
                <Loader2 className="w-7 h-7 animate-spin text-[#a855f7]" />
              </div>
            }
          >
            <LibraryProfileView
              onSelectMedia={handleSelectMedia}
              onWatch={handleWatch}
              onRead={handleRead}
              onOpenMatureHub={() => handleNavigate('mature')}
            />
          </Suspense>
        ) : route === 'admin' ? (
          <Suspense
            fallback={
              <div className="min-h-[60vh] flex items-center justify-center">
                <Loader2 className="w-7 h-7 animate-spin text-[#a855f7]" />
              </div>
            }
          >
            <AdminDashboardView
              onExitAdmin={() => handleNavigate('discover')}
              onSelectMedia={handleSelectMedia}
              onWatch={handleWatch}
              onRead={handleRead}
              liveConnected={liveCatalogConnected}
              liveCatalogVersion={liveCatalogVersion}
            />
          </Suspense>
        ) : (
          /* Discover Anime Mode Screen */
          <div className="pb-12 xl:pb-14 space-y-12 sm:space-y-14">
            {/* Editorial 2-Column Cinema Hero Spotlight */}
            <section className="relative min-h-[520px] sm:min-h-[600px] lg:min-h-[650px] flex items-end overflow-hidden border-b border-white/[0.07] group">
              {safeHeroItems.map((item, idx) => {
                const isActive = idx === currentHeroIndex % safeHeroItems.length;
                return (
                  <div
                    key={item.id}
                    className={`absolute inset-0 transition-all duration-1000 ease-[cubic-bezier(0.16,1,0.3,1)] ${
                      isActive ? 'opacity-100 scale-100 z-10 pointer-events-auto' : 'opacity-0 scale-[1.06] z-0 pointer-events-none'
                    }`}
                  >
                    <MediaPoster
                      src={item.bannerUrl || item.coverUrl}
                      fallbackSrc={item.coverUrl}
                      alt={`${item.title} key visual`}
                      title={item.title}
                      origin={item.origin}
                      mediaType={item.mediaType}
                      eager
                      className={`absolute inset-0 w-full h-full object-cover object-center ${
                        isActive ? 'animate-ken-burns' : 'scale-105'
                      }`}
                    />
                    <div
                      aria-hidden="true"
                      className="absolute inset-0 bg-gradient-to-t from-[#050508] via-[#050508]/62 to-black/32"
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
                className="soraka-hero-aura pointer-events-none absolute -top-24 -left-24 w-[34rem] h-[34rem] rounded-full z-10 opacity-75"
                style={{
                  background:
                    'radial-gradient(circle, rgba(var(--soraka-accent-rgb), 0.28) 0%, rgba(var(--soraka-accent-2-rgb), 0.08) 45%, transparent 72%)',
                }}
              />
              <div
                aria-hidden="true"
                className="soraka-hero-aura pointer-events-none absolute -bottom-24 right-0 w-[28rem] h-[28rem] rounded-full z-10 opacity-60"
                style={{
                  background:
                    'radial-gradient(circle, rgba(var(--soraka-accent-2-rgb), 0.22) 0%, transparent 70%)',
                }}
              />

              <div className="relative z-20 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 pt-16 pb-10 sm:pt-20 sm:pb-12 space-y-8">
                <div className="grid grid-cols-1 lg:grid-cols-[1fr_auto] items-end gap-8 lg:gap-12">
                  <div key={activeHero.id} className="space-y-4 sm:space-y-5 max-w-2xl">
                    <div className="soraka-hero-reveal flex flex-wrap items-center gap-3">
                      <span className="inline-flex items-center gap-2 text-xs font-mono-nums font-bold uppercase tracking-[0.16em] text-[var(--soraka-accent-2)]">
                        <span className="soraka-live-dot" aria-hidden="true" />
                        <span>
                          {String((currentHeroIndex % safeHeroItems.length) + 1).padStart(2, '0')} /{' '}
                          {String(safeHeroItems.length).padStart(2, '0')} · {locale === 'bn' ? 'ট্রেন্ডিং' : 'TRENDING'}
                        </span>
                      </span>
                      <span aria-hidden="true" className="hidden sm:inline-block w-6 h-px bg-white/25" />
                      <span className="text-xs sm:text-sm text-[#E2E6F0] font-medium">
                        {activeHero.origin} · {activeHero.mediaType} · {activeHero.year}
                      </span>
                      <span className="inline-flex items-center gap-1 text-xs font-mono-nums font-bold text-white">
                        <Star className="w-3.5 h-3.5 text-[var(--soraka-accent-2)] fill-[var(--soraka-accent-2)]" aria-hidden="true" />
                        <span>{activeHero.rating.toFixed(1)}</span>
                      </span>
                      {activeFamilyProfile?.kidsSafe && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-300">
                          <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Kids Safe</span>
                        </span>
                      )}
                    </div>

                    <h1
                      className="soraka-hero-reveal soraka-hero-delay-1 font-display font-black text-white tracking-[-0.03em] text-balance leading-[1.06] line-clamp-2 drop-shadow-[0_6px_28px_rgba(0,0,0,0.65)]"
                      style={{ fontSize: 'clamp(1.85rem, 3.4vw, 3.1rem)' }}
                    >
                      {activeHero.title}
                    </h1>

                    {activeHero.genres.length > 0 && (
                      <div className="soraka-hero-reveal soraka-hero-delay-2 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-medium text-[#d8b4fe]/90">
                        {activeHero.genres.slice(0, 4).map((g, gi) => (
                          <span key={g} className="inline-flex items-center gap-2.5">
                            {gi > 0 && <span aria-hidden="true" className="w-1 h-1 rounded-full bg-white/30" />}
                            <span>{g}</span>
                          </span>
                        ))}
                      </div>
                    )}

                    <p className="soraka-hero-reveal soraka-hero-delay-2 text-sm sm:text-[15px] text-[#D7DBE6]/90 max-w-xl leading-relaxed line-clamp-3">
                      {activeHero.synopsis}
                    </p>

                    <div className="soraka-hero-reveal soraka-hero-delay-3 flex flex-wrap items-center gap-2.5 sm:gap-3 pt-2">
                      <button
                        type="button"
                        onClick={() => {
                          playUiSound('click');
                          handleWatch(
                            activeHero,
                            progress[activeHero.id]?.episodeNumber || 1
                          );
                        }}
                        className="soraka-btn-primary px-5 sm:px-7 py-3 sm:py-3.5 text-sm rounded-2xl flex items-center gap-2"
                      >
                        <Play className="w-4 h-4 fill-current ml-0.5" aria-hidden="true" />
                        <span>
                          {progress[activeHero.id]?.episodeNumber
                            ? `${t.resumeEp} ${progress[activeHero.id].episodeNumber}`
                            : t.watchEp1}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          playUiSound('click');
                          handleSelectMedia(activeHero);
                        }}
                        className="soraka-btn-glass px-4 sm:px-6 py-3 sm:py-3.5 text-sm font-semibold rounded-2xl"
                      >
                        {t.detailsReviews}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          playUiSound('navigate');
                          handleNavigate('manga');
                        }}
                        className="px-3 sm:px-4 py-2.5 sm:py-3.5 rounded-2xl text-xs font-semibold text-[#E2E6F0]/85 hover:text-white transition-colors flex items-center gap-1.5 group/manga"
                      >
                        <BookOpen className="w-4 h-4 text-[var(--soraka-accent)]" aria-hidden="true" />
                        <span>{t.switchToManga}</span>
                        <ArrowRight className="w-3.5 h-3.5 soraka-link-arrow" aria-hidden="true" />
                      </button>
                      <div className="inline-flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={handleRemixSurpriseTheme}
                          aria-label={locale === 'bn' ? 'র‍্যান্ডম থিম রিমিক্স' : 'Remix Surprise Theme'}
                          title={locale === 'bn' ? 'এক ক্লিকে সাইটের থিম বদলান' : 'Remix site palette & ambience'}
                          className="px-3 sm:px-3.5 py-2.5 sm:py-3 rounded-2xl soraka-btn-glass text-xs font-semibold flex items-center gap-1.5"
                        >
                          <Wand2 className="w-3.5 h-3.5 text-[var(--soraka-accent-2)]" aria-hidden="true" />
                          <span>{locale === 'bn' ? 'থিম রিমিক্স' : 'Remix Theme'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            playUiSound('open');
                            setCommandPaletteOpen(true);
                          }}
                          aria-label={locale === 'bn' ? 'কুইক স্পটলাইট খুলুন' : 'Open Quick Spotlight'}
                          className="px-3 sm:px-3.5 py-2.5 sm:py-3 rounded-2xl soraka-btn-glass text-xs font-semibold flex items-center gap-1.5"
                        >
                          <Command className="w-3.5 h-3.5 text-[var(--soraka-accent-2)]" aria-hidden="true" />
                          <span>{locale === 'bn' ? 'স্পটলাইট' : 'Spotlight'}</span>
                        </button>
                      </div>
                    </div>
                  </div>

                  <div className="hidden lg:flex flex-col items-end gap-4 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleSelectMedia(activeHero)}
                      aria-label={`Inspect ${activeHero.title}`}
                      className="soraka-hero-poster-float relative group/poster w-[210px] xl:w-[235px] aspect-[3/4] rounded-2xl overflow-hidden shadow-[0_28px_70px_rgba(0,0,0,0.72),0_0_40px_rgba(var(--soraka-accent-rgb),0.28)] ring-1 ring-white/15 focus-visible:outline-2 focus-visible:outline-[#d946ef]"
                    >
                      <MediaPoster
                        key={activeHero.id}
                        src={activeHero.coverUrl}
                        fallbackSrc={activeHero.bannerUrl}
                        alt={`${activeHero.title} poster`}
                        title={activeHero.title}
                        origin={activeHero.origin}
                        mediaType={activeHero.mediaType}
                        eager
                        className="w-full h-full object-cover transition-transform duration-700 group-hover/poster:scale-105"
                      />
                      <div
                        aria-hidden="true"
                        className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-white/10"
                      />
                      <div className="absolute bottom-3 left-3 right-3 flex items-center justify-between text-[11px] font-bold text-white">
                        <span className="truncate">{activeHero.studioOrAuthor || activeHero.mediaType}</span>
                        <span className="px-1.5 py-0.5 rounded bg-black/50 backdrop-blur-md text-[10px] font-mono-nums">
                          {activeHero.episodeCount ? `${activeHero.episodeCount} EP` : activeHero.status}
                        </span>
                      </div>
                    </button>

                    {safeHeroItems.length > 1 && (() => {
                      const nextIdx = (currentHeroIndex + 1) % safeHeroItems.length;
                      const nextItem = safeHeroItems[nextIdx];
                      return (
                        <button
                          type="button"
                          onClick={() => setCurrentHeroIndex(nextIdx)}
                          className="soraka-glass-panel rounded-xl px-3 py-2 flex items-center gap-3 w-[235px] text-left hover:border-[var(--soraka-accent-2)]/45 transition-all group/next active:scale-[0.98]"
                        >
                          <div className="w-8 h-11 rounded-md overflow-hidden shrink-0 bg-[#141022]">
                            <MediaPoster
                              src={nextItem.coverUrl}
                              alt={nextItem.title}
                              title={nextItem.title}
                              className="w-full h-full object-cover"
                            />
                          </div>
                          <div className="min-w-0 flex-1">
                            <span className="block text-[9px] font-bold uppercase tracking-[0.14em] text-[var(--soraka-accent-2)]">
                              {locale === 'bn' ? 'পরবর্তী' : 'Up Next'}
                            </span>
                            <span className="block text-xs font-bold text-white truncate group-hover/next:text-[var(--soraka-accent)] transition-colors">
                              {nextItem.title}
                            </span>
                          </div>
                          <ChevronRight className="w-4 h-4 text-white/50 group-hover/next:text-white soraka-link-arrow shrink-0" aria-hidden="true" />
                        </button>
                      );
                    })()}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-4 pt-2 border-t border-white/[0.08]">
                  <div className="flex items-center gap-2 sm:gap-3 flex-1 max-w-md">
                    {safeHeroItems.map((item, idx) => {
                      const isCurrent = idx === currentHeroIndex % safeHeroItems.length;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => setCurrentHeroIndex(idx)}
                          aria-label={`Go to trending slide ${idx + 1}: ${item.title}`}
                          aria-current={isCurrent ? 'true' : undefined}
                          className="group/seg flex-1 py-2.5 cursor-pointer"
                        >
                          <span className="block h-[3px] w-full rounded-full bg-white/18 overflow-hidden group-hover/seg:bg-white/30 transition-colors">
                            {isCurrent && (
                              <span
                                key={`fill-${item.id}-${currentHeroIndex}`}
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
                      onClick={() => {
                        playUiSound('click');
                        setCurrentHeroIndex((prev) => (prev - 1 + safeHeroItems.length) % safeHeroItems.length);
                      }}
                      className="w-10 h-10 flex items-center justify-center rounded-full soraka-btn-glass"
                      aria-label="Previous trending anime"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        playUiSound('click');
                        setCurrentHeroIndex((prev) => (prev + 1) % safeHeroItems.length);
                      }}
                      className="w-10 h-10 flex items-center justify-center rounded-full soraka-btn-glass"
                      aria-label="Next trending anime"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            </section>

            {/* Quick Universal Search Workspace Bar & Genre Filter Tabs */}
            <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-6">
              <InstantSearchBar
                variant="card"
                initialValue={quickQuery}
                searchMode={searchMode}
                onSearchModeChange={setSearchMode}
                onSubmitQuery={handleQuickSearchSubmit}
                onSelectSuggestion={handleSelectMedia}
                onSurpriseMe={handleHomeSurpriseMe}
                catalog={allKnownItems}
                isBn={locale === 'bn'}
                ariaLabel="Quick search titles"
                submitLabel={locale === 'bn' ? 'সার্চ' : 'Search'}
                placeholder={
                  searchMode === 'universal'
                    ? 'Universal search across Anime, Manga, Manhwa, Chinese, Japanese, English...'
                    : 'Search anime, donghua, films...'
                }
              />

              {/* Mood & Vibe Discovery Selector */}
              <MoodDiscoveryBar
                selectedGenre={selectedGenreTab}
                locale={locale}
                onSelectGenre={selectExploreGenre}
              />

              {/* Genre Filter Ribbon with Smooth Scroll Arrows */}
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => genreRibbonRef.current?.scrollBy({ left: -240, behavior: 'smooth' })}
                  aria-label="Scroll genres left"
                  className="hidden sm:flex shrink-0 w-9 h-9 rounded-full soraka-btn-glass items-center justify-center"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <div
                  ref={genreRibbonRef}
                  role="region"
                  aria-label="Genre filters"
                  className="flex-1 flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar"
                >
                  {['All', ...ALL_GENRES.slice(0, 10)].map((genre) => {
                    const isActive = selectedGenreTab === genre;
                    return (
                      <button
                        key={genre}
                        type="button"
                        aria-pressed={isActive}
                        onClick={() => selectExploreGenre(genre)}
                        className={`px-4 py-2 text-xs font-semibold rounded-xl whitespace-nowrap transition-all shrink-0 min-h-[38px] active:scale-95 ${
                          isActive
                            ? 'soraka-btn-primary text-white'
                            : 'bg-white/[0.04] hover:bg-white/[0.09] text-[#A6ACBA] hover:text-white ring-1 ring-white/[0.07]'
                        }`}
                      >
                        {genre}
                      </button>
                    );
                  })}
                </div>
                <button
                  type="button"
                  onClick={() => genreRibbonRef.current?.scrollBy({ left: 240, behavior: 'smooth' })}
                  aria-label="Scroll genres right"
                  className="hidden sm:flex shrink-0 w-9 h-9 rounded-full soraka-btn-glass items-center justify-center"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>

              {/* Crunchyroll-Inspired Explore by Visual Genre Cards Grid */}
              <div className="space-y-3 pt-1">
                <div className="flex items-center justify-between">
                  <h2 className="font-display text-lg sm:text-xl font-extrabold text-white">
                    {locale === 'bn' ? 'জনরা অনুযায়ী এক্সপ্লোর করুন' : 'Explore by Visual Genre'}
                  </h2>
                  {selectedGenreTab !== 'All' && (
                    <button
                      type="button"
                      onClick={() => selectExploreGenre('All')}
                      className="text-xs font-semibold text-[#c084fc] hover:text-white"
                    >
                      {locale === 'bn' ? 'সব জনরা দেখুন' : 'Reset Genre'}
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2.5 sm:gap-3">
                  {ALL_VISUAL_GENRES.map((vg) => {
                    const isSelected =
                      selectedGenreTab.toLowerCase() === vg.genre.toLowerCase();
                    return (
                      <button
                        key={vg.genre}
                        type="button"
                        aria-pressed={isSelected}
                        onClick={() =>
                          selectExploreGenre(isSelected ? 'All' : vg.genre)
                        }
                        className={`soraka-genre-tile group relative h-24 rounded-2xl overflow-hidden text-left ring-1 ${
                          isSelected
                            ? 'ring-2 ring-[var(--soraka-accent-2)] shadow-[0_0_24px_rgba(var(--soraka-accent-rgb),0.45)]'
                            : 'ring-white/[0.08] hover:ring-[var(--soraka-accent)]/60'
                        }`}
                      >
                        <MediaPoster
                          src={vg.coverUrl}
                          alt={vg.genre}
                          title={vg.genre}
                          className="absolute inset-0 w-full h-full object-cover opacity-70 group-hover:scale-110 transition-transform duration-700 ease-[cubic-bezier(0.16,1,0.3,1)]"
                        />
                        <div
                          aria-hidden="true"
                          className="absolute inset-0"
                          style={{
                            background: `linear-gradient(180deg, rgba(5,5,8,0.12) 0%, ${vg.accentTo}e6 100%)`,
                          }}
                        />
                        <div className="relative z-10 h-full p-2.5 flex flex-col justify-end">
                          <span className="text-xs font-extrabold text-white leading-tight drop-shadow">
                            {locale === 'bn' ? vg.titleBn : vg.genre}
                          </span>
                          <span className="text-[10px] text-[#e9d5ff]/85 line-clamp-1 mt-0.5">
                            {vg.tagline}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </section>

            {selectedGenreTab !== 'All' ? (
              /* Dedicated Explore-Style Filtered Anime Results View */
              <section
                ref={genreExploreRef}
                aria-label={`${selectedGenreTab} Explore Results`}
                className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-5 scroll-mt-20"
              >
                <div className="flex flex-wrap items-center justify-between gap-4 soraka-surface-card rounded-2xl p-5 sm:p-6">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2.5 text-xs font-mono-nums">
                      <span className="font-bold uppercase tracking-[0.14em] text-[var(--soraka-accent-2)]">
                        {locale === 'bn' ? 'জনরা এক্সপ্লোর' : 'Genre Explore'}
                      </span>
                      <span aria-hidden="true" className="text-white/25">·</span>
                      <span className="text-[#CBD0DA] font-semibold">
                        {genreFilteredAnime.length} {locale === 'bn' ? 'টি অ্যানিমে' : 'Anime'}
                      </span>
                    </div>
                    <h2 className="font-display text-xl sm:text-2xl font-extrabold text-white">
                      {locale === 'bn'
                        ? `${activeVisualGenre?.titleBn || selectedGenreTab} — শুধুমাত্র এই ক্যাটাগরির অ্যানিমে`
                        : `${selectedGenreTab} Anime Collection`}
                    </h2>
                    <p className="text-xs sm:text-sm text-[#9BA1AE]">
                      {activeVisualGenre?.tagline ||
                        `Showing all worldwide ${selectedGenreTab} Anime, Donghua & Films`}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setQuickQuery(selectedGenreTab);
                        setSearchMode('normal');
                        handleNavigate('search');
                      }}
                      className="px-4 py-2 rounded-xl soraka-btn-glass text-xs font-semibold flex items-center gap-1.5 min-h-[38px]"
                    >
                      <Search className="w-3.5 h-3.5 text-[var(--soraka-accent-2)]" aria-hidden="true" />
                      <span>
                        {locale === 'bn' ? 'ইউনিভার্সাল সার্চ' : 'Deep Search'}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => selectExploreGenre('All')}
                      className="soraka-btn-primary px-4 py-2 rounded-xl text-xs font-bold text-white min-h-[38px]"
                    >
                      {locale === 'bn' ? 'সব ক্যাটাগরি দেখুন' : 'Show All Categories'}
                    </button>
                  </div>
                </div>

                {infiniteAnimeLoading && genreFilteredAnime.length === 0 ? (
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4 sm:gap-6">
                    {Array.from({ length: 12 }).map((_, i) => (
                      <div
                        key={i}
                        className="aspect-[3/4] rounded-2xl soraka-skeleton"
                      />
                    ))}
                  </div>
                ) : genreFilteredAnime.length === 0 ? (
                  <div className="bg-[#0e0b16] border border-[#a855f7]/25 rounded-2xl p-8 text-center space-y-3">
                    <p className="text-sm font-semibold text-white">
                      {locale === 'bn'
                        ? `"${selectedGenreTab}" ক্যাটাগরিতে এই মুহূর্তে কোনো অ্যানিমে পাওয়া যায়নি।`
                        : `No anime titles matched "${selectedGenreTab}" yet.`}
                    </p>
                    <button
                      type="button"
                      onClick={() => selectExploreGenre('All')}
                      className="soraka-btn-primary px-5 py-2.5 rounded-xl text-xs font-bold text-white"
                    >
                      {locale === 'bn' ? 'হোম ফিডে ফিরে যান' : 'Back to All Categories'}
                    </button>
                  </div>
                ) : (
                  <div className="soraka-card-grid grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4 sm:gap-6">
                    {genreFilteredAnime.map((item, idx) => (
                      <MediaCard
                        key={`genre-${selectedGenreTab}-${item.id}`}
                        item={item}
                        index={idx}
                        progress={progress[item.id]}
                        onSelect={handleSelectMedia}
                      />
                    ))}
                  </div>
                )}

                <div ref={animeSentinelRef} className="pt-2 flex justify-center">
                  {infiniteAnimeHasMore && (
                    <button
                      type="button"
                      disabled={infiniteAnimeLoading}
                      onClick={() => void loadInfiniteAnimePage(infiniteAnimePage + 1, false)}
                      className="px-6 py-3 rounded-xl bg-[#0e0b16] hover:bg-[#191229] border border-[#a855f7]/40 text-xs sm:text-sm font-bold text-[#e9d5ff] flex items-center gap-2 transition-all"
                    >
                      {infiniteAnimeLoading ? (
                        <Loader2 className="w-4 h-4 animate-spin text-[#d946ef]" />
                      ) : (
                        <InfinityIcon className="w-4 h-4 text-[#d946ef]" />
                      )}
                      <span>
                        {infiniteAnimeLoading
                          ? locale === 'bn'
                            ? `${selectedGenreTab} অ্যানিমে লোড হচ্ছে...`
                            : `Loading more ${selectedGenreTab} anime...`
                          : locale === 'bn'
                            ? `আরও ${selectedGenreTab} অ্যানিমে দেখুন`
                            : `Load More ${selectedGenreTab} Anime`}
                      </span>
                    </button>
                  )}
                </div>
              </section>
            ) : (
              <>
            {/* Editorial Top 10 Ranked Showcase */}
            <TopTenRankedRail
              items={topTenItems}
              locale={locale}
              onSelect={handleSelectMedia}
              onWatch={(item) => handleWatch(item, progress[item.id]?.episodeNumber || 1)}
            />

            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
              <div className="soraka-hairline-gradient" aria-hidden="true" />
            </div>

            {continueList.length > 0 && (
              <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-5">
                <div className="flex items-center justify-between gap-4">
                  <div className="flex items-center gap-3">
                    <span className="soraka-section-bar" aria-hidden="true" />
                    <h2 className="font-display text-xl sm:text-2xl font-extrabold text-[#F4F5F7] tracking-tight">
                      {t.continueTitle}
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleNavigate('library')}
                    className="group/link inline-flex items-center gap-1.5 text-xs sm:text-sm font-semibold text-[#c084fc] hover:text-white transition-colors shrink-0"
                  >
                    <span>{t.viewAllHistory}</span>
                    <ArrowRight className="w-3.5 h-3.5 soraka-link-arrow" aria-hidden="true" />
                  </button>
                </div>
                <div className="soraka-card-grid grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4 sm:gap-5">
                  {continueList.slice(0, 6).map(({ item, prog }) => (
                    <MediaCard
                      key={item.id}
                      item={item}
                      progress={prog}
                      onRemove={(it) => void removeProgressBookmark(it.id)}
                      removeLabel={
                        locale === 'bn'
                          ? `${item.title} Continue Watching থেকে সরান`
                          : `Remove ${item.title} from Continue Watching`
                      }
                      onSelect={(it) =>
                        isReadableMediaType(it.mediaType)
                          ? handleRead(it, prog.chapterNumber || 1)
                          : handleWatch(it, prog.episodeNumber || 1)
                      }
                    />
                  ))}
                </div>
              </section>
            )}

            {(loadingHomeFeed || safeRecommendations.length > 0) && (
              <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-5">
                <div className="flex items-center gap-3">
                  <span className="soraka-section-bar" aria-hidden="true" />
                  <div>
                    <h2 className="font-display text-xl sm:text-2xl font-extrabold text-[#F4F5F7] tracking-tight">
                      {t.recommendedTitle}
                    </h2>
                    <p className="text-xs sm:text-sm text-[#9BA1AE] mt-0.5">
                      {t.recommendedSub}
                    </p>
                  </div>
                </div>
                {loadingHomeFeed && safeRecommendations.length === 0 ? (
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4 sm:gap-5">
                    {Array.from({ length: 6 }).map((_, i) => (
                      <div key={i} className="aspect-[3/4] rounded-2xl soraka-skeleton" />
                    ))}
                  </div>
                ) : (
                  <div className="soraka-card-grid grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4 sm:gap-5">
                    {safeRecommendations.slice(0, 6).map(({ item, reason }, idx) => (
                      <MediaCard
                        key={item.id}
                        item={item}
                        index={idx}
                        progress={progress[item.id]}
                        reason={reason}
                        onSelect={handleSelectMedia}
                      />
                    ))}
                  </div>
                )}
              </section>
            )}

            <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-5">
              <div className="flex items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <span className="soraka-section-bar" aria-hidden="true" />
                  <div>
                    <h2 className="font-display text-xl sm:text-2xl font-extrabold text-[#F4F5F7] tracking-tight">
                      {t.ongoingTitle}
                    </h2>
                    <p className="text-xs sm:text-sm text-[#9BA1AE] mt-0.5">
                      {t.ongoingSub}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleNavigate('schedule')}
                  className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-semibold text-[#c084fc] hover:text-white transition-colors shrink-0"
                >
                  <span>{t.schedule}</span>
                  <ArrowRight className="w-3.5 h-3.5 soraka-link-arrow" aria-hidden="true" />
                </button>
              </div>
              {loadingHomeFeed && filteredOngoing.length === 0 ? (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4 sm:gap-6">
                  {Array.from({ length: 6 }).map((_, i) => (
                    <div key={i} className="aspect-[3/4] rounded-2xl soraka-skeleton" />
                  ))}
                </div>
              ) : filteredOngoing.length === 0 ? (
                <div className="bg-[#0e0b16] border border-[#a855f7]/20 rounded-xl p-6 text-sm text-[#9BA1AE]">
                  No ongoing anime matched the selected genre filter.
                </div>
              ) : (
                <div className="soraka-card-grid grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4 sm:gap-6">
                  {filteredOngoing.slice(0, 12).map((item, idx) => (
                    <MediaCard
                      key={item.id}
                      item={item}
                      index={idx}
                      progress={progress[item.id]}
                      onSelect={handleSelectMedia}
                    />
                  ))}
                </div>
              )}
            </section>

            <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-5">
              <div className="flex items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <span className="soraka-section-bar" aria-hidden="true" />
                  <div>
                    <h2 className="font-display text-xl sm:text-2xl font-extrabold text-[#F4F5F7] tracking-tight">
                      {t.completedTitle}
                    </h2>
                    <p className="text-xs sm:text-sm text-[#9BA1AE] mt-0.5">
                      {t.completedSub}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setSearchMode('normal');
                    handleNavigate('search');
                  }}
                  className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-semibold text-[#c084fc] hover:text-white transition-colors shrink-0"
                >
                  <span>{t.exploreCatalog}</span>
                  <ArrowRight className="w-3.5 h-3.5 soraka-link-arrow" aria-hidden="true" />
                </button>
              </div>
              {loadingHomeFeed && filteredCompleted.length === 0 ? (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4 sm:gap-6">
                  {Array.from({ length: 6 }).map((_, i) => (
                    <div key={i} className="aspect-[3/4] rounded-2xl soraka-skeleton" />
                  ))}
                </div>
              ) : filteredCompleted.length === 0 ? (
                <div className="bg-[#0e0b16] border border-[#a855f7]/20 rounded-xl p-6 text-sm text-[#9BA1AE]">
                  No completed anime matched the selected genre filter.
                </div>
              ) : (
                <div className="soraka-card-grid grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4 sm:gap-6">
                  {filteredCompleted.slice(0, 12).map((item, idx) => (
                    <MediaCard
                      key={item.id}
                      item={item}
                      index={idx}
                      progress={progress[item.id]}
                      onSelect={handleSelectMedia}
                    />
                  ))}
                </div>
              )}
            </section>

            {/* Soraka VIP Sanctuary & Watch Party Premium Showcase Banner */}
            <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
              <div className="relative overflow-hidden rounded-3xl ring-1 ring-white/[0.12] p-6 sm:p-10 shadow-[0_28px_90px_rgba(0,0,0,0.58)] group">
                <img
                  src="/src/assets/images/soraka_aurora_sanctuary_1796372588149.jpg"
                  alt="Soraka Aurora Kyoto Rooftop Sanctuary"
                  className="soraka-ambient-drift absolute inset-0 w-full h-full object-cover opacity-55"
                />
                <div
                  aria-hidden="true"
                  className="absolute inset-0 bg-gradient-to-r from-[#050508]/94 via-[#0b0814]/76 to-[#140b24]/45"
                />
                <div className="relative z-10 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-8">
                  <div className="max-w-xl space-y-3.5">
                    <span className="inline-flex items-center gap-2 text-[11px] font-mono-nums font-bold uppercase tracking-[0.16em] text-[var(--soraka-accent-2)]">
                      <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>
                        {locale === 'bn'
                          ? 'সোরাকা অরোরা স্যাংচুয়ারি · কো-ওয়াচ ও টিভি কাস্ট'
                          : 'Soraka Sanctuary · Live Co-Watch & TV Cast'}
                      </span>
                    </span>
                    <h2 className="font-display text-2xl sm:text-3xl font-black text-white leading-[1.12] tracking-tight">
                      {locale === 'bn'
                        ? 'বন্ধুদের সাথে একসাথে অ্যানিমে দেখুন, অথবা স্মার্ট টিভিতে কাস্ট করুন'
                        : 'Host Synced Watch Parties & Stream Crystal-Clear 4K to Smart TV'}
                    </h2>
                    <p className="text-xs sm:text-sm text-[#CBD0DA]/90 leading-relaxed">
                      {locale === 'bn'
                        ? 'এক ক্লিকেই লাইভ ওয়াচ পার্টি রুম তৈরি করুন, স্মার্ট টিভিতে QR কোড দিয়ে কাস্ট করুন এবং যেকোনো ডিভাইস থেকে নিরবচ্ছিন্ন অ্যানিমে ও মাঙ্গা উপভোগ করুন।'
                        : 'Create an instant real-time Watch Party room, pair your Smart TV in seconds, and enjoy smooth Anime & Manga streaming on any device.'}
                    </p>
                    <div className="flex flex-wrap items-center gap-3 pt-1.5">
                      <button
                        type="button"
                        onClick={openWatchPartyLauncher}
                        className="soraka-btn-primary px-5 py-2.5 rounded-xl text-xs sm:text-sm font-bold text-white flex items-center gap-2"
                      >
                        <Users className="w-4 h-4" />
                        <span>{locale === 'bn' ? 'ওয়াচ পার্টি চালু করুন' : 'Launch Watch Party'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => openCastModal(null)}
                        className="soraka-btn-glass px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold flex items-center gap-2"
                      >
                        <Cast className="w-4 h-4 text-[var(--soraka-accent)]" />
                        <span>{locale === 'bn' ? 'টিভি কাস্ট হাব' : 'Smart TV Cast'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => openPricingModal(undefined, 'vip')}
                        className="px-4 py-2.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 ring-1 ring-amber-400/35 text-xs sm:text-sm font-bold text-amber-200 flex items-center gap-1.5 transition-all active:scale-95"
                      >
                        <Crown className="w-4 h-4" />
                        <span>{locale === 'bn' ? 'মেম্বারশিপ প্ল্যান' : 'Membership Plans'}</span>
                      </button>
                    </div>
                  </div>

                  {/* Three Floating Chibi Mascot Guardians Showcase */}
                  <div className="flex items-end gap-3 self-center lg:self-auto shrink-0">
                    {[
                      {
                        src: '/assets/aistudio/file_00000000bf4482088128e176b3d45a7b_ab5159db.png',
                        label: 'Explorer',
                        anim: 'soraka-mascot-float-1',
                      },
                      {
                        src: '/assets/aistudio/file_000000007f508208967038ed10d1d6d7_b7bb98b5.png',
                        label: 'VIP',
                        anim: 'soraka-mascot-float-2',
                      },
                      {
                        src: '/assets/aistudio/file_00000000687082089bf9940954b8abef_6879c6e9.png',
                        label: 'Legend',
                        anim: 'soraka-mascot-float-3',
                      },
                    ].map((m) => (
                      <div
                        key={m.label}
                        className={`${m.anim} w-20 sm:w-24 h-24 sm:h-28 rounded-2xl soraka-glass-panel p-2 flex flex-col items-center justify-end`}
                      >
                        <img
                          src={m.src}
                          alt={`Soraka ${m.label} mascot`}
                          className="h-16 sm:h-20 w-auto object-contain drop-shadow-[0_8px_16px_rgba(var(--soraka-accent-2-rgb),0.48)]"
                        />
                        <span className="text-[10px] font-bold text-[#F4F5F7] mt-0.5">{m.label}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </section>

            <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-5">
              <div className="flex items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <span className="soraka-section-bar" aria-hidden="true" />
                  <div>
                    <h2 className="font-display text-xl sm:text-2xl font-extrabold text-[#F4F5F7] tracking-tight">
                      {t.mangaShelfTitle}
                    </h2>
                    <p className="text-xs sm:text-sm text-[#9BA1AE] mt-0.5">
                      {t.mangaShelfSub}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setSearchMode('universal');
                    handleNavigate('manga');
                  }}
                  className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-semibold text-[#c084fc] hover:text-white transition-colors shrink-0"
                >
                  <span>{t.openReader}</span>
                  <ArrowRight className="w-3.5 h-3.5 soraka-link-arrow" aria-hidden="true" />
                </button>
              </div>
              {loadingHomeFeed && filteredManga.length === 0 ? (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4 sm:gap-6">
                  {Array.from({ length: 6 }).map((_, i) => (
                    <div key={i} className="aspect-[3/4] rounded-2xl soraka-skeleton" />
                  ))}
                </div>
              ) : filteredManga.length === 0 ? (
                <div className="bg-[#0e0b16] border border-[#a855f7]/20 rounded-xl p-6 text-sm text-[#9BA1AE]">
                  No manga or manhwa matched the selected genre filter.
                </div>
              ) : (
                <div className="soraka-card-grid grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4 sm:gap-6">
                  {filteredManga.slice(0, 12).map((item, idx) => (
                    <MediaCard
                      key={item.id}
                      item={item}
                      index={idx}
                      progress={progress[item.id]}
                      onSelect={handleSelectMedia}
                    />
                  ))}
                </div>
              )}
            </section>

            {/* Endless Anime & Donghua Universe (True Infinite Scroll) */}
            <section
              aria-label="Endless Anime and Donghua Universe"
              className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-5"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#d946ef]/30 to-[#7c3aed]/30 border border-[#a855f7]/45 flex items-center justify-center text-[#f0abfc]">
                    <InfinityIcon className="w-5 h-5" aria-hidden="true" />
                  </div>
                  <div>
                    <h2 className="font-display text-xl sm:text-2xl font-extrabold text-[#F4F5F7]">
                      {locale === 'bn'
                        ? 'অবিরাম অ্যানিমে ও ডংহুয়া ইউনিভার্স'
                        : 'Endless Anime & Donghua Universe'}
                    </h2>
                    <p className="text-xs sm:text-sm text-[#9BA1AE] mt-0.5">
                      {locale === 'bn'
                        ? 'নিচে স্ক্রল করলেই হাজার হাজার অ্যানিমে ও ডংহুয়া স্বয়ংক্রিয়ভাবে লোড হতে থাকবে'
                        : 'Scroll endlessly through thousands of worldwide Anime, Donghua & Movies — loads live as you scroll'}
                    </p>
                  </div>
                </div>
                <span className="text-xs font-mono-nums font-semibold text-[#CBD0DA]">
                  {infiniteAnimeItems.length} Titles Loaded · Page {infiniteAnimePage}
                </span>
              </div>

              {infiniteAnimeItems.length === 0 && infiniteAnimeLoading ? (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4 sm:gap-6">
                  {Array.from({ length: 12 }).map((_, i) => (
                    <div
                      key={i}
                      className="aspect-[3/4] rounded-2xl soraka-skeleton"
                    />
                  ))}
                </div>
              ) : (
                <div className="soraka-card-grid grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4 sm:gap-6">
                  {infiniteAnimeItems
                    .filter((m) => isItemAllowedForProfile(m, activeFamilyProfile))
                    .map((item, idx) => (
                      <MediaCard
                        key={`inf-anime-${item.id}`}
                        item={item}
                        index={idx}
                        progress={progress[item.id]}
                        onSelect={handleSelectMedia}
                      />
                    ))}
                </div>
              )}

              <div ref={animeSentinelRef} className="pt-2 flex justify-center">
                {infiniteAnimeHasMore && (
                  <button
                    type="button"
                    disabled={infiniteAnimeLoading}
                    onClick={() => void loadInfiniteAnimePage(infiniteAnimePage + 1, false)}
                    className="soraka-btn-glass px-6 py-3 rounded-xl text-xs sm:text-sm font-bold flex items-center gap-2"
                  >
                    {infiniteAnimeLoading ? (
                      <Loader2 className="w-4 h-4 animate-spin text-[var(--soraka-accent-2)]" />
                    ) : (
                      <InfinityIcon className="w-4 h-4 text-[var(--soraka-accent-2)]" />
                    )}
                    <span>
                      {infiniteAnimeLoading
                        ? locale === 'bn'
                          ? 'আরও অ্যানিমে লোড হচ্ছে...'
                          : 'Loading more anime...'
                        : locale === 'bn'
                          ? 'আরও অ্যানিমে দেখুন'
                          : 'Load More Anime & Donghua'}
                    </span>
                  </button>
                )}
              </div>
            </section>
              </>
            )}
          </div>
        )}
        </div>
      </main>

      {/* Editorial Multi-Column Cinema Footer */}
      <footer className="relative z-10 soraka-editorial-footer pt-14 pb-24 xl:pb-10">
        <FestivalFooterLandscape />
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-2">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-[1.5fr_1fr_1fr_1fr] gap-8 lg:gap-10 pb-10 border-b border-white/[0.07]">
            <div className="space-y-4 sm:col-span-2 lg:col-span-1">
              <div className="flex items-center gap-3.5">
                <img
                  src="/assets/aistudio/file_00000000bf4482088128e176b3d45a7b_ab5159db.png"
                  alt="Soraka companion mascot"
                  className="h-12 w-auto object-contain drop-shadow-[0_6px_18px_rgba(var(--soraka-accent-rgb),0.45)]"
                />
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
                  className="h-9 sm:h-10 w-auto object-contain"
                />
              </div>
              <p className="text-xs sm:text-[13px] text-[#9BA1AE] max-w-sm leading-relaxed">
                {locale === 'bn'
                  ? 'বিশ্বব্যাপী অ্যানিমে, ডংহুয়া, মাঙ্গা ও মানহুয়ার একটি আধুনিক সিনেমাটিক স্ট্রিমিং ও রিডিং প্ল্যাটফর্ম।'
                  : 'A worldwide cinematic streaming & reading destination for Anime, Donghua, Manga, and Manhwa.'}
              </p>
            </div>

            <div className="space-y-3 text-xs">
              <h3 className="font-display text-xs font-bold uppercase tracking-[0.14em] text-white">
                {locale === 'bn' ? 'এক্সপ্লোর' : 'Explore'}
              </h3>
              <ul className="space-y-2.5 text-[#9BA1AE] font-medium">
                <li>
                  <button type="button" onClick={() => handleNavigate('discover')} className="hover:text-white transition-colors">
                    {t.animeMode}
                  </button>
                </li>
                <li>
                  <button type="button" onClick={() => handleNavigate('manga')} className="hover:text-white transition-colors">
                    {t.mangaMode}
                  </button>
                </li>
                <li>
                  <button type="button" onClick={() => handleNavigate('schedule')} className="hover:text-white transition-colors">
                    {t.schedule}
                  </button>
                </li>
                <li>
                  <button type="button" onClick={() => handleNavigate('news')} className="hover:text-white transition-colors">
                    {locale === 'bn' ? 'নিউজ ও ফ্যাক্টস' : 'Anime Intel'}
                  </button>
                </li>
              </ul>
            </div>

            <div className="space-y-3 text-xs">
              <h3 className="font-display text-xs font-bold uppercase tracking-[0.14em] text-white">
                {locale === 'bn' ? 'ফিচারসমূহ' : 'Experiences'}
              </h3>
              <ul className="space-y-2.5 text-[#9BA1AE] font-medium">
                <li>
                  <button type="button" onClick={openWatchPartyLauncher} className="hover:text-white transition-colors">
                    {locale === 'bn' ? 'লাইভ ওয়াচ পার্টি' : 'Watch Party'}
                  </button>
                </li>
                <li>
                  <button type="button" onClick={() => openCastModal(null)} className="hover:text-white transition-colors">
                    {locale === 'bn' ? 'স্মার্ট টিভি কাস্ট' : 'Smart TV Cast'}
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => {
                      setSearchMode('universal');
                      handleNavigate('search');
                    }}
                    className="hover:text-white transition-colors"
                  >
                    {locale === 'bn' ? 'ইউনিভার্সাল ও ইমেজ সার্চ' : 'Universal & Image Search'}
                  </button>
                </li>
              </ul>
            </div>

            <div className="space-y-3 text-xs">
              <h3 className="font-display text-xs font-bold uppercase tracking-[0.14em] text-white">
                {locale === 'bn' ? 'অ্যাকাউন্ট' : 'Personal'}
              </h3>
              <ul className="space-y-2.5 text-[#9BA1AE] font-medium">
                <li>
                  <button type="button" onClick={() => handleNavigate('library')} className="hover:text-white transition-colors">
                    {t.myLibrary}
                  </button>
                </li>
                <li>
                  <button type="button" onClick={() => openPricingModal(undefined, 'vip')} className="hover:text-white transition-colors">
                    {locale === 'bn' ? 'মেম্বারশিপ প্ল্যান' : 'Membership Plans'}
                  </button>
                </li>
              </ul>
            </div>
          </div>

          <div className="pt-6 pr-14 sm:pr-0 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-[11px] text-[#7F8696]">
            <p>© 2026 soraka.tv · Worldwide Anime, Donghua, Manga & Manhwa Platform.</p>
            <p className="text-[#9BA1AE]">Crafted for smooth, ad-light cinema on every screen.</p>
          </div>
        </div>
      </footer>

      <OfflineIndicator label={t.offlineBanner} />

      {showBackToTop && (
        <button
          type="button"
          onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
          aria-label="Scroll back to top"
          className="fixed bottom-20 xl:bottom-6 right-4 sm:right-6 z-30 w-11 h-11 rounded-full bg-gradient-to-br from-[#d946ef] to-[#7c3aed] text-white shadow-[0_6px_24px_rgba(168,85,247,0.5)] border border-white/20 flex items-center justify-center hover:scale-105 transition-transform"
        >
          <ArrowUp className="w-5 h-5" aria-hidden="true" />
        </button>
      )}

      {/* Immersive Video Player Modal */}
      {playerState && (
        <Suspense fallback={null}>
          <VideoPlayerModal
            item={playerState.item}
            initialEpisodeNumber={playerState.episodeNumber}
            initialWatchPartyCode={playerState.partyCode}
            autoOpenWatchParty={playerState.autoOpenWatchParty}
            autoCreateWatchParty={playerState.autoCreateWatchParty}
            onClose={() => {
              setPlayerState(null);
              setActiveWatchPartyCode(null);
              try {
                const u = new URL(window.location.href);
                if (u.searchParams.has('party')) {
                  u.searchParams.delete('party');
                  window.history.replaceState({}, '', u.toString());
                }
              } catch {
                // ignore URL errors
              }
            }}
          />
        </Suspense>
      )}

      {/* Immersive Manga / Manhwa / Manhua Chapter Reader Modal */}
      {readerState && (
        <Suspense fallback={null}>
          <MangaReaderModal
            item={readerState.item}
            initialChapterNumber={readerState.chapterNumber}
            onClose={() => setReaderState(null)}
          />
        </Suspense>
      )}

      {/* 3-Tier Membership Pricing Modal */}
      <SubscriptionPricingModal
        isOpen={pricingModalState.isOpen}
        onClose={closePricingModal}
        highlightTier={pricingModalState.highlightTier}
        blockedReason={pricingModalState.blockedReason}
      />

      {/* PIN-Locked Family Profiles Modal */}
      <FamilyProfileModal isOpen={familyModalOpen} onClose={closeFamilyModal} />

      {/* Watch Party Co-Watching Room Launcher */}
      <WatchPartyLauncherModal
        isOpen={watchPartyLauncherOpen}
        onClose={closeWatchPartyLauncher}
        availableAnime={allKnownItems.filter(
          (m) => !isReadableMediaType(m.mediaType) && isItemAllowedForProfile(m, activeFamilyProfile)
        )}
        onEnterPartyPlayer={(item, ep, partyCode) => {
          handledPartyCodesRef.current.add(partyCode);
          if (!user) {
            setAuthGateData({
              open: true,
              reason: formatAuthGateReason('watch', item.title, locale, ep),
              targetTitle: item.title,
              pendingAction: () => setPlayerState({ item, episodeNumber: ep, partyCode }),
            });
            return;
          }
          setPlayerState({ item, episodeNumber: ep, partyCode });
        }}
      />

      {/* Cross-Device & Smart TV Cast Modal */}
      <CastModal />

      {/* Discord-Style UI & Profile Customization Studio */}
      <Suspense fallback={null}>
        <CustomizationStudioModal />
      </Suspense>

      {/* Mandatory Unskippable Pre-Roll Ad Modal (Free Users Only; VIP/Legend 100% Ad-Free) */}
      <UnskippableAdModal />

      {/* One-Time 18+ Age Verification Gate when opening a mature search result */}
      <AgeVerificationModal
        isOpen={Boolean(pendingAdultMedia)}
        onClose={() => setPendingAdultMedia(null)}
        onVerified={() => {
          const target = pendingAdultMedia;
          setPendingAdultMedia(null);
          if (target) {
            setSelectedMedia(target);
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }
        }}
      />

      {/* Click-to-Watch / Sign In & Create Account Modal */}
      <AuthGateModal
        isOpen={authGateData.open}
        reason={authGateData.reason}
        targetTitle={authGateData.targetTitle}
        onClose={() => setAuthGateData({ open: false })}
        onOpenPricing={() =>
          openPricingModal(
            locale === 'bn'
              ? 'ফ্রি, ভিআইপি ও লিজেন্ড — ৩টি মেম্বারশিপ প্ল্যান দেখুন। আনলক করতে সাইন ইন করুন।'
              : 'Explore our 3 plans (Free Explorer, Soraka VIP & Otaku Legend). Sign in to subscribe & unlock.',
            'vip'
          )
        }
      />
      <CommandPaletteModal
        isOpen={commandPaletteOpen}
        onClose={() => setCommandPaletteOpen(false)}
        locale={locale}
        toggleLocale={toggleLocale}
        activeRoute={route}
        onNavigate={handleNavigate}
        catalog={allKnownItems}
        onSelectMedia={handleSelectMedia}
        showMatureNavLink={showMatureNavLink}
        canAccessAdminConsole={canAccessAdminConsole}
        currentAmbience={effectiveSiteTheme.ambienceEffect}
        onChangeAmbience={(effect) => updateDiyCustomization({ siteTheme: { ambienceEffect: effect, templateId: 'custom' } })}
        onSurpriseTheme={handleRemixSurpriseTheme}
        onOpenCustomizationStudio={() => openCustomizationStudio('diy')}
        onOpenWatchParty={openWatchPartyLauncher}
        onOpenCast={() => openCastModal(null)}
        onOpenPricing={() => openPricingModal(undefined, 'vip')}
      />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <I18nProvider>
        <PlatformProvider>
          <SorakaPlatformApp />
        </PlatformProvider>
      </I18nProvider>
    </ErrorBoundary>
  );
}
