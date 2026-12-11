import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import { auth, googleProvider } from '../lib/firebase';
import {
  createMediaReview,
  deleteProgressBookmark,
  ensureUserDocuments,
  subscribePublicReviews,
  subscribeUserLibrary,
  subscribeUserProgress,
  subscribeUserProfile,
  updateUserPreferences,
  upsertLibraryEntry,
  upsertProgressBookmark,
} from '../services/firestoreService';
import { WORLDWIDE_CATALOG } from '../data/catalog';
import type {
  AudioLanguage,
  LibraryEntry,
  MediaItem,
  ProgressEntry,
  RecommendationResult,
  ReviewEntry,
  SubtitleLanguage,
  SubscriptionTier,
  UserProfile,
  UserSubscription,
  VideoResolution,
  WatchlistStatus,
} from '../types/media';
import { computePersonalizedRecommendations } from '../utils/recommendations';
import { normalizeMediaId } from '../utils/validation';
import { isSuperAdminEmail } from '../data/subscriptions';
import {
  createCustomCollection,
  removeCollectionById,
  toggleItemInCollection,
  type CustomCollection,
} from '../utils/collections';
import {
  listOfflineChapters,
  removeOfflineChapter as deleteOfflineChapterStore,
  saveChapterOffline as saveOfflineChapterStore,
  type OfflineChapterRecord,
} from '../utils/offlineChapters';
import {
  cancelOfflineEpisodeDownload as cancelOfflineEpisodeDownloadStore,
  clearAllOfflineMedia,
  listOfflineEpisodes,
  makeOfflineEpisodeKey,
  removeOfflineEpisode as deleteOfflineEpisodeStore,
  saveEpisodeOffline as saveOfflineEpisodeStore,
  type OfflineEpisodeRecord,
} from '../utils/offlineVault';
import {
  buildDefaultFamilyProfiles,
  createFamilyProfileEntry,
  hashProfilePin,
  verifyProfilePin,
  type FamilyProfile,
} from '../utils/familyProfiles';
import type { TimedLine } from '../utils/episodeHelpers';
import { normalizeCastCode } from '../utils/castSession';
import { normalizePartyCode } from '../utils/watchParty';
import {
  DEFAULT_AD_CONFIG,
  DEFAULT_USER_CUSTOMIZATION_STATE,
  type AdNetworkConfig,
  type CustomizationTemplate,
  type DiscordProfileConfig,
  type SiteThemeConfig,
  type UserCustomizationState,
} from '../data/customizationTemplates';
import {
  applyTemplateToCustomizationState,
  grantAdRewardUnlock,
  isCustomizationItemUnlocked,
  resolveEffectiveThemeCssVars,
  sanitizeAdNetworkConfig,
  sanitizeCustomizationState,
} from '../utils/customization';

export type AccountStatus = 'active' | 'whitelisted' | 'blocked' | 'banned';

export interface PendingPaymentSummary {
  id: string;
  requestedTier: 'vip' | 'ultimate';
  billingCycle: 'monthly' | 'yearly';
  paymentMethod: 'bKash' | 'Nagad' | 'Card' | 'GooglePay';
  amountBdt: number;
  senderNumber: string;
  transactionId: string;
  status: 'pending' | 'approved' | 'rejected';
  createdAtMs: number;
}

export interface CastTargetPayload {
  mediaId: string;
  title: string;
  mediaType: MediaItem['mediaType'];
  coverUrl: string;
  bannerUrl?: string;
  episodeNumber?: number;
  episodeTitle?: string;
  chapterNumber?: number;
  chapterTitle?: string;
  pageNumber?: number;
  pageUrls?: string[];
  streamUrl?: string;
  streamKind?: 'video' | 'iframe' | 'youtube' | 'cinema';
  youtubeVideoId?: string;
  isPlaying?: boolean;
}

const LOCAL_STORAGE_KEY = 'soraka_tv_local_state_v1';

const SEED_REVIEWS: ReviewEntry[] = [
  {
    reviewId: 'seed-rev-1',
    mediaId: 'celestial-blade-kyoto-mist',
    userId: 'seed-user-1',
    authorName: 'Ayaan Karim',
    authorPhoto: '',
    rating: 10,
    comment:
      'The rain choreography over the torii shrine in episode 1 sets an unforgettable mood. Bangla subtitles are crisp and natural.',
    spoiler: false,
    isPublic: true,
    createdAtMs: Date.now() - 86400000 * 3,
  },
  {
    reviewId: 'seed-rev-2',
    mediaId: 'abyss-ascension',
    userId: 'seed-user-2',
    authorName: 'Min-ji Park',
    authorPhoto: '',
    rating: 9,
    comment:
      'Vertical scroll pacing in the chapter reader feels effortless on mobile. The monolith reveal in chapter 3 is iconic.',
    spoiler: false,
    isPublic: true,
    createdAtMs: Date.now() - 86400000 * 2,
  },
  {
    reviewId: 'seed-rev-3',
    mediaId: 'jade-immortal-ascent',
    userId: 'seed-user-3',
    authorName: 'Wei Lin',
    authorPhoto: '',
    rating: 9,
    comment:
      'One of the finest ink-wash donghua adaptations this year—Mandarin audio with 1080p stream looks razor sharp.',
    spoiler: false,
    isPublic: true,
    createdAtMs: Date.now() - 86400000,
  },
];

interface LocalPersistedState {
  profile: UserProfile;
  library: Record<string, LibraryEntry>;
  progress: Record<string, ProgressEntry>;
  localReviews: ReviewEntry[];
  collections: CustomCollection[];
  readNotificationIds: Record<string, boolean>;
  subscription: UserSubscription;
}

const DEFAULT_SUBSCRIPTION: UserSubscription = {
  tier: 'free',
  billingCycle: 'monthly',
  renewsAtMs: Date.now() + 30 * 86400000,
  status: 'active',
};

const DEFAULT_PROFILE: UserProfile = {
  uid: 'guest-viewer',
  displayName: 'Guest Viewer',
  photoUrl: '',
  preferredAudio: 'Japanese',
  preferredSubtitle: 'English',
  preferredResolution: 'Auto',
  favoriteGenres: ['Action', 'Dark Fantasy'],
};

const CUSTOM_PROFILE_PREFIX = 'soraka_profile_custom_v1_';
const FAMILY_PROFILES_PREFIX = 'soraka_family_profiles_v1_';

interface CustomProfileAppearance {
  photoUrl?: string;
  bannerUrl?: string;
}

interface FamilyProfileStoreState {
  profiles: FamilyProfile[];
  activeProfileId: string;
}

function loadFamilyProfilesState(
  uid: string,
  ownerName: string,
  ownerAvatar: string
): FamilyProfileStoreState {
  const defaults = buildDefaultFamilyProfiles(ownerName, ownerAvatar);
  try {
    const raw = localStorage.getItem(`${FAMILY_PROFILES_PREFIX}${uid}`);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed?.profiles) && parsed.profiles.length > 0) {
        const list = parsed.profiles as FamilyProfile[];
        const activeId =
          typeof parsed.activeProfileId === 'string' &&
          list.some((p) => p.id === parsed.activeProfileId)
            ? parsed.activeProfileId
            : list[0].id;
        return { profiles: list, activeProfileId: activeId };
      }
    }
  } catch {
    // Ignore storage error
  }
  return { profiles: defaults, activeProfileId: defaults[0].id };
}

function saveFamilyProfilesState(uid: string, state: FamilyProfileStoreState): void {
  try {
    localStorage.setItem(`${FAMILY_PROFILES_PREFIX}${uid}`, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors
  }
}

function loadCustomProfileAppearance(uid: string): CustomProfileAppearance {
  try {
    const raw = localStorage.getItem(`${CUSTOM_PROFILE_PREFIX}${uid}`);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        photoUrl: typeof parsed.photoUrl === 'string' ? parsed.photoUrl : undefined,
        bannerUrl: typeof parsed.bannerUrl === 'string' ? parsed.bannerUrl : undefined,
      };
    }
  } catch {
    // Ignore storage error
  }
  return {};
}

function saveCustomProfileAppearance(uid: string, patch: CustomProfileAppearance): void {
  try {
    const prev = loadCustomProfileAppearance(uid);
    const next: CustomProfileAppearance = { ...prev, ...patch };
    localStorage.setItem(`${CUSTOM_PROFILE_PREFIX}${uid}`, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
}

function loadLocalState(): LocalPersistedState {
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        profile: parsed.profile || DEFAULT_PROFILE,
        library: parsed.library || {},
        progress: parsed.progress || {},
        localReviews: Array.isArray(parsed.localReviews) ? parsed.localReviews : [],
        collections: Array.isArray(parsed.collections) ? parsed.collections : [],
        readNotificationIds: parsed.readNotificationIds || {},
        subscription: parsed.subscription || DEFAULT_SUBSCRIPTION,
      };
    }
  } catch {
    // Ignore malformed localStorage
  }
  return {
    profile: DEFAULT_PROFILE,
    library: {},
    progress: {},
    localReviews: [],
    collections: [],
    readNotificationIds: {},
    subscription: DEFAULT_SUBSCRIPTION,
  };
}

const CUSTOMIZATION_STORAGE_PREFIX = 'soraka_customization_v1_';

function loadCustomizationLocal(userKey: string): UserCustomizationState {
  try {
    const raw = localStorage.getItem(`${CUSTOMIZATION_STORAGE_PREFIX}${userKey}`);
    if (raw) {
      return sanitizeCustomizationState(JSON.parse(raw));
    }
  } catch {
    // Ignore storage error
  }
  return DEFAULT_USER_CUSTOMIZATION_STATE;
}

function saveCustomizationLocal(userKey: string, state: UserCustomizationState): void {
  try {
    localStorage.setItem(`${CUSTOMIZATION_STORAGE_PREFIX}${userKey}`, JSON.stringify(state));
  } catch {
    // Ignore quota errors
  }
}

export type StudioTabId = 'templates' | 'diy' | 'discord';

export interface RewardedAdPromptState {
  isOpen: boolean;
  itemKey: string;
  itemLabel: string;
  itemLabelBn?: string;
}

interface PlatformContextValue {
  user: User | null;
  authReady: boolean;
  authError: string | null;
  profile: UserProfile;
  library: Record<string, LibraryEntry>;
  progress: Record<string, ProgressEntry>;
  reviews: ReviewEntry[];
  extraCatalogItems: Record<string, MediaItem>;
  recommendations: RecommendationResult[];
  collections: CustomCollection[];
  offlineChapters: OfflineChapterRecord[];
  offlineEpisodes: OfflineEpisodeRecord[];
  offlineEpisodeProgress: Record<string, number>;
  readNotificationIds: Record<string, boolean>;
  registerMediaItems: (items: MediaItem[]) => void;
  signInWithGoogle: () => Promise<void>;
  signInWithEmail: (email: string, pass: string) => Promise<void>;
  signUpWithEmail: (email: string, pass: string, displayName: string) => Promise<void>;
  clearAuthError: () => void;
  signOutUser: () => Promise<void>;
  updateProfilePrefs: (prefs: Partial<UserProfile>) => Promise<void>;
  setWatchlistStatus: (item: MediaItem, status: WatchlistStatus) => Promise<void>;
  toggleFavorite: (item: MediaItem) => Promise<void>;
  toggleLike: (item: MediaItem) => Promise<void>;
  saveProgressBookmark: (
    item: MediaItem,
    update: Partial<Omit<ProgressEntry, 'userId' | 'mediaId' | 'title' | 'mediaType' | 'origin' | 'coverUrl' | 'genres' | 'updatedAtMs'>>
  ) => Promise<void>;
  removeProgressBookmark: (mediaId: string) => Promise<void>;
  submitReview: (mediaId: string, rating: number, comment: string, spoiler: boolean) => Promise<void>;
  createCollection: (name: string, description?: string) => void;
  toggleInCollection: (collectionId: string, item: MediaItem) => void;
  deleteCollection: (collectionId: string) => void;
  saveOfflineChapter: (params: {
    item: MediaItem;
    chapterNumber: number;
    chapterTitle: string;
    pages: string[];
  }) => Promise<OfflineChapterRecord>;
  deleteOfflineChapter: (mediaId: string, chapterNumber: number) => Promise<void>;
  saveOfflineEpisode: (params: {
    item: MediaItem;
    episodeNumber: number;
    episodeTitle: string;
    durationSeconds: number;
    resolution: string;
    streamUrl?: string;
    streamKind?: 'video' | 'iframe' | 'youtube' | 'cinema';
    youtubeVideoId?: string;
    subtitles?: TimedLine[];
  }) => Promise<OfflineEpisodeRecord>;
  cancelOfflineEpisodeDownload: (mediaId: string, episodeNumber: number) => void;
  deleteOfflineEpisode: (mediaId: string, episodeNumber: number) => Promise<void>;
  clearAllOfflineStorage: () => Promise<void>;
  familyProfiles: FamilyProfile[];
  activeFamilyProfile: FamilyProfile;
  familyModalOpen: boolean;
  openFamilyModal: () => void;
  closeFamilyModal: () => void;
  switchFamilyProfile: (profileId: string, pin?: string) => { ok: boolean; error?: string };
  createFamilyProfile: (params: {
    name: string;
    avatarUrl: string;
    kidsSafe: boolean;
    pin?: string;
  }) => FamilyProfile;
  removeFamilyProfile: (profileId: string) => void;
  updateFamilyProfilePin: (profileId: string, pin: string) => void;
  activeWatchPartyCode: string | null;
  setActiveWatchPartyCode: (code: string | null) => void;
  watchPartyLauncherOpen: boolean;
  openWatchPartyLauncher: () => void;
  closeWatchPartyLauncher: () => void;
  markNotificationRead: (id: string) => void;
  markAllNotificationsRead: (ids: string[]) => void;
  subscription: UserSubscription;
  accountStatus: AccountStatus;
  pendingPayment: PendingPaymentSummary | null;
  refreshUserStatus: () => Promise<void>;
  submitPaymentVerification: (params: {
    tier: 'vip' | 'ultimate';
    billingCycle: 'monthly' | 'yearly';
    paymentMethod: 'bKash' | 'Nagad' | 'Card' | 'GooglePay';
    senderNumber: string;
    transactionId: string;
  }) => Promise<{ ok: boolean; error?: string; payment?: PendingPaymentSummary }>;
  upgradeSubscription: (
    tier: SubscriptionTier,
    billingCycle?: 'monthly' | 'yearly',
    paymentMethod?: 'bKash' | 'Nagad' | 'Card' | 'GooglePay'
  ) => Promise<void>;
  cancelSubscription: () => Promise<void>;
  pricingModalState: { isOpen: boolean; highlightTier: SubscriptionTier; blockedReason?: string };
  openPricingModal: (blockedReason?: string, highlightTier?: SubscriptionTier) => void;
  closePricingModal: () => void;
  castModalState: { isOpen: boolean; target?: CastTargetPayload | null };
  activeCastCode: string | null;
  setActiveCastCode: (code: string | null) => void;
  activeReceiverCode: string | null;
  tvDisplayMode: boolean;
  openCastModal: (target?: CastTargetPayload | null) => void;
  closeCastModal: () => void;
  enterCastReceiver: (code: string) => void;
  exitCastReceiver: () => void;
  enterTvWaitMode: () => void;
  exitTvWaitMode: () => void;
  customization: UserCustomizationState;
  adConfig: AdNetworkConfig;
  studioModalState: { isOpen: boolean; initialTab: StudioTabId };
  openCustomizationStudio: (initialTab?: StudioTabId) => void;
  closeCustomizationStudio: () => void;
  rewardedAdState: RewardedAdPromptState;
  requestAdUnlock: (params: {
    itemKey: string;
    itemLabel: string;
    itemLabelBn?: string;
    onUnlocked?: (nextState: UserCustomizationState) => void;
  }) => void;
  completeRewardedAd: () => Promise<void>;
  cancelRewardedAd: () => void;
  applyCustomizationTemplate: (template: CustomizationTemplate) => void;
  updateDiyCustomization: (patch: {
    siteTheme?: Partial<SiteThemeConfig>;
    discordProfile?: Partial<DiscordProfileConfig>;
  }) => void;
  resetCustomizationToDefault: () => void;
  isItemUnlocked: (itemKey: string) => boolean;
  refreshAdConfig: () => Promise<void>;
}

const PlatformContext = createContext<PlatformContextValue | null>(null);

export function PlatformProvider({ children }: { children: React.ReactNode }) {
  const initialLocal = useMemo(() => loadLocalState(), []);
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [localState, setLocalState] = useState<LocalPersistedState>(initialLocal);
  const [cloudProfile, setCloudProfile] = useState<UserProfile | null>(null);
  const [cloudLibrary, setCloudLibrary] = useState<Record<string, LibraryEntry>>({});
  const [cloudProgress, setCloudProgress] = useState<Record<string, ProgressEntry>>({});
  const [cloudReviews, setCloudReviews] = useState<ReviewEntry[]>([]);
  const [extraCatalogItems, setExtraCatalogItems] = useState<Record<string, MediaItem>>({});
  const [offlineChapters, setOfflineChapters] = useState<OfflineChapterRecord[]>(() =>
    listOfflineChapters()
  );
  const [offlineEpisodes, setOfflineEpisodes] = useState<OfflineEpisodeRecord[]>(() =>
    listOfflineEpisodes()
  );
  const [offlineEpisodeProgress, setOfflineEpisodeProgress] = useState<Record<string, number>>({});
  const [familyModalOpen, setFamilyModalOpen] = useState(false);
  const [familyStore, setFamilyStore] = useState<FamilyProfileStoreState>(() =>
    loadFamilyProfilesState('guest-viewer', 'Guest Viewer', '')
  );
  const [activeWatchPartyCode, setActiveWatchPartyCode] = useState<string | null>(() => {
    try {
      const code = new URLSearchParams(window.location.search).get('party');
      const normalized = normalizePartyCode(code);
      return normalized.length >= 4 ? normalized : null;
    } catch {
      return null;
    }
  });
  const [watchPartyLauncherOpen, setWatchPartyLauncherOpen] = useState(false);
  const [pricingModalState, setPricingModalState] = useState<{
    isOpen: boolean;
    highlightTier: SubscriptionTier;
    blockedReason?: string;
  }>({ isOpen: false, highlightTier: 'vip' });
  const [castModalState, setCastModalState] = useState<{
    isOpen: boolean;
    target?: CastTargetPayload | null;
  }>({ isOpen: false, target: null });
  const [activeCastCode, setActiveCastCode] = useState<string | null>(null);
  const [activeReceiverCode, setActiveReceiverCode] = useState<string | null>(() => {
    try {
      const code = new URLSearchParams(window.location.search).get('cast');
      const normalized = normalizeCastCode(code);
      return normalized.length >= 4 ? normalized : null;
    } catch {
      return null;
    }
  });
  const [tvDisplayMode, setTvDisplayMode] = useState<boolean>(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      return params.get('tv') === '1';
    } catch {
      return false;
    }
  });
  const [customAppearanceVersion, setCustomAppearanceVersion] = useState(0);
  const [accountStatus, setAccountStatus] = useState<AccountStatus>('active');
  const [customization, setCustomization] = useState<UserCustomizationState>(() =>
    loadCustomizationLocal('guest')
  );
  const [adConfig, setAdConfig] = useState<AdNetworkConfig>(DEFAULT_AD_CONFIG);
  const [studioModalState, setStudioModalState] = useState<{
    isOpen: boolean;
    initialTab: StudioTabId;
  }>({ isOpen: false, initialTab: 'templates' });
  const [rewardedAdState, setRewardedAdState] = useState<RewardedAdPromptState>({
    isOpen: false,
    itemKey: '',
    itemLabel: '',
  });
  const pendingAdUnlockCallbackRef = useRef<((nextState: UserCustomizationState) => void) | null>(null);
  const [serverTier, setServerTier] = useState<SubscriptionTier | null>(null);
  const [pendingPayment, setPendingPayment] = useState<PendingPaymentSummary | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(localState));
    } catch {
      // Ignore storage quota errors
    }
  }, [localState]);

  useEffect(() => {
    const unsubAuth = onAuthStateChanged(auth, async (firebaseUser) => {
      setUser(firebaseUser);
      setAuthReady(true);
      if (firebaseUser) {
        try {
          await ensureUserDocuments(
            firebaseUser.uid,
            firebaseUser.displayName || 'Soraka Viewer',
            firebaseUser.email,
            firebaseUser.photoURL
          );
        } catch (err) {
          console.error(err);
        }
      }
    });

    const unsubReviews = subscribePublicReviews((list) => {
      setCloudReviews(list);
    });

    return () => {
      unsubAuth();
      unsubReviews();
    };
  }, []);

  const refreshUserStatus = useCallback(async () => {
    const email = user?.email?.trim().toLowerCase();
    if (!email) {
      setAccountStatus('active');
      setServerTier(null);
      setPendingPayment(null);
      return;
    }
    try {
      const params = new URLSearchParams({
        email,
        displayName: user?.displayName || localState.profile.displayName || '',
      });
      const res = await fetch(`/api/user/status?${params.toString()}`);
      if (!res.ok) return;
      const data = await res.json();
      if (
        data?.status === 'active' ||
        data?.status === 'whitelisted' ||
        data?.status === 'blocked' ||
        data?.status === 'banned'
      ) {
        setAccountStatus(data.status);
      }
      if (data?.tier === 'free' || data?.tier === 'vip' || data?.tier === 'ultimate') {
        setServerTier(data.tier);
      }
      setPendingPayment(data?.pendingPayment || null);
    } catch {
      // keep existing status on transient network error
    }
  }, [user?.email, user?.displayName, localState.profile.displayName]);

  useEffect(() => {
    if (!authReady || !user) {
      setCloudProfile(null);
      setCloudLibrary({});
      setCloudProgress({});
      setAccountStatus('active');
      setServerTier(null);
      setPendingPayment(null);
      return;
    }

    const unsubProf = subscribeUserProfile(user.uid, (p) => setCloudProfile(p));
    const unsubLib = subscribeUserLibrary(user.uid, (l) => setCloudLibrary(l));
    const unsubProg = subscribeUserProgress(user.uid, (pr) => setCloudProgress(pr));

    if (user.email) {
      fetch('/api/users/heartbeat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: user.email,
          displayName: user.displayName || localState.profile.displayName || 'Soraka Viewer',
        }),
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          if (data?.user) {
            if (
              data.user.status === 'active' ||
              data.user.status === 'whitelisted' ||
              data.user.status === 'blocked' ||
              data.user.status === 'banned'
            ) {
              setAccountStatus(data.user.status);
            }
            if (
              data.user.tier === 'free' ||
              data.user.tier === 'vip' ||
              data.user.tier === 'ultimate'
            ) {
              setServerTier(data.user.tier);
            }
          }
          if (data?.pendingPayment !== undefined) {
            setPendingPayment(data.pendingPayment || null);
          }
        })
        .catch(() => {});
    }

    const statusPoll = window.setInterval(() => {
      void refreshUserStatus();
    }, 20000);

    return () => {
      unsubProf();
      unsubLib();
      unsubProg();
      window.clearInterval(statusPoll);
    };
  }, [authReady, user, localState.profile.displayName, refreshUserStatus]);

  const activeProfile = useMemo(() => {
    void customAppearanceVersion;
    const base = user && cloudProfile ? cloudProfile : localState.profile;
    const uidKey = user ? user.uid : 'guest-viewer';
    const custom = loadCustomProfileAppearance(uidKey);
    return {
      ...base,
      photoUrl: custom.photoUrl !== undefined ? custom.photoUrl : base.photoUrl,
      bannerUrl: custom.bannerUrl !== undefined ? custom.bannerUrl : base.bannerUrl,
    };
  }, [user, cloudProfile, localState.profile, customAppearanceVersion]);

  const activeUidKey = user ? user.uid : 'guest-viewer';

  useEffect(() => {
    const loaded = loadFamilyProfilesState(
      activeUidKey,
      user?.displayName || activeProfile.displayName,
      activeProfile.photoUrl || user?.photoURL || ''
    );
    setFamilyStore(loaded);
  }, [activeUidKey, user?.displayName, user?.photoURL, activeProfile.displayName, activeProfile.photoUrl]);

  const activeFamilyProfile = useMemo(() => {
    return (
      familyStore.profiles.find((p) => p.id === familyStore.activeProfileId) ||
      familyStore.profiles[0]
    );
  }, [familyStore]);
  const activeLibrary = user ? cloudLibrary : localState.library;
  const activeProgress = user ? cloudProgress : localState.progress;

  const stateRef = useRef({
    user,
    activeProfile,
    activeLibrary,
    activeProgress,
    cloudLibrary,
    cloudProgress,
  });
  stateRef.current = {
    user,
    activeProfile,
    activeLibrary,
    activeProgress,
    cloudLibrary,
    cloudProgress,
  };

  const combinedReviews = useMemo(() => {
    const merged = [...cloudReviews, ...localState.localReviews, ...SEED_REVIEWS];
    const seen = new Set<string>();
    return merged
      .filter((r) => {
        if (seen.has(r.reviewId)) return false;
        seen.add(r.reviewId);
        return true;
      })
      .sort((a, b) => b.createdAtMs - a.createdAtMs);
  }, [cloudReviews, localState.localReviews]);

  const fullCatalog = useMemo(() => {
    const map = new Map<string, MediaItem>();
    for (const item of WORLDWIDE_CATALOG) map.set(item.id, item);
    for (const item of Object.values(extraCatalogItems)) {
      if (!map.has(item.id)) map.set(item.id, item);
    }
    return Array.from(map.values());
  }, [extraCatalogItems]);

  const recommendations = useMemo(() => {
    return computePersonalizedRecommendations(
      fullCatalog,
      Object.values(activeProgress),
      Object.values(activeLibrary),
      activeProfile.favoriteGenres,
      8
    );
  }, [fullCatalog, activeProgress, activeLibrary, activeProfile.favoriteGenres]);

  const registerMediaItems = useCallback((items: MediaItem[]) => {
    setExtraCatalogItems((prev) => {
      const next = { ...prev };
      let changed = false;
      for (const item of items) {
        if (!next[item.id]) {
          next[item.id] = item;
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, []);

  const signInWithGoogle = useCallback(async () => {
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err: any) {
      const msg = err?.message || 'Google sign-in was cancelled or blocked by the browser.';
      setAuthError(msg);
      throw err;
    }
  }, []);

  const signInWithEmail = useCallback(async (email: string, pass: string) => {
    setAuthError(null);
    try {
      await signInWithEmailAndPassword(auth, email.trim(), pass);
    } catch (err: any) {
      const msg =
        err?.code === 'auth/invalid-credential' ||
        err?.code === 'auth/user-not-found' ||
        err?.code === 'auth/wrong-password'
          ? 'Invalid email or password. Please verify your credentials.'
          : err?.code === 'auth/operation-not-allowed'
          ? 'Email authentication is not enabled on this Firebase project. Please continue with Google.'
          : err?.message || 'Failed to sign in with email.';
      setAuthError(msg);
      throw new Error(msg);
    }
  }, []);

  const signUpWithEmail = useCallback(
    async (email: string, pass: string, displayName: string) => {
      setAuthError(null);
      try {
        const cred = await createUserWithEmailAndPassword(auth, email.trim(), pass);
        if (cred.user && displayName.trim()) {
          try {
            await updateProfile(cred.user, { displayName: displayName.trim() });
          } catch {
            // Profile update non-fatal
          }
        }
      } catch (err: any) {
        const msg =
          err?.code === 'auth/email-already-in-use'
            ? 'An account with this email already exists. Please sign in instead.'
            : err?.code === 'auth/weak-password'
            ? 'Password must be at least 6 characters.'
            : err?.code === 'auth/operation-not-allowed'
            ? 'Email sign-up is not enabled on this Firebase project. Please continue with Google.'
            : err?.message || 'Failed to create account.';
        setAuthError(msg);
        throw new Error(msg);
      }
    },
    []
  );

  const clearAuthError = useCallback(() => {
    setAuthError(null);
  }, []);

  const signOutUser = useCallback(async () => {
    await signOut(auth);
  }, []);

  const updateProfilePrefs = useCallback(async (prefs: Partial<UserProfile>) => {
    const { user: curUser, activeProfile: curProfile } = stateRef.current;
    const uidKey = curUser ? curUser.uid : 'guest-viewer';
    const nextProfile: UserProfile = {
      ...curProfile,
      ...prefs,
      preferredAudio: (prefs.preferredAudio || curProfile.preferredAudio) as AudioLanguage,
      preferredSubtitle: (prefs.preferredSubtitle || curProfile.preferredSubtitle) as SubtitleLanguage,
      preferredResolution: (prefs.preferredResolution || curProfile.preferredResolution) as VideoResolution,
    };

    if (prefs.photoUrl !== undefined || prefs.bannerUrl !== undefined) {
      saveCustomProfileAppearance(uidKey, {
        ...(prefs.photoUrl !== undefined ? { photoUrl: prefs.photoUrl } : {}),
        ...(prefs.bannerUrl !== undefined ? { bannerUrl: prefs.bannerUrl } : {}),
      });
      setCustomAppearanceVersion((v) => v + 1);
    }

    if (curUser) {
      // Firestore users/{uid} enforces strict schema (no bannerUrl, photoUrl <= 500 chars)
      const safeCloudPhotoUrl =
        nextProfile.photoUrl && nextProfile.photoUrl.length <= 450 ? nextProfile.photoUrl : '';
      const { bannerUrl: _omitBanner, ...firestoreSafeBase } = nextProfile;
      await updateUserPreferences(curUser.uid, {
        ...firestoreSafeBase,
        photoUrl: safeCloudPhotoUrl,
      });
    } else {
      setLocalState((prev) => ({ ...prev, profile: nextProfile }));
    }
  }, []);

  const upsertLibraryLocalOrCloud = useCallback(
    async (item: MediaItem, updater: (existing: LibraryEntry) => LibraryEntry) => {
      const { user: curUser, activeLibrary: curLib, cloudLibrary: curCloudLib } = stateRef.current;
      const safeId = normalizeMediaId(item.id);
      const uid = curUser ? normalizeMediaId(curUser.uid) : 'guest-viewer';
      const existing = curLib[safeId] || {
        userId: uid,
        mediaId: safeId,
        title: item.title,
        mediaType: item.mediaType,
        origin: item.origin,
        coverUrl: item.coverUrl,
        genres: item.genres,
        watchlistStatus: 'None' as WatchlistStatus,
        isFavorite: false,
        isLiked: false,
        updatedAtMs: Date.now(),
      };
      const next = updater({ ...existing, updatedAtMs: Date.now() });
      if (curUser) {
        await upsertLibraryEntry(curUser.uid, next, Boolean(curCloudLib[safeId]));
      } else {
        setLocalState((prev) => ({
          ...prev,
          library: { ...prev.library, [safeId]: next },
        }));
      }
    },
    []
  );

  const setWatchlistStatus = useCallback(
    async (item: MediaItem, status: WatchlistStatus) => {
      await upsertLibraryLocalOrCloud(item, (cur) => ({ ...cur, watchlistStatus: status }));
    },
    [upsertLibraryLocalOrCloud]
  );

  const toggleFavorite = useCallback(
    async (item: MediaItem) => {
      await upsertLibraryLocalOrCloud(item, (cur) => ({ ...cur, isFavorite: !cur.isFavorite }));
    },
    [upsertLibraryLocalOrCloud]
  );

  const toggleLike = useCallback(
    async (item: MediaItem) => {
      await upsertLibraryLocalOrCloud(item, (cur) => ({ ...cur, isLiked: !cur.isLiked }));
    },
    [upsertLibraryLocalOrCloud]
  );

  const saveProgressBookmark = useCallback(
    async (
      item: MediaItem,
      update: Partial<Omit<ProgressEntry, 'userId' | 'mediaId' | 'title' | 'mediaType' | 'origin' | 'coverUrl' | 'genres' | 'updatedAtMs'>>
    ) => {
      const { user: curUser, activeProgress: curProg, cloudProgress: curCloudProg } = stateRef.current;
      const safeId = normalizeMediaId(item.id);
      const uid = curUser ? normalizeMediaId(curUser.uid) : 'guest-viewer';
      const existing = curProg[safeId] || {
        userId: uid,
        mediaId: safeId,
        title: item.title,
        mediaType: item.mediaType,
        origin: item.origin,
        coverUrl: item.coverUrl,
        genres: item.genres,
        episodeNumber: 0,
        totalEpisodes: item.episodeCount || 0,
        timestampSeconds: 0,
        durationSeconds: 1440,
        chapterNumber: 0,
        pageNumber: 0,
        totalPages: 10,
        percentComplete: 0,
        bookmarkNote: '',
        updatedAtMs: Date.now(),
      };
      const next: ProgressEntry = {
        ...existing,
        ...update,
        updatedAtMs: Date.now(),
      };
      if (curUser) {
        await upsertProgressBookmark(curUser.uid, next, Boolean(curCloudProg[safeId]));
      } else {
        setLocalState((prev) => ({
          ...prev,
          progress: { ...prev.progress, [safeId]: next },
        }));
      }
    },
    []
  );

  const removeProgressBookmark = useCallback(async (mediaId: string) => {
    const { user: curUser } = stateRef.current;
    const safeId = normalizeMediaId(mediaId);
    if (curUser) {
      await deleteProgressBookmark(curUser.uid, safeId);
    } else {
      setLocalState((prev) => {
        const nextProg = { ...prev.progress };
        delete nextProg[safeId];
        return { ...prev, progress: nextProg };
      });
    }
  }, []);

  const submitReview = useCallback(
    async (mediaId: string, rating: number, comment: string, spoiler: boolean) => {
      const { user: curUser, activeProfile: curProfile } = stateRef.current;
      const safeMediaId = normalizeMediaId(mediaId);
      const uid = curUser ? normalizeMediaId(curUser.uid) : 'guest-viewer';
      const review: ReviewEntry = {
        reviewId: normalizeMediaId(`rev-${uid.slice(0, 10)}-${safeMediaId.slice(0, 16)}-${Date.now()}`),
        mediaId: safeMediaId,
        userId: uid,
        authorName: curProfile.displayName || 'Guest Viewer',
        authorPhoto: curProfile.photoUrl || '',
        rating,
        comment,
        spoiler,
        isPublic: true,
        createdAtMs: Date.now(),
      };

      if (curUser) {
        await createMediaReview(review);
      } else {
        setLocalState((prev) => ({
          ...prev,
          localReviews: [review, ...prev.localReviews],
        }));
      }
    },
    []
  );

  const createCollection = useCallback((name: string, description = '') => {
    setLocalState((prev) => ({
      ...prev,
      collections: createCustomCollection(prev.collections, name, description),
    }));
  }, []);

  const toggleInCollection = useCallback((collectionId: string, item: MediaItem) => {
    setLocalState((prev) => ({
      ...prev,
      collections: toggleItemInCollection(prev.collections, collectionId, item),
    }));
  }, []);

  const deleteCollection = useCallback((collectionId: string) => {
    setLocalState((prev) => ({
      ...prev,
      collections: removeCollectionById(prev.collections, collectionId),
    }));
  }, []);

  const saveOfflineChapter = useCallback(
    async (params: {
      item: MediaItem;
      chapterNumber: number;
      chapterTitle: string;
      pages: string[];
    }) => {
      const record = await saveOfflineChapterStore(params);
      setOfflineChapters(listOfflineChapters());
      return record;
    },
    []
  );

  const deleteOfflineChapter = useCallback(async (mediaId: string, chapterNumber: number) => {
    await deleteOfflineChapterStore(mediaId, chapterNumber);
    setOfflineChapters(listOfflineChapters());
  }, []);

  const saveOfflineEpisode = useCallback(
    async (params: {
      item: MediaItem;
      episodeNumber: number;
      episodeTitle: string;
      durationSeconds: number;
      resolution: string;
      streamUrl?: string;
      streamKind?: 'video' | 'iframe' | 'youtube' | 'cinema';
      youtubeVideoId?: string;
      subtitles?: TimedLine[];
    }) => {
      const key = makeOfflineEpisodeKey(params.item.id, params.episodeNumber);
      setOfflineEpisodeProgress((prev) => ({ ...prev, [key]: 5 }));
      try {
        const record = await saveOfflineEpisodeStore(params, (pct) => {
          setOfflineEpisodeProgress((prev) => ({ ...prev, [key]: pct }));
        });
        setOfflineEpisodes(listOfflineEpisodes());
        return record;
      } finally {
        setOfflineEpisodes(listOfflineEpisodes());
        setOfflineEpisodeProgress((prev) => {
          const next = { ...prev };
          delete next[key];
          return next;
        });
      }
    },
    []
  );

  const cancelOfflineEpisodeDownload = useCallback((mediaId: string, episodeNumber: number) => {
    const key = makeOfflineEpisodeKey(mediaId, episodeNumber);
    cancelOfflineEpisodeDownloadStore(mediaId, episodeNumber);
    setOfflineEpisodes(listOfflineEpisodes());
    setOfflineEpisodeProgress((prev) => {
      const next = { ...prev };
      delete next[key];
      return next;
    });
  }, []);

  const deleteOfflineEpisode = useCallback(async (mediaId: string, episodeNumber: number) => {
    await deleteOfflineEpisodeStore(mediaId, episodeNumber);
    setOfflineEpisodes(listOfflineEpisodes());
  }, []);

  const clearAllOfflineStorage = useCallback(async () => {
    await clearAllOfflineMedia();
    setOfflineEpisodes([]);
    setOfflineChapters([]);
    setOfflineEpisodeProgress({});
  }, []);

  const openFamilyModal = useCallback(() => setFamilyModalOpen(true), []);
  const closeFamilyModal = useCallback(() => setFamilyModalOpen(false), []);

  const switchFamilyProfile = useCallback(
    (profileId: string, pin?: string): { ok: boolean; error?: string } => {
      const target = familyStore.profiles.find((p) => p.id === profileId);
      if (!target) return { ok: false, error: 'Profile not found' };
      if (target.pinHash && !verifyProfilePin(target, pin || '')) {
        return { ok: false, error: 'Incorrect 4-digit PIN. Please try again.' };
      }
      const nextState: FamilyProfileStoreState = {
        ...familyStore,
        activeProfileId: target.id,
      };
      setFamilyStore(nextState);
      saveFamilyProfilesState(activeUidKey, nextState);
      return { ok: true };
    },
    [activeUidKey, familyStore]
  );

  const createFamilyProfile = useCallback(
    (params: { name: string; avatarUrl: string; kidsSafe: boolean; pin?: string }) => {
      const created = createFamilyProfileEntry(params);
      const nextState: FamilyProfileStoreState = {
        profiles: [...familyStore.profiles, created],
        activeProfileId: created.id,
      };
      setFamilyStore(nextState);
      saveFamilyProfilesState(activeUidKey, nextState);
      return created;
    },
    [activeUidKey, familyStore]
  );

  const removeFamilyProfile = useCallback(
    (profileId: string) => {
      const target = familyStore.profiles.find((p) => p.id === profileId);
      if (!target || target.isOwner) return;
      const remaining = familyStore.profiles.filter((p) => p.id !== profileId);
      const nextActive =
        familyStore.activeProfileId === profileId
          ? remaining[0]?.id || 'owner-main'
          : familyStore.activeProfileId;
      const nextState: FamilyProfileStoreState = {
        profiles: remaining,
        activeProfileId: nextActive,
      };
      setFamilyStore(nextState);
      saveFamilyProfilesState(activeUidKey, nextState);
    },
    [activeUidKey, familyStore]
  );

  const updateFamilyProfilePin = useCallback(
    (profileId: string, pin: string) => {
      const hashed = hashProfilePin(pin);
      const nextProfiles = familyStore.profiles.map((p) =>
        p.id === profileId ? { ...p, pinHash: hashed || undefined } : p
      );
      const nextState: FamilyProfileStoreState = {
        ...familyStore,
        profiles: nextProfiles,
      };
      setFamilyStore(nextState);
      saveFamilyProfilesState(activeUidKey, nextState);
    },
    [activeUidKey, familyStore]
  );

  const openWatchPartyLauncher = useCallback(() => setWatchPartyLauncherOpen(true), []);
  const closeWatchPartyLauncher = useCallback(() => setWatchPartyLauncherOpen(false), []);

  const markNotificationRead = useCallback((id: string) => {
    setLocalState((prev) => ({
      ...prev,
      readNotificationIds: { ...prev.readNotificationIds, [id]: true },
    }));
  }, []);

  const markAllNotificationsRead = useCallback((ids: string[]) => {
    setLocalState((prev) => {
      const next = { ...prev.readNotificationIds };
      for (const id of ids) next[id] = true;
      return { ...prev, readNotificationIds: next };
    });
  }, []);

  const submitPaymentVerification = useCallback(
    async (params: {
      tier: 'vip' | 'ultimate';
      billingCycle: 'monthly' | 'yearly';
      paymentMethod: 'bKash' | 'Nagad' | 'Card' | 'GooglePay';
      senderNumber: string;
      transactionId: string;
    }): Promise<{ ok: boolean; error?: string; payment?: PendingPaymentSummary }> => {
      const curUser = stateRef.current.user;
      if (!curUser?.email) {
        return { ok: false, error: 'Please sign in before submitting payment verification.' };
      }
      try {
        const res = await fetch('/api/payments/submit', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            email: curUser.email,
            displayName:
              curUser.displayName || stateRef.current.activeProfile.displayName || 'Soraka Viewer',
            tier: params.tier,
            billingCycle: params.billingCycle,
            paymentMethod: params.paymentMethod,
            senderNumber: params.senderNumber.trim(),
            transactionId: params.transactionId.trim(),
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          return { ok: false, error: data?.error || 'Failed to submit payment verification.' };
        }
        if (data?.payment) {
          setPendingPayment(data.payment);
        }
        if (
          data?.currentTier === 'free' ||
          data?.currentTier === 'vip' ||
          data?.currentTier === 'ultimate'
        ) {
          setServerTier(data.currentTier);
        }
        return { ok: true, payment: data?.payment };
      } catch {
        return { ok: false, error: 'Network error while submitting payment verification.' };
      }
    },
    []
  );

  const upgradeSubscription = useCallback(
    async (
      tier: SubscriptionTier,
      billingCycle: 'monthly' | 'yearly' = 'monthly',
      paymentMethod: 'bKash' | 'Nagad' | 'Card' | 'GooglePay' = 'bKash'
    ) => {
      const renewDays = billingCycle === 'yearly' ? 365 : 30;
      const nextSub: UserSubscription = {
        tier,
        billingCycle,
        paymentMethod,
        renewsAtMs: Date.now() + renewDays * 86400000,
        status: 'active',
      };
      setServerTier(tier);
      setLocalState((prev) => ({
        ...prev,
        subscription: nextSub,
      }));
    },
    []
  );

  const cancelSubscription = useCallback(async () => {
    setServerTier('free');
    setLocalState((prev) => ({
      ...prev,
      subscription: {
        ...prev.subscription,
        tier: 'free',
        status: 'cancelled',
      },
    }));
  }, []);

  const openPricingModal = useCallback(
    (blockedReason?: string, highlightTier: SubscriptionTier = 'vip') => {
      setPricingModalState({ isOpen: true, highlightTier, blockedReason });
    },
    []
  );

  const closePricingModal = useCallback(() => {
    setPricingModalState((prev) => ({ ...prev, isOpen: false }));
  }, []);

  const openCastModal = useCallback((target?: CastTargetPayload | null) => {
    setCastModalState({ isOpen: true, target: target ?? null });
  }, []);

  const closeCastModal = useCallback(() => {
    setCastModalState((prev) => ({ ...prev, isOpen: false }));
  }, []);

  const enterCastReceiver = useCallback((code: string) => {
    const clean = normalizeCastCode(code);
    if (clean.length >= 4) {
      setActiveReceiverCode(clean);
      setCastModalState((prev) => ({ ...prev, isOpen: false }));
    }
  }, []);

  const exitCastReceiver = useCallback(() => {
    setActiveReceiverCode(null);
    setTvDisplayMode(false);
    try {
      const url = new URL(window.location.href);
      let changed = false;
      if (url.searchParams.has('cast')) {
        url.searchParams.delete('cast');
        changed = true;
      }
      if (url.searchParams.has('tv')) {
        url.searchParams.delete('tv');
        changed = true;
      }
      if (changed) {
        window.history.replaceState({}, '', url.toString());
      }
    } catch {
      // Ignore history error
    }
  }, []);

  const enterTvWaitMode = useCallback(() => {
    setTvDisplayMode(true);
    setCastModalState((prev) => ({ ...prev, isOpen: false }));
  }, []);

  const exitTvWaitMode = useCallback(() => {
    exitCastReceiver();
  }, [exitCastReceiver]);

  const customizationUserKey = useMemo(
    () => (user?.email ? user.email.trim().toLowerCase() : 'guest'),
    [user?.email]
  );

  const isSuperAdminAccount = useMemo(
    () => Boolean(user?.email && isSuperAdminEmail(user.email)),
    [user?.email]
  );

  const refreshAdConfig = useCallback(async () => {
    try {
      const res = await fetch('/api/ads/config');
      if (!res.ok) return;
      const data = await res.json();
      if (data?.adConfig) {
        setAdConfig(sanitizeAdNetworkConfig(data.adConfig));
      }
    } catch {
      // Keep cached adConfig
    }
  }, []);

  useEffect(() => {
    void refreshAdConfig();
  }, [refreshAdConfig]);

  // Load user's saved customization from localStorage & sync with server
  useEffect(() => {
    const localStored = loadCustomizationLocal(customizationUserKey);
    setCustomization(localStored);
    let active = true;
    void fetch(`/api/customization?userKey=${encodeURIComponent(customizationUserKey)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!active || !data?.customization) return;
        const remote = sanitizeCustomizationState(data.customization);
        setCustomization((prev) => {
          const mergedUnlocked = Array.from(
            new Set([...(prev.unlockedItems || []), ...(remote.unlockedItems || [])])
          );
          const pick =
            (remote.updatedAtMs || 0) >= (prev.updatedAtMs || 0) ? remote : prev;
          const nextState: UserCustomizationState = {
            ...pick,
            unlockedItems: mergedUnlocked,
            adsWatchedCount: Math.max(prev.adsWatchedCount || 0, remote.adsWatchedCount || 0),
          };
          saveCustomizationLocal(customizationUserKey, nextState);
          return nextState;
        });
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [customizationUserKey]);

  // Reactively apply global CSS variables + surface/ambience attributes across the entire website
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const root = document.documentElement;
    const vars = resolveEffectiveThemeCssVars(customization.siteTheme);
    for (const [prop, val] of Object.entries(vars)) {
      root.style.setProperty(prop, val);
    }
    root.setAttribute('data-soraka-surface', customization.siteTheme.surfaceStyle);
    root.setAttribute('data-soraka-ambience', customization.siteTheme.ambienceEffect);
    root.setAttribute('data-soraka-radius', customization.siteTheme.radiusPreset);
  }, [customization.siteTheme]);

  const persistCustomizationState = useCallback(
    (nextState: UserCustomizationState) => {
      saveCustomizationLocal(customizationUserKey, nextState);
      void fetch('/api/customization', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userKey: customizationUserKey,
          customization: nextState,
        }),
      }).catch(() => {});
    },
    [customizationUserKey]
  );

  const isItemUnlocked = useCallback(
    (itemKey: string) =>
      isCustomizationItemUnlocked(
        customization,
        itemKey,
        isSuperAdminAccount,
        adConfig.vipSkipsAds && serverTier !== 'free'
      ),
    [adConfig.vipSkipsAds, customization, isSuperAdminAccount, serverTier]
  );

  const openCustomizationStudio = useCallback((initialTab: StudioTabId = 'templates') => {
    setStudioModalState({ isOpen: true, initialTab });
  }, []);

  const closeCustomizationStudio = useCallback(() => {
    setStudioModalState((prev) => ({ ...prev, isOpen: false }));
  }, []);

  const requestAdUnlock = useCallback(
    (params: {
      itemKey: string;
      itemLabel: string;
      itemLabelBn?: string;
      onUnlocked?: (nextState: UserCustomizationState) => void;
    }) => {
      pendingAdUnlockCallbackRef.current = params.onUnlocked || null;
      if (!adConfig.enabled || isSuperAdminAccount || (adConfig.vipSkipsAds && serverTier !== 'free')) {
        const nextState = grantAdRewardUnlock(customization, params.itemKey);
        setCustomization(nextState);
        persistCustomizationState(nextState);
        pendingAdUnlockCallbackRef.current?.(nextState);
        pendingAdUnlockCallbackRef.current = null;
        return;
      }
      setRewardedAdState({
        isOpen: true,
        itemKey: params.itemKey,
        itemLabel: params.itemLabel,
        itemLabelBn: params.itemLabelBn,
      });
    },
    [adConfig.enabled, adConfig.vipSkipsAds, customization, isSuperAdminAccount, persistCustomizationState, serverTier]
  );

  const completeRewardedAd = useCallback(async () => {
    const { itemKey } = rewardedAdState;
    let nextState = grantAdRewardUnlock(customization, itemKey);
    try {
      const res = await fetch('/api/ads/track-view', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          event: 'complete',
          userKey: customizationUserKey,
          itemKey,
        }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data?.customization) {
          const serverCust = sanitizeCustomizationState(data.customization);
          nextState = {
            ...nextState,
            unlockedItems: Array.from(
              new Set([...nextState.unlockedItems, ...serverCust.unlockedItems])
            ),
            adsWatchedCount: Math.max(nextState.adsWatchedCount, serverCust.adsWatchedCount),
            adCredits: Math.max(nextState.adCredits, serverCust.adCredits),
            discordProfile: {
              ...nextState.discordProfile,
              badges: Array.from(
                new Set([
                  ...nextState.discordProfile.badges,
                  ...serverCust.discordProfile.badges,
                ])
              ),
            },
          };
        }
      }
    } catch {
      // Keep local granted unlock cleanly
    }

    setCustomization(nextState);
    persistCustomizationState(nextState);
    setRewardedAdState({ isOpen: false, itemKey: '', itemLabel: '' });
    const cb = pendingAdUnlockCallbackRef.current;
    pendingAdUnlockCallbackRef.current = null;
    cb?.(nextState);
  }, [customization, customizationUserKey, persistCustomizationState, rewardedAdState]);

  const cancelRewardedAd = useCallback(() => {
    pendingAdUnlockCallbackRef.current = null;
    setRewardedAdState({ isOpen: false, itemKey: '', itemLabel: '' });
  }, []);

  const applyCustomizationTemplate = useCallback(
    (template: CustomizationTemplate) => {
      setCustomization((prev) => {
        const next = applyTemplateToCustomizationState(prev, template);
        persistCustomizationState(next);
        return next;
      });
    },
    [persistCustomizationState]
  );

  const updateDiyCustomization = useCallback(
    (patch: {
      siteTheme?: Partial<SiteThemeConfig>;
      discordProfile?: Partial<DiscordProfileConfig>;
    }) => {
      setCustomization((prev) => {
        const next: UserCustomizationState = {
          ...prev,
          siteTheme: patch.siteTheme
            ? { ...prev.siteTheme, ...patch.siteTheme, templateId: patch.siteTheme.templateId || 'custom' }
            : prev.siteTheme,
          discordProfile: patch.discordProfile
            ? { ...prev.discordProfile, ...patch.discordProfile }
            : prev.discordProfile,
          updatedAtMs: Date.now(),
        };
        persistCustomizationState(next);
        return next;
      });
    },
    [persistCustomizationState]
  );

  const resetCustomizationToDefault = useCallback(() => {
    setCustomization((prev) => {
      const next: UserCustomizationState = {
        ...DEFAULT_USER_CUSTOMIZATION_STATE,
        unlockedItems: prev.unlockedItems,
        adsWatchedCount: prev.adsWatchedCount,
        adCredits: prev.adCredits,
        updatedAtMs: Date.now(),
      };
      persistCustomizationState(next);
      return next;
    });
  }, [persistCustomizationState]);

  const contextValue = useMemo(
    () => ({
      user,
      authReady,
      authError,
      profile: activeProfile,
      library: activeLibrary,
      progress: activeProgress,
      reviews: combinedReviews,
      extraCatalogItems,
      recommendations,
      collections: localState.collections,
      offlineChapters,
      offlineEpisodes,
      offlineEpisodeProgress,
      readNotificationIds: localState.readNotificationIds,
      registerMediaItems,
      signInWithGoogle,
      signInWithEmail,
      signUpWithEmail,
      clearAuthError,
      signOutUser,
      updateProfilePrefs,
      setWatchlistStatus,
      toggleFavorite,
      toggleLike,
      saveProgressBookmark,
      removeProgressBookmark,
      submitReview,
      createCollection,
      toggleInCollection,
      deleteCollection,
      saveOfflineChapter,
      deleteOfflineChapter,
      saveOfflineEpisode,
      cancelOfflineEpisodeDownload,
      deleteOfflineEpisode,
      clearAllOfflineStorage,
      familyProfiles: familyStore.profiles,
      activeFamilyProfile,
      familyModalOpen,
      openFamilyModal,
      closeFamilyModal,
      switchFamilyProfile,
      createFamilyProfile,
      removeFamilyProfile,
      updateFamilyProfilePin,
      activeWatchPartyCode,
      setActiveWatchPartyCode,
      watchPartyLauncherOpen,
      openWatchPartyLauncher,
      closeWatchPartyLauncher,
      markNotificationRead,
      markAllNotificationsRead,
      subscription:
        user && user.email && isSuperAdminEmail(user.email)
          ? {
              tier: 'ultimate' as SubscriptionTier,
              billingCycle: 'yearly' as const,
              renewsAtMs: Date.now() + 365 * 86400000,
              paymentMethod: 'Card' as const,
              status: 'active' as const,
            }
          : {
              ...(localState.subscription || DEFAULT_SUBSCRIPTION),
              tier: user ? serverTier || 'free' : 'free',
            },
      accountStatus:
        user && user.email && isSuperAdminEmail(user.email)
          ? ('whitelisted' as AccountStatus)
          : accountStatus,
      pendingPayment,
      refreshUserStatus,
      submitPaymentVerification,
      upgradeSubscription,
      cancelSubscription,
      pricingModalState,
      openPricingModal,
      closePricingModal,
      castModalState,
      activeCastCode,
      setActiveCastCode,
      activeReceiverCode,
      tvDisplayMode,
      openCastModal,
      closeCastModal,
      enterCastReceiver,
      exitCastReceiver,
      enterTvWaitMode,
      exitTvWaitMode,
      customization,
      adConfig,
      studioModalState,
      openCustomizationStudio,
      closeCustomizationStudio,
      rewardedAdState,
      requestAdUnlock,
      completeRewardedAd,
      cancelRewardedAd,
      applyCustomizationTemplate,
      updateDiyCustomization,
      resetCustomizationToDefault,
      isItemUnlocked,
      refreshAdConfig,
    }),
    [
      user,
      authReady,
      authError,
      activeProfile,
      activeLibrary,
      activeProgress,
      combinedReviews,
      extraCatalogItems,
      recommendations,
      localState.collections,
      offlineChapters,
      offlineEpisodes,
      offlineEpisodeProgress,
      familyStore.profiles,
      activeFamilyProfile,
      familyModalOpen,
      openFamilyModal,
      closeFamilyModal,
      switchFamilyProfile,
      createFamilyProfile,
      removeFamilyProfile,
      updateFamilyProfilePin,
      activeWatchPartyCode,
      watchPartyLauncherOpen,
      openWatchPartyLauncher,
      closeWatchPartyLauncher,
      localState.readNotificationIds,
      localState.subscription,
      accountStatus,
      serverTier,
      pendingPayment,
      refreshUserStatus,
      submitPaymentVerification,
      registerMediaItems,
      signInWithGoogle,
      signInWithEmail,
      signUpWithEmail,
      clearAuthError,
      signOutUser,
      updateProfilePrefs,
      setWatchlistStatus,
      toggleFavorite,
      toggleLike,
      saveProgressBookmark,
      removeProgressBookmark,
      submitReview,
      createCollection,
      toggleInCollection,
      deleteCollection,
      saveOfflineChapter,
      deleteOfflineChapter,
      saveOfflineEpisode,
      cancelOfflineEpisodeDownload,
      deleteOfflineEpisode,
      clearAllOfflineStorage,
      markNotificationRead,
      markAllNotificationsRead,
      upgradeSubscription,
      cancelSubscription,
      pricingModalState,
      openPricingModal,
      closePricingModal,
      castModalState,
      activeCastCode,
      activeReceiverCode,
      tvDisplayMode,
      openCastModal,
      closeCastModal,
      enterCastReceiver,
      exitCastReceiver,
      enterTvWaitMode,
      exitTvWaitMode,
      customization,
      adConfig,
      studioModalState,
      openCustomizationStudio,
      closeCustomizationStudio,
      rewardedAdState,
      requestAdUnlock,
      completeRewardedAd,
      cancelRewardedAd,
      applyCustomizationTemplate,
      updateDiyCustomization,
      resetCustomizationToDefault,
      isItemUnlocked,
      refreshAdConfig,
    ]
  );

  return (
    <PlatformContext.Provider value={contextValue}>
      {children}
    </PlatformContext.Provider>
  );
}

export function usePlatform() {
  const ctx = useContext(PlatformContext);
  if (!ctx) throw new Error('usePlatform must be used within PlatformProvider');
  return ctx;
}
