import type { LibraryEntry, MediaItem, ProgressEntry } from '../types/media';
import type { ScheduleEntry } from './scheduleHelpers';

export type SmartNotificationCategory =
  | 'live_release'
  | 'continue_watching'
  | 'trending_pick'
  | 'broadcast';

export interface SmartNotificationItem {
  id: string;
  category: SmartNotificationCategory;
  title: string;
  body: string;
  mediaId?: string;
  mediaTitle?: string;
  episodeNumber?: number;
  chapterNumber?: number;
  deepLink: string;
  androidDeepLink: string;
  imageUrl?: string;
  createdAtMs: number;
  priority: 'high' | 'normal';
  targetLang?: 'all' | 'en' | 'bn';
}

export interface BroadcastNotificationRecord {
  id: string;
  title: string;
  body: string;
  category: SmartNotificationCategory;
  mediaId?: string;
  mediaTitle?: string;
  episodeNumber?: number;
  chapterNumber?: number;
  deepLink: string;
  imageUrl?: string;
  targetLang: 'all' | 'en' | 'bn';
  createdAtMs: number;
  createdBy: string;
}

export interface NotificationPreferences {
  enabled: boolean;
  maxPerDay: number;
  quietStartHour: number; // 0-23, default 23 (11 PM)
  quietEndHour: number;   // 0-23, default 8 (8 AM)
  categories: {
    live_release: boolean;
    continue_watching: boolean;
    trending_pick: boolean;
    broadcast: boolean;
  };
  lang: 'auto' | 'en' | 'bn';
}

export interface NotificationDeliveryState {
  dayKey: string;
  sentToday: number;
  deliveredIds: string[];
  lastSentAtMs: number;
}

export const NOTIFICATION_PREFS_KEY = 'soraka_smart_notif_prefs_v1';
export const NOTIFICATION_DELIVERY_KEY = 'soraka_smart_notif_delivery_v1';
const MAX_DELIVERED_HISTORY = 160;
const MIN_GAP_BETWEEN_PUSH_MS = 18 * 60 * 1000; // 18 minutes minimum cooldown

export const DEFAULT_NOTIFICATION_PREFS: NotificationPreferences = {
  enabled: true,
  maxPerDay: 3,
  quietStartHour: 23,
  quietEndHour: 8,
  categories: {
    live_release: true,
    continue_watching: true,
    trending_pick: true,
    broadcast: true,
  },
  lang: 'auto',
};

export function getDayKey(nowMs: number = Date.now()): string {
  const d = new Date(nowMs);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function isWithinQuietHours(
  hour: number,
  quietStartHour: number,
  quietEndHour: number
): boolean {
  const h = ((Math.floor(hour) % 24) + 24) % 24;
  const start = ((Math.floor(quietStartHour) % 24) + 24) % 24;
  const end = ((Math.floor(quietEndHour) % 24) + 24) % 24;
  if (start === end) return false;
  if (start < end) {
    return h >= start && h < end;
  }
  // Wraps past midnight (e.g., 23 -> 8)
  return h >= start || h < end;
}

export function sanitizeNotificationPrefs(raw: unknown): NotificationPreferences {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_NOTIFICATION_PREFS, categories: { ...DEFAULT_NOTIFICATION_PREFS.categories } };
  }
  const obj = raw as Partial<NotificationPreferences> & {
    categories?: Partial<NotificationPreferences['categories']>;
  };
  const maxPerDay = Number.isFinite(obj.maxPerDay)
    ? Math.max(1, Math.min(5, Math.floor(obj.maxPerDay!)))
    : DEFAULT_NOTIFICATION_PREFS.maxPerDay;
  const quietStartHour = Number.isFinite(obj.quietStartHour)
    ? Math.max(0, Math.min(23, Math.floor(obj.quietStartHour!)))
    : DEFAULT_NOTIFICATION_PREFS.quietStartHour;
  const quietEndHour = Number.isFinite(obj.quietEndHour)
    ? Math.max(0, Math.min(23, Math.floor(obj.quietEndHour!)))
    : DEFAULT_NOTIFICATION_PREFS.quietEndHour;
  const lang = obj.lang === 'bn' || obj.lang === 'en' ? obj.lang : 'auto';
  return {
    enabled: typeof obj.enabled === 'boolean' ? obj.enabled : DEFAULT_NOTIFICATION_PREFS.enabled,
    maxPerDay,
    quietStartHour,
    quietEndHour,
    categories: {
      live_release: obj.categories?.live_release !== false,
      continue_watching: obj.categories?.continue_watching !== false,
      trending_pick: obj.categories?.trending_pick !== false,
      broadcast: obj.categories?.broadcast !== false,
    },
    lang,
  };
}

export function buildNotificationDeepLink(params: {
  mediaId?: string;
  episodeNumber?: number;
  chapterNumber?: number;
  customPath?: string;
}): { web: string; android: string } {
  if (params.customPath && params.customPath.startsWith('/')) {
    return {
      web: params.customPath,
      android: `soraka://open${params.customPath}`,
    };
  }
  const qs = new URLSearchParams();
  if (params.mediaId) qs.set('media', params.mediaId);
  if (params.episodeNumber && params.episodeNumber > 0) {
    qs.set('ep', String(Math.floor(params.episodeNumber)));
  }
  if (params.chapterNumber && params.chapterNumber > 0) {
    qs.set('ch', String(Math.floor(params.chapterNumber)));
  }
  const query = qs.toString();
  const web = query ? `/?${query}` : '/';
  const android = query ? `soraka://open?${query}` : 'soraka://open';
  return { web, android };
}

export function resolveEffectiveLang(
  prefLang: NotificationPreferences['lang'],
  uiLocale: string
): 'en' | 'bn' {
  if (prefLang === 'bn') return 'bn';
  if (prefLang === 'en') return 'en';
  return uiLocale === 'bn' ? 'bn' : 'en';
}

export function buildSmartEngagementCandidates(params: {
  locale: 'en' | 'bn';
  library: Record<string, LibraryEntry>;
  progress: Record<string, ProgressEntry>;
  scheduleEntries: ScheduleEntry[];
  trendingItems: MediaItem[];
  broadcasts: BroadcastNotificationRecord[];
  nowMs?: number;
}): SmartNotificationItem[] {
  const { locale, library, progress, scheduleEntries, trendingItems, broadcasts } = params;
  const nowMs = params.nowMs ?? Date.now();
  const candidates: SmartNotificationItem[] = [];

  // 1. Live Admin Broadcasts (highest priority)
  for (const b of broadcasts) {
    if (b.targetLang && b.targetLang !== 'all' && b.targetLang !== locale) continue;
    const links = buildNotificationDeepLink({
      mediaId: b.mediaId,
      episodeNumber: b.episodeNumber,
      chapterNumber: b.chapterNumber,
      customPath: b.deepLink && b.deepLink.startsWith('/') ? b.deepLink : undefined,
    });
    candidates.push({
      id: `bc-${b.id}`,
      category: b.category || 'broadcast',
      title: b.title,
      body: b.body,
      mediaId: b.mediaId,
      mediaTitle: b.mediaTitle,
      episodeNumber: b.episodeNumber,
      chapterNumber: b.chapterNumber,
      deepLink: links.web,
      androidDeepLink: links.android,
      imageUrl: b.imageUrl,
      createdAtMs: b.createdAtMs || nowMs,
      priority: 'high',
      targetLang: b.targetLang,
    });
  }

  // Tracked titles set for personalization
  const trackedIds = new Set<string>();
  const trackedTitles = new Set<string>();
  for (const entry of Object.values(library)) {
    if (
      entry.isFavorite ||
      entry.watchlistStatus === 'Watching' ||
      entry.watchlistStatus === 'Plan to Watch'
    ) {
      trackedIds.add(entry.mediaId);
      trackedTitles.add(entry.title.toLowerCase());
    }
  }

  // 2. Freshness / Live Drop Alerts for tracked airing anime
  for (const sched of scheduleEntries.slice(0, 12)) {
    const isTracked =
      trackedIds.has(sched.mediaItem.id) ||
      trackedTitles.has(sched.mediaItem.title.toLowerCase());
    if (!isTracked) continue;
    const links = buildNotificationDeepLink({
      mediaId: sched.mediaItem.id,
      episodeNumber: sched.episodeNumber,
    });
    candidates.push({
      id: `live-${sched.mediaItem.id}-ep-${sched.episodeNumber}`,
      category: 'live_release',
      title:
        locale === 'bn'
          ? `🔥 নতুন এপিসোড লাইভ: ${sched.mediaItem.title}`
          : `🔥 New Episode Live: ${sched.mediaItem.title}`,
      body:
        locale === 'bn'
          ? `এপিসোড ${sched.episodeNumber} এখন দেখার জন্য প্রস্তুত (${sched.countdownLabel || 'নতুন ড্রপ'}) — স্পয়লারের আগেই দেখে নিন!`
          : `Episode ${sched.episodeNumber} is ready (${sched.countdownLabel || 'Just dropped'}) — catch it before spoilers hit!`,
      mediaId: sched.mediaItem.id,
      mediaTitle: sched.mediaItem.title,
      episodeNumber: sched.episodeNumber,
      deepLink: links.web,
      androidDeepLink: links.android,
      imageUrl: sched.mediaItem.coverUrl,
      createdAtMs: sched.airingAtMs || nowMs,
      priority: 'high',
    });
  }

  // 3. Zeigarnik Effect (Unfinished story reminder)
  const unfinished = Object.values(progress)
    .filter((p) => p.percentComplete >= 8 && p.percentComplete < 94)
    .sort((a, b) => (b.updatedAtMs || 0) - (a.updatedAtMs || 0))
    .slice(0, 2);

  for (const prog of unfinished) {
    const isComic =
      prog.mediaType === 'Manga' || prog.mediaType === 'Manhwa' || prog.mediaType === 'Manhua';
    const targetEp = isComic ? undefined : Math.max(1, prog.episodeNumber || 1);
    const targetCh = isComic ? Math.max(1, prog.chapterNumber || 1) : undefined;
    const links = buildNotificationDeepLink({
      mediaId: prog.mediaId,
      episodeNumber: targetEp,
      chapterNumber: targetCh,
    });
    const pct = Math.round(prog.percentComplete);
    candidates.push({
      id: `resume-${prog.mediaId}-${targetEp || targetCh || 1}`,
      category: 'continue_watching',
      title:
        locale === 'bn'
          ? isComic
            ? `📖 অসমাপ্ত চ্যাপ্টার অপেক্ষা করছে`
            : `🎬 যেখানে থেমেছিলেন সেখান থেকেই শুরু করুন`
          : isComic
            ? `📖 Pick up where you left off`
            : `🎬 Ready to finish ${prog.title}?`,
      body:
        locale === 'bn'
          ? isComic
            ? `${prog.title} · Ch ${targetCh} (${pct}% পড়া হয়েছে) — পরের পেজেই আসল টুইস্ট!`
            : `${prog.title} · Ep ${targetEp} (${pct}% দেখা হয়েছে) — বাকি অংশ এখনই দেখুন!`
          : isComic
            ? `${prog.title} · Ch ${targetCh} (${pct}% read) — jump right back into the action.`
            : `${prog.title} · Ep ${targetEp} (${pct}% watched) — resume right where you paused.`,
      mediaId: prog.mediaId,
      mediaTitle: prog.title,
      episodeNumber: targetEp,
      chapterNumber: targetCh,
      deepLink: links.web,
      androidDeepLink: links.android,
      imageUrl: prog.coverUrl,
      createdAtMs: prog.updatedAtMs || nowMs,
      priority: 'normal',
    });
  }

  // 4. Social Proof & Curiosity (Today's Trending #1)
  const topTrending = trendingItems[0];
  if (topTrending) {
    const links = buildNotificationDeepLink({
      mediaId: topTrending.id,
      episodeNumber: 1,
    });
    candidates.push({
      id: `trend-${topTrending.id}-${getDayKey(nowMs)}`,
      category: 'trending_pick',
      title:
        locale === 'bn'
          ? `⚡ আজকের #1 ট্রেন্ডিং: ${topTrending.title}`
          : `⚡ Trending #1 Today: ${topTrending.title}`,
      body:
        locale === 'bn'
          ? `সবাই এখন ${topTrending.title} নিয়ে কথা বলছে (★ ${topTrending.rating.toFixed(1)}) — এখনো দেখা হয়নি?`
          : `Everyone is watching ${topTrending.title} (★ ${topTrending.rating.toFixed(1)}) — tap to check Episode 1!`,
      mediaId: topTrending.id,
      mediaTitle: topTrending.title,
      episodeNumber: 1,
      deepLink: links.web,
      androidDeepLink: links.android,
      imageUrl: topTrending.coverUrl,
      createdAtMs: nowMs,
      priority: 'normal',
    });
  }

  return candidates;
}

export function selectNextDeliverableNotification(params: {
  candidates: SmartNotificationItem[];
  prefs: NotificationPreferences;
  deliveryState: NotificationDeliveryState;
  nowMs?: number;
  forceIgnoreCooldown?: boolean;
}): SmartNotificationItem | null {
  const { candidates, prefs, deliveryState, forceIgnoreCooldown = false } = params;
  const nowMs = params.nowMs ?? Date.now();
  if (!prefs.enabled) return null;

  const currentHour = new Date(nowMs).getHours();
  if (isWithinQuietHours(currentHour, prefs.quietStartHour, prefs.quietEndHour)) {
    return null;
  }

  const today = getDayKey(nowMs);
  const sentToday = deliveryState.dayKey === today ? deliveryState.sentToday : 0;
  if (sentToday >= prefs.maxPerDay) return null;

  if (
    !forceIgnoreCooldown &&
    deliveryState.lastSentAtMs > 0 &&
    nowMs - deliveryState.lastSentAtMs < MIN_GAP_BETWEEN_PUSH_MS
  ) {
    return null;
  }

  const deliveredSet = new Set(deliveryState.deliveredIds);
  const eligible = candidates.filter(
    (c) => prefs.categories[c.category] !== false && !deliveredSet.has(c.id)
  );
  if (eligible.length === 0) return null;

  // Prefer high priority first, then newest
  eligible.sort((a, b) => {
    if (a.priority !== b.priority) return a.priority === 'high' ? -1 : 1;
    return b.createdAtMs - a.createdAtMs;
  });

  return eligible[0];
}

export function recordDelivery(
  prev: NotificationDeliveryState,
  notifId: string,
  nowMs: number = Date.now()
): NotificationDeliveryState {
  const today = getDayKey(nowMs);
  const sentToday = prev.dayKey === today ? prev.sentToday + 1 : 1;
  const dedup = [notifId, ...prev.deliveredIds.filter((id) => id !== notifId)].slice(
    0,
    MAX_DELIVERED_HISTORY
  );
  return {
    dayKey: today,
    sentToday,
    deliveredIds: dedup,
    lastSentAtMs: nowMs,
  };
}

export function loadNotificationPrefs(): NotificationPreferences {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return { ...DEFAULT_NOTIFICATION_PREFS, categories: { ...DEFAULT_NOTIFICATION_PREFS.categories } };
    }
    const raw = window.localStorage.getItem(NOTIFICATION_PREFS_KEY);
    if (!raw) {
      return { ...DEFAULT_NOTIFICATION_PREFS, categories: { ...DEFAULT_NOTIFICATION_PREFS.categories } };
    }
    return sanitizeNotificationPrefs(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_NOTIFICATION_PREFS, categories: { ...DEFAULT_NOTIFICATION_PREFS.categories } };
  }
}

export function saveNotificationPrefs(prefs: NotificationPreferences): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(NOTIFICATION_PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // ignore storage errors
  }
}

export function loadNotificationDeliveryState(nowMs: number = Date.now()): NotificationDeliveryState {
  const empty: NotificationDeliveryState = {
    dayKey: getDayKey(nowMs),
    sentToday: 0,
    deliveredIds: [],
    lastSentAtMs: 0,
  };
  try {
    if (typeof window === 'undefined' || !window.localStorage) return empty;
    const raw = window.localStorage.getItem(NOTIFICATION_DELIVERY_KEY);
    if (!raw) return empty;
    const parsed = JSON.parse(raw) as Partial<NotificationDeliveryState>;
    const today = getDayKey(nowMs);
    return {
      dayKey: typeof parsed.dayKey === 'string' ? parsed.dayKey : today,
      sentToday:
        parsed.dayKey === today && Number.isFinite(parsed.sentToday)
          ? Math.max(0, Math.floor(parsed.sentToday!))
          : 0,
      deliveredIds: Array.isArray(parsed.deliveredIds)
        ? parsed.deliveredIds.filter((x): x is string => typeof x === 'string').slice(0, MAX_DELIVERED_HISTORY)
        : [],
      lastSentAtMs: Number.isFinite(parsed.lastSentAtMs) ? Number(parsed.lastSentAtMs) : 0,
    };
  } catch {
    return empty;
  }
}

export function saveNotificationDeliveryState(state: NotificationDeliveryState): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(NOTIFICATION_DELIVERY_KEY, JSON.stringify(state));
  } catch {
    // ignore storage errors
  }
}

export function sanitizeBroadcastNotification(
  raw: unknown,
  createdBy = 'admin'
): BroadcastNotificationRecord | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Partial<BroadcastNotificationRecord>;
  const title = typeof obj.title === 'string' ? obj.title.trim().slice(0, 90) : '';
  const body = typeof obj.body === 'string' ? obj.body.trim().slice(0, 220) : '';
  if (!title || !body) return null;

  const validCats: SmartNotificationCategory[] = [
    'broadcast',
    'live_release',
    'continue_watching',
    'trending_pick',
  ];
  const category = validCats.includes(obj.category as SmartNotificationCategory)
    ? (obj.category as SmartNotificationCategory)
    : 'broadcast';

  const targetLang =
    obj.targetLang === 'en' || obj.targetLang === 'bn' ? obj.targetLang : 'all';

  const mediaId =
    typeof obj.mediaId === 'string' && obj.mediaId.trim()
      ? obj.mediaId.trim().slice(0, 120)
      : undefined;
  const mediaTitle =
    typeof obj.mediaTitle === 'string' && obj.mediaTitle.trim()
      ? obj.mediaTitle.trim().slice(0, 120)
      : undefined;
  const episodeNumber =
    Number.isFinite(obj.episodeNumber) && Number(obj.episodeNumber) > 0
      ? Math.floor(Number(obj.episodeNumber))
      : undefined;
  const chapterNumber =
    Number.isFinite(obj.chapterNumber) && Number(obj.chapterNumber) > 0
      ? Math.floor(Number(obj.chapterNumber))
      : undefined;

  const rawDeep = typeof obj.deepLink === 'string' ? obj.deepLink.trim() : '';
  const safeDeepLink =
    rawDeep.startsWith('/') && !rawDeep.startsWith('//')
      ? rawDeep.slice(0, 240)
      : buildNotificationDeepLink({ mediaId, episodeNumber, chapterNumber }).web;

  const rawImg = typeof obj.imageUrl === 'string' ? obj.imageUrl.trim() : '';
  const imageUrl = /^https:\/\//i.test(rawImg) ? rawImg.slice(0, 500) : undefined;

  const id =
    typeof obj.id === 'string' && obj.id.trim()
      ? obj.id.trim().slice(0, 80)
      : `notif-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

  return {
    id,
    title,
    body,
    category,
    mediaId,
    mediaTitle,
    episodeNumber,
    chapterNumber,
    deepLink: safeDeepLink,
    imageUrl,
    targetLang,
    createdAtMs: Number.isFinite(obj.createdAtMs) ? Number(obj.createdAtMs) : Date.now(),
    createdBy: typeof obj.createdBy === 'string' && obj.createdBy.trim() ? obj.createdBy.trim() : createdBy,
  };
}
