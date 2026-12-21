import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  getRedirectResult,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithCredential,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import { auth, googleProvider } from '../lib/firebase';
import firebaseConfig from '../../firebase-applet-config.json';
import {
  clearAutoLoginOptOut,
  clearLocalAuthSession,
  createDeviceGoogleSession,
  createLocalEmailAccount,
  isAutoLoginOptedOut,
  loadLocalAuthSession,
  signInLocalEmailAccount,
  type SorakaAuthUser,
} from '../utils/localAuth';
import {
  createMediaReview,
  deleteProgressBookmark,
  ensureUserDocuments,
  fetchCloudAdConfig,
  fetchCloudCustomization,
  saveCloudCustomization,
  subscribeOwnManagedUser,
  subscribePublicReviews,
  subscribeUserLibrary,
  subscribeUserProgress,
  subscribeUserProfile,
  updateUserPreferences,
  upsertLibraryEntry,
  upsertManagedUserPresence,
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
  UserRole,
  UserSubscription,
  VideoResolution,
  WatchlistStatus,
} from '../types/media';
import { hasConsoleAccess, normalizeUserRole } from '../utils/rbac';
import {
  loadIncognitoMode,
  loadMatureHubHidden,
  saveIncognitoMode,
  saveMatureHubHidden,
  shouldPersistActivity,
  shouldShowMatureNavLink,
} from '../utils/matureHub';
import { computePersonalizedRecommendations } from '../utils/recommendations';
import {
  detectClientPlatform,
  normalizeMediaId,
  type ManagedUserProvider,
} from '../utils/validation';
import { isVerifiedSuperAdmin } from '../data/subscriptions';
import {
  clearAgeVerification18,
  filterHomepageSfwItems,
  isAgeVerified18,
  saveAgeVerification18,
  verifyBirthDate18,
  type AgeValidationResult,
} from '../utils/ageVerification';
import {
  MAX_CUSTOM_AVATAR_URL_CHARS,
  MAX_CUSTOM_BANNER_URL_CHARS,
  STICKY_PROFILE_MEDIA_KEY,
  fitProfileMediaToPayloadBudget,
  sanitizeProfileMediaUrl,
} from '../utils/profileMedia';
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
import {
  normalizeNumericPairingCode,
  type CastAudioTrack,
  type CastSessionPublic,
  type CastSubtitleTrack,
} from '../utils/castProtocol';
import { normalizePartyCode } from '../utils/watchParty';
import {
  DEFAULT_AD_CONFIG,
  DEFAULT_USER_CUSTOMIZATION_STATE,
  type AdNetworkConfig,
  type CustomizationTemplate,
  type DiscordProfileConfig,
  type SavedThemePreset,
  type SiteThemeConfig,
  type UserCustomizationState,
} from '../data/customizationTemplates';
import {
  ACTIVE_DEVICE_CUSTOMIZATION_KEY,
  applyTemplateToCustomizationState,
  grantAdRewardUnlock,
  hasCustomSiteThemePalette,
  isCustomizationItemUnlocked,
  loadGoogleFontFamily,
  mergeCustomizationStates,
  resolveEffectiveThemeCssVars,
  sanitizeAdNetworkConfig,
  sanitizeCustomizationState,
  sanitizeSiteThemeConfig,
} from '../utils/customization';
import {
  isAdFreeTier,
  isMediaContentAdKey,
  type AdGateContentKind,
} from '../utils/adGate';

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
  episodeId?: string;
  episodeNumber?: number;
  episodeTitle?: string;
  totalEpisodes?: number;
  chapterNumber?: number;
  chapterTitle?: string;
  pageNumber?: number;
  pageUrls?: string[];
  streamUrl?: string;
  streamKind?: 'video' | 'hls' | 'dash' | 'iframe' | 'youtube' | 'cinema';
  youtubeVideoId?: string;
  position?: number;
  duration?: number;
  isPlaying?: boolean;
  subtitleLang?: string | null;
  audioTrackId?: string | null;
  availableSubtitles?: CastSubtitleTrack[];
  availableAudioTracks?: CastAudioTrack[];
}

export interface PairedCastConnection {
  sessionId: string;
  senderToken: string;
  session: CastSessionPublic;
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
  const readKey = (key: string): CustomProfileAppearance | null => {
    try {
      const raw = localStorage.getItem(key);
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
    return null;
  };
  const perUser = readKey(`${CUSTOM_PROFILE_PREFIX}${uid}`);
  const sticky = readKey(STICKY_PROFILE_MEDIA_KEY);
  const guest = readKey(`${CUSTOM_PROFILE_PREFIX}guest-viewer`);
  return {
    photoUrl:
      perUser?.photoUrl !== undefined
        ? perUser.photoUrl
        : sticky?.photoUrl !== undefined
          ? sticky.photoUrl
          : guest?.photoUrl,
    bannerUrl:
      perUser?.bannerUrl !== undefined
        ? perUser.bannerUrl
        : sticky?.bannerUrl !== undefined
          ? sticky.bannerUrl
          : guest?.bannerUrl,
  };
}

function saveCustomProfileAppearance(uid: string, patch: CustomProfileAppearance): void {
  try {
    const prev = loadCustomProfileAppearance(uid);
    const next: CustomProfileAppearance = { ...prev, ...patch };
    const serialized = JSON.stringify(next);
    localStorage.setItem(`${CUSTOM_PROFILE_PREFIX}${uid}`, serialized);
    localStorage.setItem(STICKY_PROFILE_MEDIA_KEY, serialized);
    localStorage.setItem(`${CUSTOM_PROFILE_PREFIX}guest-viewer`, serialized);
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

function readCustomizationStorageKey(storageKey: string): UserCustomizationState | null {
  try {
    const raw = localStorage.getItem(storageKey);
    if (raw) {
      return sanitizeCustomizationState(JSON.parse(raw));
    }
  } catch {
    // Ignore storage error
  }
  return null;
}

function loadStickyDeviceCustomization(): UserCustomizationState {
  return (
    readCustomizationStorageKey(ACTIVE_DEVICE_CUSTOMIZATION_KEY) ||
    readCustomizationStorageKey(`${CUSTOMIZATION_STORAGE_PREFIX}guest`) ||
    DEFAULT_USER_CUSTOMIZATION_STATE
  );
}

function loadCustomizationLocal(userKey: string): UserCustomizationState {
  const perUser = readCustomizationStorageKey(`${CUSTOMIZATION_STORAGE_PREFIX}${userKey}`);
  const sticky = loadStickyDeviceCustomization();
  if (perUser && perUser.updatedAtMs > 0) {
    return mergeCustomizationStates(sticky, perUser, { preferRemoteWhenEqual: true });
  }
  if (perUser) {
    return mergeCustomizationStates(sticky, perUser);
  }
  return sticky;
}

function saveCustomizationLocal(userKey: string, state: UserCustomizationState): void {
  try {
    const clean = sanitizeCustomizationState(state);
    const serialized = JSON.stringify(clean);
    localStorage.setItem(`${CUSTOMIZATION_STORAGE_PREFIX}${userKey}`, serialized);
    localStorage.setItem(ACTIVE_DEVICE_CUSTOMIZATION_KEY, serialized);
    localStorage.setItem(`${CUSTOMIZATION_STORAGE_PREFIX}guest`, serialized);
  } catch {
    // Ignore quota errors
  }
}

export type StudioTabId = 'templates' | 'diy' | 'media' | 'discord';

export interface RewardedAdPromptState {
  isOpen: boolean;
  itemKey: string;
  itemLabel: string;
  itemLabelBn?: string;
  kind?: AdGateContentKind;
}

interface PlatformContextValue {
  user: User | SorakaAuthUser | null;
  isSuperAdmin: boolean;
  userRole: UserRole;
  canAccessAdminConsole: boolean;
  getFirebaseIdToken: () => Promise<string | null>;
  ageVerified18: boolean;
  verifyAge18: (birthYear: number, birthMonth?: number, birthDay?: number) => AgeValidationResult;
  revokeAgeVerification18: () => void;
  matureHubHidden: boolean;
  setMatureHubHidden: (hidden: boolean) => void;
  showMatureNavLink: boolean;
  incognitoMode: boolean;
  setIncognitoMode: (enabled: boolean) => void;
  authReady: boolean;
  authError: string | null;
  detectedDeviceGoogleEmail: string | null;
  isAndroidApk: boolean;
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
  signInWithPhoneGoogleAccount: () => Promise<void>;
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
  castModalState: { isOpen: boolean; target?: CastTargetPayload | null; initialPairCode?: string };
  activeCastCode: string | null;
  setActiveCastCode: (code: string | null) => void;
  activePairedCast: PairedCastConnection | null;
  setActivePairedCast: (conn: PairedCastConnection | null) => void;
  activeReceiverCode: string | null;
  tvDisplayMode: boolean;
  openCastModal: (target?: CastTargetPayload | null, initialPairCode?: string) => void;
  closeCastModal: () => void;
  enterCastReceiver: (code: string) => void;
  exitCastReceiver: () => void;
  enterTvWaitMode: () => void;
  exitTvWaitMode: () => void;
  customization: UserCustomizationState;
  effectiveSiteTheme: SiteThemeConfig;
  setPreviewSiteTheme: (theme: SiteThemeConfig | null) => void;
  saveCustomThemePreset: (name: string, theme: SiteThemeConfig) => void;
  deleteCustomThemePreset: (presetId: string) => void;
  adConfig: AdNetworkConfig;
  studioModalState: { isOpen: boolean; initialTab: StudioTabId };
  openCustomizationStudio: (initialTab?: StudioTabId) => void;
  closeCustomizationStudio: () => void;
  rewardedAdState: RewardedAdPromptState;
  isAdFreeUser: boolean;
  isContentAdUnlocked: (contentKey: string) => boolean;
  requestAdUnlock: (params: {
    itemKey: string;
    itemLabel: string;
    itemLabelBn?: string;
    kind?: AdGateContentKind;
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
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [localSessionUser, setLocalSessionUser] = useState<SorakaAuthUser | null>(() =>
    loadLocalAuthSession()
  );
  const [detectedDeviceGoogleEmail, setDetectedDeviceGoogleEmail] = useState<string | null>(() => {
    try {
      const bridge = (window as any)?.SorakaAndroid;
      const raw = typeof bridge?.getDeviceGoogleEmail === 'function' ? String(bridge.getDeviceGoogleEmail() || '').trim() : '';
      return raw || null;
    } catch {
      return null;
    }
  });
  const isAndroidApk = useMemo(() => {
    try {
      return Boolean((window as any)?.SorakaAndroid);
    } catch {
      return false;
    }
  }, []);
  const user: User | SorakaAuthUser | null = firebaseUser || localSessionUser;
  const isSuperAdmin = useMemo(() => isVerifiedSuperAdmin(user), [user]);
  const [ageVerified18, setAgeVerified18] = useState<boolean>(() => isAgeVerified18());
  const [matureHubHidden, setMatureHubHiddenState] = useState<boolean>(() => loadMatureHubHidden());
  const [incognitoMode, setIncognitoModeState] = useState<boolean>(() => loadIncognitoMode());
  const [authReady, setAuthReady] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const getFirebaseIdToken = useCallback(async (): Promise<string | null> => {
    if (!firebaseUser) return null;
    try {
      return await firebaseUser.getIdToken();
    } catch {
      return null;
    }
  }, [firebaseUser]);

  const verifyAge18 = useCallback(
    (birthYear: number, birthMonth = 1, birthDay = 1): AgeValidationResult => {
      const result = verifyBirthDate18(birthYear, birthMonth, birthDay);
      if (result.valid) {
        saveAgeVerification18(birthYear);
        setAgeVerified18(true);
      }
      return result;
    },
    []
  );

  const revokeAgeVerification18 = useCallback(() => {
    clearAgeVerification18();
    setAgeVerified18(false);
  }, []);

  const setMatureHubHidden = useCallback((hidden: boolean) => {
    saveMatureHubHidden(hidden);
    setMatureHubHiddenState(hidden);
  }, []);

  const setIncognitoMode = useCallback((enabled: boolean) => {
    saveIncognitoMode(enabled);
    setIncognitoModeState(enabled);
  }, []);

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
    initialPairCode?: string;
  }>(() => {
    try {
      const pairParam = normalizeNumericPairingCode(
        new URLSearchParams(window.location.search).get('pair')
      );
      if (pairParam.length === 6) {
        return { isOpen: true, target: null, initialPairCode: pairParam };
      }
    } catch {
      // ignore
    }
    return { isOpen: false, target: null };
  });
  const [activeCastCode, setActiveCastCode] = useState<string | null>(null);
  const [activePairedCast, setActivePairedCast] = useState<PairedCastConnection | null>(null);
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
      const path = window.location.pathname.replace(/\/+$/, '');
      return params.get('tv') === '1' || path === '/cast';
    } catch {
      return false;
    }
  });
  const [customAppearanceVersion, setCustomAppearanceVersion] = useState(0);
  const [accountStatus, setAccountStatus] = useState<AccountStatus>('active');
  const [customization, setCustomization] = useState<UserCustomizationState>(() =>
    loadStickyDeviceCustomization()
  );
  const customizationRef = useRef<UserCustomizationState>(customization);
  customizationRef.current = customization;
  const persistCustomizationRef = useRef<((state: UserCustomizationState) => void) | null>(null);
  const [previewSiteTheme, setPreviewSiteTheme] = useState<SiteThemeConfig | null>(null);
  const [adConfig, setAdConfig] = useState<AdNetworkConfig>(DEFAULT_AD_CONFIG);
  const [studioModalState, setStudioModalState] = useState<{
    isOpen: boolean;
    initialTab: StudioTabId;
  }>({ isOpen: false, initialTab: 'templates' });
  const [rewardedAdState, setRewardedAdState] = useState<RewardedAdPromptState>({
    isOpen: false,
    itemKey: '',
    itemLabel: '',
    kind: 'customization',
  });
  const [sessionUnlockedAdKeys, setSessionUnlockedAdKeys] = useState<Set<string>>(() => new Set());
  const pendingAdUnlockCallbackRef = useRef<((nextState: UserCustomizationState) => void) | null>(null);
  const [serverTier, setServerTier] = useState<SubscriptionTier | null>(null);
  const [serverRole, setServerRole] = useState<UserRole>('member');
  const [pendingPayment, setPendingPayment] = useState<PendingPaymentSummary | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(localState));
    } catch {
      // Ignore storage quota errors
    }
  }, [localState]);

  useEffect(() => {
    // Register native Android Google Account picker callback for automatic / 1-tap phone Gmail login
    const w = window as any;
    w.__sorakaOnDeviceGoogleAccount = (email: string, displayName?: string) => {
      try {
        const cleanEmail = String(email || '').trim().toLowerCase();
        if (!cleanEmail) return;
        setDetectedDeviceGoogleEmail(cleanEmail);
        const session = createDeviceGoogleSession(cleanEmail, displayName || cleanEmail.split('@')[0]);
        setLocalSessionUser(session);
        setAuthError(null);
      } catch (err: any) {
        setAuthError(err?.message || 'Could not sign in with your phone Google account.');
      }
    };

    // Auto-login on Android APK if a phone Google account is already detected and user didn't explicitly sign out
    try {
      const bridge = w.SorakaAndroid;
      if (bridge && typeof bridge.getDeviceGoogleEmail === 'function' && !isAutoLoginOptedOut()) {
        const phoneEmail = String(bridge.getDeviceGoogleEmail() || '').trim();
        const phoneName =
          typeof bridge.getDeviceGoogleName === 'function'
            ? String(bridge.getDeviceGoogleName() || '').trim()
            : '';
        if (phoneEmail) {
          setDetectedDeviceGoogleEmail(phoneEmail);
          setLocalSessionUser((prev) => prev || createDeviceGoogleSession(phoneEmail, phoneName));
        }
      }
    } catch {
      // Ignore bridge inspection failure
    }

    void getRedirectResult(auth).catch(() => {
      // Ignore empty redirect state on initial load
    });

    const unsubAuth = onAuthStateChanged(auth, async (fbUser) => {
      setFirebaseUser(fbUser);
      setAuthReady(true);
      if (fbUser) {
        // Never allow a stale local session to coexist with a real Firebase user
        setLocalSessionUser(null);
        clearLocalAuthSession(false);
        clearAutoLoginOptOut();
        const isGoogle = Boolean(
          fbUser.providerData?.some((p) => p?.providerId === 'google.com')
        );
        const provider: ManagedUserProvider = isGoogle ? 'google' : 'email';
        const platform = detectClientPlatform();
        try {
          await ensureUserDocuments(
            fbUser.uid,
            fbUser.displayName || 'Soraka Viewer',
            fbUser.email,
            fbUser.photoURL
          );
        } catch (err) {
          console.error(err);
        }
        if (fbUser.email) {
          try {
            await upsertManagedUserPresence({
              uid: fbUser.uid,
              email: fbUser.email,
              displayName: fbUser.displayName || fbUser.email.split('@')[0],
              photoUrl: fbUser.photoURL || '',
              provider,
              platform,
              isVerifiedSuperAdmin: Boolean(fbUser.emailVerified && isVerifiedSuperAdmin(fbUser)),
            });
          } catch (err) {
            console.warn('Managed user presence sync skipped:', err);
          }
        }
      }
    });

    const unsubReviews = subscribePublicReviews((list) => {
      setCloudReviews(list);
    });

    return () => {
      delete w.__sorakaOnDeviceGoogleAccount;
      unsubAuth();
      unsubReviews();
    };
  }, []);

  // Prepare Google Identity Services (GIS) silently on top-level windows without triggering unsolicited FedCM prompts on cold boot.
  useEffect(() => {
    if (!authReady || firebaseUser || localSessionUser || isAutoLoginOptedOut()) return;
    if (typeof window === 'undefined') return;
    try {
      if (window.self !== window.top) return;
    } catch {
      return;
    }
    const clientId = String((firebaseConfig as any)?.oAuthClientId || '').trim();
    if (!clientId) return;

    let cancelled = false;
    let attempts = 0;

    const initOneTap = () => {
      if (cancelled) return;
      const gis = (window as any)?.google?.accounts?.id;
      if (!gis) {
        attempts += 1;
        if (attempts < 12) {
          window.setTimeout(initOneTap, 500);
        }
        return;
      }
      try {
        gis.initialize({
          client_id: clientId,
          auto_select: false,
          cancel_on_tap_outside: true,
          itp_support: true,
          use_fedcm_for_prompt: false,
          callback: async (response: { credential?: string }) => {
            if (!response?.credential || cancelled) return;
            try {
              const credential = GoogleAuthProvider.credential(response.credential);
              await signInWithCredential(auth, credential);
              setAuthError(null);
            } catch (err) {
              console.warn('Google One-Tap credential sign-in skipped:', err);
            }
          },
        });
      } catch {
        // Non-fatal if GIS is blocked by browser privacy extensions or offline mode
      }
    };

    initOneTap();
    return () => {
      cancelled = true;
    };
  }, [authReady, firebaseUser, localSessionUser]);

  const resolveActiveAuthProvider = useCallback((): ManagedUserProvider => {
    if (firebaseUser) {
      const isGoogle = Boolean(
        firebaseUser.providerData?.some((p) => p?.providerId === 'google.com')
      );
      return isGoogle ? 'google' : 'email';
    }
    if (localSessionUser) {
      return localSessionUser.providerId === 'google.com' ? 'android_google' : 'local_email';
    }
    return 'email';
  }, [firebaseUser, localSessionUser]);

  const refreshUserStatus = useCallback(async () => {
    const email = user?.email?.trim().toLowerCase();
    if (!email) {
      setAccountStatus('active');
      setServerTier(null);
      setServerRole('member');
      setPendingPayment(null);
      return;
    }
    try {
      const params = new URLSearchParams({
        email,
        displayName: user?.displayName || localState.profile.displayName || '',
        uid: user?.uid || '',
        provider: resolveActiveAuthProvider(),
        platform: detectClientPlatform(),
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
      if (data?.role) {
        setServerRole(normalizeUserRole(data.role));
      }
      setPendingPayment(data?.pendingPayment || null);
    } catch {
      // keep existing status on transient network error
    }
  }, [user?.email, user?.displayName, user?.uid, localState.profile.displayName, resolveActiveAuthProvider]);

  useEffect(() => {
    if (!authReady || !user) {
      setCloudProfile(null);
      setCloudLibrary({});
      setCloudProgress({});
      setAccountStatus('active');
      setServerTier(null);
      setServerRole('member');
      setPendingPayment(null);
      return;
    }

    let unsubProf: (() => void) | null = null;
    let unsubLib: (() => void) | null = null;
    let unsubProg: (() => void) | null = null;
    let unsubManaged: (() => void) | null = null;
    if (firebaseUser) {
      unsubProf = subscribeUserProfile(firebaseUser.uid, (p) => setCloudProfile(p));
      unsubLib = subscribeUserLibrary(firebaseUser.uid, (l) => setCloudLibrary(l));
      unsubProg = subscribeUserProgress(firebaseUser.uid, (pr) => setCloudProgress(pr));
      unsubManaged = subscribeOwnManagedUser(firebaseUser.uid, (record) => {
        if (!record) return;
        setAccountStatus(record.status);
        setServerTier(record.tier);
        setServerRole(normalizeUserRole(record.role));
      });
    } else {
      setCloudProfile(null);
      setCloudLibrary({});
      setCloudProgress({});
    }

    if (user.email) {
      const provider = resolveActiveAuthProvider();
      const platform = detectClientPlatform();
      fetch('/api/users/heartbeat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          uid: user.uid,
          email: user.email,
          displayName: user.displayName || localState.profile.displayName || 'Soraka Viewer',
          photoUrl: user.photoURL || '',
          provider,
          platform,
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
            if (data.user.role) {
              setServerRole(normalizeUserRole(data.user.role));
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
    }, 10000);

    return () => {
      unsubProf?.();
      unsubLib?.();
      unsubProg?.();
      unsubManaged?.();
      window.clearInterval(statusPoll);
    };
  }, [authReady, user, firebaseUser, localState.profile.displayName, refreshUserStatus, resolveActiveAuthProvider]);

  const activeProfile = useMemo(() => {
    void customAppearanceVersion;
    const base =
      firebaseUser && cloudProfile
        ? cloudProfile
        : localSessionUser
          ? {
              ...localState.profile,
              uid: localSessionUser.uid,
              displayName: localSessionUser.displayName || localState.profile.displayName,
              photoUrl: localSessionUser.photoURL || localState.profile.photoUrl,
            }
          : localState.profile;
    const uidKey = user ? user.uid : 'guest-viewer';
    const custom = loadCustomProfileAppearance(uidKey);
    const cloudPhoto = customization.discordProfile?.customPhotoUrl;
    const cloudBanner = customization.discordProfile?.customBannerUrl;
    return {
      ...base,
      photoUrl:
        cloudPhoto !== undefined && cloudPhoto !== ''
          ? cloudPhoto
          : custom.photoUrl !== undefined && custom.photoUrl !== ''
            ? custom.photoUrl
            : base.photoUrl,
      bannerUrl:
        cloudBanner !== undefined && cloudBanner !== ''
          ? cloudBanner
          : custom.bannerUrl !== undefined && custom.bannerUrl !== ''
            ? custom.bannerUrl
            : base.bannerUrl,
    };
  }, [
    user,
    firebaseUser,
    localSessionUser,
    cloudProfile,
    localState.profile,
    customAppearanceVersion,
    customization.discordProfile?.customPhotoUrl,
    customization.discordProfile?.customBannerUrl,
  ]);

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
  const activeLibrary = firebaseUser ? cloudLibrary : localState.library;
  const activeProgress = firebaseUser ? cloudProgress : localState.progress;

  const showMatureNavLink = useMemo(
    () =>
      shouldShowMatureNavLink({
        isKidsMode: Boolean(activeFamilyProfile?.kidsSafe),
        ageVerified18,
        matureHubHidden,
      }),
    [activeFamilyProfile?.kidsSafe, ageVerified18, matureHubHidden]
  );

  const stateRef = useRef({
    user,
    firebaseUser,
    activeProfile,
    activeLibrary,
    activeProgress,
    cloudLibrary,
    cloudProgress,
    incognitoMode,
  });
  stateRef.current = {
    user,
    firebaseUser,
    activeProfile,
    activeLibrary,
    activeProgress,
    cloudLibrary,
    cloudProgress,
    incognitoMode,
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
      filterHomepageSfwItems(fullCatalog),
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

  const signInWithPhoneGoogleAccount = useCallback(async () => {
    setAuthError(null);
    clearAutoLoginOptOut();
    const bridge = (window as any)?.SorakaAndroid;

    // 1. Inside Android APK: use the phone's already-signed-in Google email directly or launch native Android Account Picker
    if (bridge) {
      try {
        const savedEmail =
          typeof bridge.getDeviceGoogleEmail === 'function'
            ? String(bridge.getDeviceGoogleEmail() || '').trim()
            : '';
        const savedName =
          typeof bridge.getDeviceGoogleName === 'function'
            ? String(bridge.getDeviceGoogleName() || '').trim()
            : '';
        if (savedEmail) {
          if (auth.currentUser) {
            await signOut(auth).catch(() => {});
            setFirebaseUser(null);
          }
          const session = createDeviceGoogleSession(savedEmail, savedName);
          setDetectedDeviceGoogleEmail(savedEmail);
          setLocalSessionUser(session);
          return;
        }
        if (typeof bridge.pickPhoneGoogleAccount === 'function') {
          bridge.pickPhoneGoogleAccount();
          return;
        }
      } catch (err: any) {
        setAuthError(err?.message || 'Unable to access your phone Google account.');
        throw err;
      }
    }

    // 2. On Web / Chrome / Mobile browser: prompt Google One Tap (auto-detects phone/browser Google account)
    const gis = (window as any)?.google?.accounts?.id;
    if (gis && typeof gis.prompt === 'function') {
      try {
        gis.prompt();
        return;
      } catch {
        // Fall through to standard popup
      }
    }

    await signInWithPopup(auth, googleProvider);
  }, []);

  const signInWithGoogle = useCallback(async () => {
    setAuthError(null);
    clearAutoLoginOptOut();
    const bridge = (window as any)?.SorakaAndroid;

    // Pass phone Google email as login_hint if available so Google skips email entry
    if (detectedDeviceGoogleEmail) {
      googleProvider.setCustomParameters({ login_hint: detectedDeviceGoogleEmail });
    }

    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err: any) {
      const code = String(err?.code || '');

      // On Android APK, if WebView popup fails or is blocked, fall back to native Phone Google Account Picker immediately!
      if (bridge && typeof bridge.pickPhoneGoogleAccount === 'function') {
        if (
          code === 'auth/popup-blocked' ||
          code === 'auth/operation-not-supported-in-this-environment' ||
          code === 'auth/unauthorized-domain' ||
          code === 'auth/network-request-failed' ||
          code === 'auth/internal-error'
        ) {
          bridge.pickPhoneGoogleAccount();
          return;
        }
      }

      if (
        code === 'auth/popup-blocked' ||
        code === 'auth/operation-not-supported-in-this-environment'
      ) {
        try {
          await signInWithRedirect(auth, googleProvider);
          return;
        } catch (redirectErr: any) {
          const rMsg = redirectErr?.message || 'Google sign-in redirect failed.';
          setAuthError(rMsg);
          throw redirectErr;
        }
      }
      if (code === 'auth/unauthorized-domain') {
        const host = window.location.hostname || 'this domain';
        const msg = `Google Sign-In is not authorized for "${host}". Use Email Sign-In / Create Account below, or install soraka.tv APK v1.4.0.`;
        setAuthError(msg);
        throw new Error(msg);
      }
      if (code === 'auth/popup-closed-by-user') {
        const msg = 'Google sign-in window was closed before finishing. Tap "Continue with Google" to try again.';
        setAuthError(msg);
        throw new Error(msg);
      }
      const msg = err?.message || 'Google sign-in was cancelled or blocked by the browser.';
      setAuthError(msg);
      throw err;
    }
  }, [detectedDeviceGoogleEmail]);

  const signInWithEmail = useCallback(async (email: string, pass: string) => {
    setAuthError(null);
    clearAutoLoginOptOut();
    try {
      await signInWithEmailAndPassword(auth, email.trim(), pass);
    } catch (err: any) {
      const code = String(err?.code || '');
      // If Email/Password isn't yet toggled on in Firebase Console (or offline/unauthorized domain),
      // use the secure salted SHA-256 local account store so Sign In always works immediately.
      if (
        code === 'auth/operation-not-allowed' ||
        code === 'auth/unauthorized-domain' ||
        code === 'auth/network-request-failed'
      ) {
        try {
          const session = await signInLocalEmailAccount(email, pass);
          if (auth.currentUser) {
            await signOut(auth).catch(() => {});
            setFirebaseUser(null);
          }
          setLocalSessionUser(session);
          return;
        } catch (localErr: any) {
          const lMsg = localErr?.message || 'Invalid email or password.';
          setAuthError(lMsg);
          throw new Error(lMsg);
        }
      }
      const msg =
        code === 'auth/invalid-credential' ||
        code === 'auth/user-not-found' ||
        code === 'auth/wrong-password'
          ? 'Invalid email or password. Please verify your credentials.'
          : err?.message || 'Failed to sign in with email.';
      setAuthError(msg);
      throw new Error(msg);
    }
  }, []);

  const signUpWithEmail = useCallback(
    async (email: string, pass: string, displayName: string) => {
      setAuthError(null);
      clearAutoLoginOptOut();
      const trimmedEmail = email.trim();
      const trimmedName = displayName.trim();
      try {
        const cred = await createUserWithEmailAndPassword(auth, trimmedEmail, pass);
        if (cred.user && trimmedName) {
          try {
            await updateProfile(cred.user, { displayName: trimmedName });
          } catch {
            // Profile update non-fatal
          }
        }
        if (cred.user && cred.user.email) {
          void upsertManagedUserPresence({
            uid: cred.user.uid,
            email: cred.user.email,
            displayName: trimmedName || cred.user.displayName || cred.user.email.split('@')[0],
            photoUrl: cred.user.photoURL || '',
            provider: 'email',
            platform: detectClientPlatform(),
            isVerifiedSuperAdmin: Boolean(cred.user.emailVerified && isVerifiedSuperAdmin(cred.user)),
          }).catch(() => {});
        }
      } catch (err: any) {
        const code = String(err?.code || '');
        if (
          code === 'auth/operation-not-allowed' ||
          code === 'auth/unauthorized-domain' ||
          code === 'auth/network-request-failed'
        ) {
          try {
            const session = await createLocalEmailAccount(email, pass, displayName);
            if (auth.currentUser) {
              await signOut(auth).catch(() => {});
              setFirebaseUser(null);
            }
            setLocalSessionUser(session);
            return;
          } catch (localErr: any) {
            const lMsg = localErr?.message || 'Failed to create account.';
            setAuthError(lMsg);
            throw new Error(lMsg);
          }
        }
        const msg =
          code === 'auth/email-already-in-use'
            ? 'An account with this email already exists. Please sign in instead.'
            : code === 'auth/weak-password'
            ? 'Password must be at least 6 characters.'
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
    // Preserve active custom theme, presets, and studio tweaks on this device across logout
    try {
      const currentTheme = customizationRef.current;
      if (currentTheme && (currentTheme.updatedAtMs > 0 || (currentTheme.savedPresets?.length || 0) > 0)) {
        saveCustomizationLocal('guest', {
          ...currentTheme,
          updatedAtMs: currentTheme.updatedAtMs || Date.now(),
        });
      }
      const curUid = stateRef.current.user?.uid || 'guest-viewer';
      const curMedia = loadCustomProfileAppearance(curUid);
      if (curMedia.photoUrl || curMedia.bannerUrl) {
        saveCustomProfileAppearance('guest-viewer', curMedia);
      }
    } catch {
      // Ignore storage snapshot error
    }
    clearLocalAuthSession(true);
    setLocalSessionUser(null);
    try {
      (window as any)?.google?.accounts?.id?.disableAutoSelect?.();
    } catch {
      // ignore GIS error
    }
    try {
      (window as any)?.SorakaAndroid?.clearDeviceGoogleAutoLogin?.();
    } catch {
      // ignore bridge error
    }
    try {
      await signOut(auth);
    } catch {
      // ignore Firebase signOut error if not signed into Firebase
    }
  }, []);

  const updateProfilePrefs = useCallback(async (prefs: Partial<UserProfile>) => {
    const { user: curUser, firebaseUser: curFirebaseUser, activeProfile: curProfile } = stateRef.current;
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

      const safeCloudAvatar =
        prefs.photoUrl !== undefined
          ? sanitizeProfileMediaUrl(prefs.photoUrl, MAX_CUSTOM_AVATAR_URL_CHARS)
          : undefined;
      const safeCloudBanner =
        prefs.bannerUrl !== undefined
          ? sanitizeProfileMediaUrl(prefs.bannerUrl, MAX_CUSTOM_BANNER_URL_CHARS)
          : undefined;

      if (safeCloudAvatar !== undefined || safeCloudBanner !== undefined) {
        const prevCustom = customizationRef.current;
        const nextCustom = fitProfileMediaToPayloadBudget({
          ...prevCustom,
          discordProfile: {
            ...prevCustom.discordProfile,
            ...(safeCloudAvatar !== undefined ? { customPhotoUrl: safeCloudAvatar } : {}),
            ...(safeCloudBanner !== undefined ? { customBannerUrl: safeCloudBanner } : {}),
          },
          updatedAtMs: Date.now(),
        });
        setCustomization(nextCustom);
        persistCustomizationRef.current?.(nextCustom);
      }
    }

    if (curFirebaseUser) {
      // Firestore users/{uid} enforces strict schema (no bannerUrl, photoUrl <= 500 chars)
      const safeCloudPhotoUrl =
        nextProfile.photoUrl && nextProfile.photoUrl.length <= 450 ? nextProfile.photoUrl : '';
      const { bannerUrl: _omitBanner, ...firestoreSafeBase } = nextProfile;
      await updateUserPreferences(curFirebaseUser.uid, {
        ...firestoreSafeBase,
        photoUrl: safeCloudPhotoUrl,
      });
    } else {
      setLocalState((prev) => ({ ...prev, profile: nextProfile }));
    }
  }, []);

  const upsertLibraryLocalOrCloud = useCallback(
    async (item: MediaItem, updater: (existing: LibraryEntry) => LibraryEntry) => {
      const {
        user: curUser,
        firebaseUser: curFirebaseUser,
        activeLibrary: curLib,
        cloudLibrary: curCloudLib,
        incognitoMode: curIncognito,
      } = stateRef.current;
      if (!shouldPersistActivity({ incognitoMode: curIncognito })) return;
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
      if (curFirebaseUser) {
        await upsertLibraryEntry(curFirebaseUser.uid, next, Boolean(curCloudLib[safeId]));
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
      const {
        user: curUser,
        firebaseUser: curFirebaseUser,
        activeProgress: curProg,
        cloudProgress: curCloudProg,
        incognitoMode: curIncognito,
      } = stateRef.current;
      if (!shouldPersistActivity({ incognitoMode: curIncognito })) return;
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
      if (curFirebaseUser) {
        await upsertProgressBookmark(curFirebaseUser.uid, next, Boolean(curCloudProg[safeId]));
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
    const { firebaseUser: curFirebaseUser } = stateRef.current;
    const safeId = normalizeMediaId(mediaId);
    if (curFirebaseUser) {
      await deleteProgressBookmark(curFirebaseUser.uid, safeId);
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
      const { user: curUser, firebaseUser: curFirebaseUser, activeProfile: curProfile } = stateRef.current;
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

      if (curFirebaseUser) {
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

  const openCastModal = useCallback((target?: CastTargetPayload | null, initialPairCode?: string) => {
    setCastModalState({ isOpen: true, target: target ?? null, initialPairCode });
  }, []);

  const closeCastModal = useCallback(() => {
    setCastModalState((prev) => ({ ...prev, isOpen: false, initialPairCode: undefined }));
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
      if (url.pathname.replace(/\/+$/, '') === '/cast') {
        url.pathname = '/';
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
    try {
      const url = new URL(window.location.href);
      if (url.pathname.replace(/\/+$/, '') !== '/cast') {
        url.pathname = '/cast';
        url.searchParams.delete('tv');
        url.searchParams.delete('cast');
        window.history.replaceState({}, '', url.toString());
      }
    } catch {
      // Ignore history error
    }
  }, []);

  const exitTvWaitMode = useCallback(() => {
    exitCastReceiver();
  }, [exitCastReceiver]);

  const customizationUserKey = useMemo(
    () => (user?.email ? user.email.trim().toLowerCase() : 'guest'),
    [user?.email]
  );

  const isSuperAdminAccount = isSuperAdmin;

  const refreshAdConfig = useCallback(async () => {
    try {
      const [cloudCfg, serverCfg] = await Promise.all([
        fetchCloudAdConfig(),
        fetch('/api/ads/config')
          .then((r) => (r.ok ? r.json() : null))
          .then((d) => (d?.adConfig ? sanitizeAdNetworkConfig(d.adConfig) : null))
          .catch(() => null),
      ]);
      if (cloudCfg) {
        setAdConfig(cloudCfg);
      } else if (serverCfg) {
        setAdConfig(serverCfg);
      }
    } catch {
      // Keep cached adConfig
    }
  }, []);

  useEffect(() => {
    void refreshAdConfig();
  }, [refreshAdConfig]);

  // Load user's saved customization from device + server + Firestore without wiping on logout or errors
  useEffect(() => {
    const localStored = loadCustomizationLocal(customizationUserKey);
    setCustomization((prev) => mergeCustomizationStates(prev, localStored));

    let active = true;
    const serverPromise = fetch(`/api/customization?userKey=${encodeURIComponent(customizationUserKey)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!data?.customization) return null;
        if (data.hasStoredCustomization === false && !(Number(data.customization?.updatedAtMs) > 0)) {
          return null;
        }
        const sanitized = sanitizeCustomizationState(data.customization);
        return sanitized.updatedAtMs > 0 || (sanitized.savedPresets?.length || 0) > 0
          ? sanitized
          : null;
      })
      .catch(() => null);

    const cloudPromise = firebaseUser?.uid
      ? fetchCloudCustomization(firebaseUser.uid).catch(() => null)
      : Promise.resolve(null);

    void Promise.all([serverPromise, cloudPromise]).then(([serverRemote, cloudRemote]) => {
      if (!active) return;
      const mergedRemote = cloudRemote
        ? mergeCustomizationStates(serverRemote || DEFAULT_USER_CUSTOMIZATION_STATE, cloudRemote, {
            preferRemoteWhenEqual: true,
          })
        : serverRemote;
      if (!mergedRemote) return;

      setCustomization((prev) => {
        const nextState = mergeCustomizationStates(prev, mergedRemote, {
          preferRemoteWhenEqual: true,
        });
        saveCustomizationLocal(customizationUserKey, nextState);
        const cloudPhoto = nextState.discordProfile?.customPhotoUrl;
        const cloudBanner = nextState.discordProfile?.customBannerUrl;
        if (cloudPhoto || cloudBanner) {
          saveCustomProfileAppearance(customizationUserKey, {
            ...(cloudPhoto ? { photoUrl: cloudPhoto } : {}),
            ...(cloudBanner ? { bannerUrl: cloudBanner } : {}),
          });
          setCustomAppearanceVersion((v) => v + 1);
        }
        // Backfill Firestore cloud doc if signed in and local state was newer than cloud
        if (
          firebaseUser?.uid &&
          nextState.updatedAtMs > (cloudRemote?.updatedAtMs || 0) &&
          nextState.updatedAtMs > 0
        ) {
          void saveCloudCustomization(firebaseUser.uid, nextState);
        }
        return nextState;
      });
    });

    return () => {
      active = false;
    };
  }, [customizationUserKey, firebaseUser?.uid]);

  const effectiveSiteTheme = previewSiteTheme || customization.siteTheme;

  // Reactively apply global CSS variables + whole-app theme engine attributes + dynamic Google Fonts
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const root = document.documentElement;
    loadGoogleFontFamily(effectiveSiteTheme.fontDisplay);
    loadGoogleFontFamily(effectiveSiteTheme.fontBody);
    const vars = resolveEffectiveThemeCssVars(effectiveSiteTheme);
    for (const [prop, val] of Object.entries(vars)) {
      root.style.setProperty(prop, val);
    }
    const customActive =
      effectiveSiteTheme.templateId !== 'soraka-obsidian' ||
      hasCustomSiteThemePalette(effectiveSiteTheme);
    root.setAttribute('data-soraka-custom-theme', customActive ? 'true' : 'false');
    root.setAttribute('data-soraka-surface', effectiveSiteTheme.surfaceStyle);
    root.setAttribute('data-soraka-ambience', effectiveSiteTheme.ambienceEffect);
    root.setAttribute('data-soraka-radius', effectiveSiteTheme.radiusPreset);
    root.setAttribute('data-soraka-font-scale', effectiveSiteTheme.fontScale || 'normal');
    root.setAttribute('data-soraka-density', effectiveSiteTheme.cardDensity || 'cozy');
    root.setAttribute('data-soraka-navbar', effectiveSiteTheme.navbarStyle || 'classic');
    root.setAttribute('data-soraka-reduced-motion', effectiveSiteTheme.reduceMotion ? 'true' : 'false');
  }, [effectiveSiteTheme]);

  const persistCustomizationState = useCallback(
    (nextState: UserCustomizationState) => {
      const stampedState: UserCustomizationState = {
        ...sanitizeCustomizationState(nextState),
        updatedAtMs: Math.max(Date.now(), Number(nextState.updatedAtMs) || 0),
      };
      saveCustomizationLocal(customizationUserKey, stampedState);
      if (firebaseUser?.uid) {
        void saveCloudCustomization(firebaseUser.uid, stampedState);
      }
      void (async () => {
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        const token = await getFirebaseIdToken();
        if (token) {
          headers.Authorization = `Bearer ${token}`;
        }
        await fetch('/api/customization', {
          method: 'PUT',
          headers,
          body: JSON.stringify({
            userKey: customizationUserKey,
            customization: stampedState,
          }),
        });
      })().catch(() => {});
    },
    [customizationUserKey, firebaseUser?.uid, getFirebaseIdToken]
  );
  persistCustomizationRef.current = persistCustomizationState;

  const effectiveTierForAds: SubscriptionTier = isSuperAdminAccount
    ? 'ultimate'
    : user
      ? serverTier || 'free'
      : 'free';

  // VIP, Otaku Legend, and verified Super Admin are ALWAYS 100% ad-free everywhere
  const isAdFreeUser = useMemo(
    () => isAdFreeTier(effectiveTierForAds, isSuperAdminAccount ? user?.email : null),
    [effectiveTierForAds, isSuperAdminAccount, user?.email]
  );

  // Clear per-session episode/chapter ad unlocks when switching accounts
  useEffect(() => {
    setSessionUnlockedAdKeys(new Set());
  }, [customizationUserKey]);

  const isContentAdUnlocked = useCallback(
    (contentKey: string) => {
      if (isAdFreeUser || !adConfig.enabled) return true;
      return sessionUnlockedAdKeys.has(contentKey);
    },
    [adConfig.enabled, isAdFreeUser, sessionUnlockedAdKeys]
  );

  const isItemUnlocked = useCallback(
    (itemKey: string) =>
      isCustomizationItemUnlocked(
        customization,
        itemKey,
        isSuperAdminAccount,
        isAdFreeUser
      ),
    [customization, isAdFreeUser, isSuperAdminAccount]
  );

  const openCustomizationStudio = useCallback((initialTab: StudioTabId = 'templates') => {
    setStudioModalState({ isOpen: true, initialTab });
  }, []);

  const closeCustomizationStudio = useCallback(() => {
    setPreviewSiteTheme(null);
    setStudioModalState((prev) => ({ ...prev, isOpen: false }));
  }, []);

  const requestAdUnlock = useCallback(
    (params: {
      itemKey: string;
      itemLabel: string;
      itemLabelBn?: string;
      kind?: AdGateContentKind;
      onUnlocked?: (nextState: UserCustomizationState) => void;
    }) => {
      pendingAdUnlockCallbackRef.current = params.onUnlocked || null;
      const isMediaItem = isMediaContentAdKey(params.itemKey);

      if (
        !adConfig.enabled ||
        isAdFreeUser ||
        (isMediaItem && sessionUnlockedAdKeys.has(params.itemKey))
      ) {
        if (isMediaItem) {
          setSessionUnlockedAdKeys((prev) => {
            const next = new Set(prev);
            next.add(params.itemKey);
            return next;
          });
          pendingAdUnlockCallbackRef.current?.(customization);
          pendingAdUnlockCallbackRef.current = null;
          return;
        }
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
        kind: params.kind || (params.itemKey.startsWith('ep:') ? 'episode' : params.itemKey.startsWith('ch:') ? 'chapter' : 'customization'),
      });
    },
    [
      adConfig.enabled,
      customization,
      isAdFreeUser,
      persistCustomizationState,
      sessionUnlockedAdKeys,
    ]
  );

  const completeRewardedAd = useCallback(async () => {
    const { itemKey } = rewardedAdState;
    const isMediaItem = isMediaContentAdKey(itemKey);

    if (isMediaItem && itemKey) {
      setSessionUnlockedAdKeys((prev) => {
        const next = new Set(prev);
        next.add(itemKey);
        return next;
      });
    }

    let nextState = isMediaItem
      ? customization
      : grantAdRewardUnlock(customization, itemKey);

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
      if (res.ok && !isMediaItem) {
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

    if (!isMediaItem) {
      setCustomization(nextState);
      persistCustomizationState(nextState);
    }
    setRewardedAdState({ isOpen: false, itemKey: '', itemLabel: '', kind: 'customization' });
    const cb = pendingAdUnlockCallbackRef.current;
    pendingAdUnlockCallbackRef.current = null;
    cb?.(nextState);
  }, [customization, customizationUserKey, persistCustomizationState, rewardedAdState]);

  const cancelRewardedAd = useCallback(() => {
    pendingAdUnlockCallbackRef.current = null;
    setRewardedAdState({ isOpen: false, itemKey: '', itemLabel: '', kind: 'customization' });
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
    setPreviewSiteTheme(null);
    setCustomization((prev) => {
      const next: UserCustomizationState = {
        ...DEFAULT_USER_CUSTOMIZATION_STATE,
        unlockedItems: prev.unlockedItems,
        savedPresets: prev.savedPresets || [],
        adsWatchedCount: prev.adsWatchedCount,
        adCredits: prev.adCredits,
        updatedAtMs: Date.now(),
      };
      persistCustomizationState(next);
      return next;
    });
  }, [persistCustomizationState]);

  const saveCustomThemePreset = useCallback(
    (name: string, theme: SiteThemeConfig) => {
      const cleanName = name.trim().slice(0, 48);
      if (!cleanName) return;
      const safeTheme = sanitizeSiteThemeConfig(theme);
      setCustomization((prev) => {
        const existing = prev.savedPresets || [];
        const newPreset: SavedThemePreset = {
          id: `preset_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
          name: cleanName,
          createdAtMs: Date.now(),
          siteTheme: { ...safeTheme, templateId: 'custom' },
        };
        const next: UserCustomizationState = {
          ...prev,
          savedPresets: [newPreset, ...existing].slice(0, 16),
          updatedAtMs: Date.now(),
        };
        persistCustomizationState(next);
        return next;
      });
    },
    [persistCustomizationState]
  );

  const deleteCustomThemePreset = useCallback(
    (presetId: string) => {
      setCustomization((prev) => {
        const next: UserCustomizationState = {
          ...prev,
          savedPresets: (prev.savedPresets || []).filter((p) => p.id !== presetId),
          updatedAtMs: Date.now(),
        };
        persistCustomizationState(next);
        return next;
      });
    },
    [persistCustomizationState]
  );

  const contextValue = useMemo(
    () => ({
      user,
      authReady,
      authError,
      detectedDeviceGoogleEmail,
      isAndroidApk,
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
      signInWithPhoneGoogleAccount,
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
      subscription: isSuperAdmin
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
      accountStatus: isSuperAdmin ? ('whitelisted' as AccountStatus) : accountStatus,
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
      activePairedCast,
      setActivePairedCast,
      activeReceiverCode,
      tvDisplayMode,
      openCastModal,
      closeCastModal,
      enterCastReceiver,
      exitCastReceiver,
      enterTvWaitMode,
      exitTvWaitMode,
      customization,
      effectiveSiteTheme,
      setPreviewSiteTheme,
      saveCustomThemePreset,
      deleteCustomThemePreset,
      adConfig,
      studioModalState,
      openCustomizationStudio,
      closeCustomizationStudio,
      rewardedAdState,
      isAdFreeUser,
      isContentAdUnlocked,
      requestAdUnlock,
      completeRewardedAd,
      cancelRewardedAd,
      applyCustomizationTemplate,
      updateDiyCustomization,
      resetCustomizationToDefault,
      isItemUnlocked,
      refreshAdConfig,
      isSuperAdmin,
      userRole: isSuperAdmin ? ('super_admin' as UserRole) : serverRole,
      canAccessAdminConsole:
        isSuperAdmin ||
        (Boolean(firebaseUser) &&
          accountStatus !== 'banned' &&
          accountStatus !== 'blocked' &&
          hasConsoleAccess(serverRole)),
      getFirebaseIdToken,
      ageVerified18,
      verifyAge18,
      revokeAgeVerification18,
      matureHubHidden,
      setMatureHubHidden,
      showMatureNavLink,
      incognitoMode,
      setIncognitoMode,
    }),
    [
      user,
      firebaseUser,
      isSuperAdmin,
      serverRole,
      getFirebaseIdToken,
      ageVerified18,
      verifyAge18,
      revokeAgeVerification18,
      matureHubHidden,
      setMatureHubHidden,
      showMatureNavLink,
      incognitoMode,
      setIncognitoMode,
      authReady,
      authError,
      detectedDeviceGoogleEmail,
      isAndroidApk,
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
      signInWithPhoneGoogleAccount,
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
      activePairedCast,
      activeReceiverCode,
      tvDisplayMode,
      openCastModal,
      closeCastModal,
      enterCastReceiver,
      exitCastReceiver,
      enterTvWaitMode,
      exitTvWaitMode,
      customization,
      effectiveSiteTheme,
      saveCustomThemePreset,
      deleteCustomThemePreset,
      adConfig,
      studioModalState,
      openCustomizationStudio,
      closeCustomizationStudio,
      rewardedAdState,
      isAdFreeUser,
      isContentAdUnlocked,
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
