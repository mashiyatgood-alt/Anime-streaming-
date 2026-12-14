export type MediaType = 'Anime' | 'Manga' | 'Manhwa' | 'Manhua' | 'Comic' | 'Donghua' | 'Movie';

export type MediaOrigin = 'Japanese' | 'Chinese' | 'Korean' | 'English' | 'Global';

export type AudioLanguage =
  | 'Japanese'
  | 'English'
  | 'Bangla'
  | 'Hindi'
  | 'Mandarin'
  | 'Korean'
  | 'Spanish';

export type SubtitleLanguage =
  | 'English'
  | 'Bangla'
  | 'Off';

export type VideoResolution = 'Auto' | '2160p' | '1080p' | '720p' | '480p' | '360p';

export type WatchlistStatus = 'Watching' | 'Plan to Watch' | 'Completed' | 'On Hold' | 'None';

export type SearchMode = 'normal' | 'universal';

export type SankaProvider =
  | 'otakudesu'
  | 'samehadaku'
  | 'donghua'
  | 'animestream'
  | 'animeheaven'
  | 'oploverz'
  | 'animexin';

export interface Episode {
  number: number;
  title: string;
  durationSeconds: number;
  synopsis: string;
  stillUrl: string;
  introStartSeconds: number;
  introEndSeconds: number;
  sceneTheme: 'kyoto-rain' | 'eclipse-moon' | 'jade-peaks' | 'night-train' | 'neon-alley' | 'rift-gate';
  youtubeVideoId?: string;
  externalUrl?: string;
  sankaEpisodeId?: string;
  sankaProvider?: SankaProvider;
  releasedAt?: string;
  streamUrl?: string;
}

export interface MangaChapter {
  id: string;
  number: number;
  title: string;
  pageCount: number;
  language: string;
  releasedAt: string;
  externalChapterId?: string;
}

export interface MediaItem {
  id: string;
  title: string;
  nativeTitle?: string;
  aliases?: string[];
  mediaType: MediaType;
  origin: MediaOrigin;
  year: number;
  status: 'Ongoing' | 'Completed' | 'Upcoming';
  studioOrAuthor: string;
  rating: number;
  ratingCount: number;
  popularity: number;
  genres: string[];
  synopsis: string;
  coverUrl: string;
  bannerUrl: string;
  audioLanguages: AudioLanguage[];
  subtitleLanguages: SubtitleLanguage[];
  resolutions: VideoResolution[];
  episodeCount: number;
  chapterCount: number;
  episodes?: Episode[];
  chapters?: MangaChapter[];
  sourceLabel: string;
  isFeatured?: boolean;
  trailerYoutubeId?: string;
  externalUrl?: string;
  sankaAnimeId?: string;
  sankaProvider?: SankaProvider;
  releaseDay?: string;
  latestReleaseDate?: string;
  otakudesuUrl?: string;
  malId?: number;
  isAdult?: boolean;
  contentRating?: 'safe' | 'suggestive' | 'adult';
  featuredMusic?: {
    openings: string[];
    endings: string[];
  };
}

export type SubscriptionTier = 'free' | 'vip' | 'ultimate';

export type UserRole = 'super_admin' | 'admin' | 'moderator' | 'staff' | 'member';

export interface UserSubscription {
  tier: SubscriptionTier;
  billingCycle: 'monthly' | 'yearly';
  renewsAtMs: number;
  paymentMethod?: 'bKash' | 'Nagad' | 'Card' | 'GooglePay';
  status: 'active' | 'cancelled' | 'expired';
}

export interface SubscriptionPlan {
  id: SubscriptionTier;
  name: string;
  nameBn: string;
  tagline: string;
  taglineBn: string;
  monthlyPriceBdt: number;
  monthlyPriceUsd: number;
  yearlyPriceBdt: number;
  yearlyPriceUsd: number;
  badge?: string;
  popular?: boolean;
  mascotImageUrl?: string;
  features: string[];
  featuresBn: string[];
  maxResolution: VideoResolution;
  maxEpisodesFree: number;
  allowOffline: boolean;
  maxScreens: number;
}

export interface UserProfile {
  uid: string;
  displayName: string;
  photoUrl: string;
  bannerUrl?: string;
  preferredAudio: AudioLanguage;
  preferredSubtitle: SubtitleLanguage;
  preferredResolution: VideoResolution;
  favoriteGenres: string[];
}

export interface LibraryEntry {
  userId: string;
  mediaId: string;
  title: string;
  mediaType: MediaType;
  origin: MediaOrigin;
  coverUrl: string;
  genres: string[];
  watchlistStatus: WatchlistStatus;
  isFavorite: boolean;
  isLiked: boolean;
  updatedAtMs: number;
}

export interface ProgressEntry {
  userId: string;
  mediaId: string;
  title: string;
  mediaType: MediaType;
  origin: MediaOrigin;
  coverUrl: string;
  genres: string[];
  episodeNumber: number;
  totalEpisodes: number;
  timestampSeconds: number;
  durationSeconds: number;
  chapterNumber: number;
  pageNumber: number;
  totalPages: number;
  percentComplete: number;
  bookmarkNote: string;
  updatedAtMs: number;
}

export interface ReviewEntry {
  reviewId: string;
  mediaId: string;
  userId: string;
  authorName: string;
  authorPhoto: string;
  rating: number;
  comment: string;
  spoiler: boolean;
  isPublic: boolean;
  createdAtMs: number;
}

export interface SearchFilters {
  query: string;
  mode: SearchMode;
  mediaType: MediaType | 'All';
  origin: MediaOrigin | 'All';
  genre: string | 'All';
  language: string | 'All';
}

export interface RecommendationResult {
  item: MediaItem;
  score: number;
  reason: string;
}
