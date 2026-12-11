import React, { createContext, useCallback, useContext, useMemo, useState } from 'react';

export type Locale = 'en' | 'bn';

const LOCALE_STORAGE_KEY = 'soraka_tv_locale_v1';

const TRANSLATIONS = {
  en: {
    animeMode: 'Anime Mode',
    mangaMode: 'Manga & Manhwa',
    schedule: 'Schedule',
    search: 'Search',
    myLibrary: 'My Library',
    signIn: 'Sign In',
    switchToManga: 'Switch to Manga & Manhwa Mode',
    switchToAnime: 'Switch to Anime Mode',
    watchEp1: 'Watch Episode 1',
    resumeEp: 'Resume Episode',
    readCh1: 'Read Chapter 1',
    resumeCh: 'Resume Chapter',
    detailsReviews: 'Details & Reviews',
    chaptersReviews: 'Chapters & Reviews',
    continueTitle: 'Continue Watching & Reading',
    viewAllHistory: 'View All History',
    recommendedTitle: 'Recommended For You',
    recommendedSub: 'Curated dynamically from live feeds, your history, and favorite genres.',
    ongoingTitle: 'Ongoing Anime Releases',
    ongoingSub: 'Weekly simulcast episodes updated live with release schedule.',
    completedTitle: 'Completed Series',
    completedSub: 'Full-season finished anime ready to binge from episode 1.',
    mangaShelfTitle: 'Manga, Manhwa & Manhua',
    mangaShelfSub: 'Trending Japanese manga, Korean manhwa, and Chinese manhua.',
    browseAll: 'Browse All',
    exploreCatalog: 'Explore Catalog',
    openReader: 'Open Manga Mode',
    latestChapters: 'Latest Chapter Releases',
    latestChaptersSub: 'Automatically synced newest chapters across Manga, Manhwa, and Manhua.',
    trendingManhwa: 'Trending Korean Manhwa',
    popularManga: 'Popular Japanese Manga',
    trendingManhua: 'Trending Chinese Manhua',
    notificationsTitle: 'Release Alerts',
    markAllRead: 'Mark all read',
    noNotifications: 'No new release alerts yet. Favorite or add titles to your Watchlist to track drops.',
    scheduleTitle: 'Weekly Release Schedule',
    scheduleSub: 'Live anime simulcasts & countdowns synced across the next 7 days.',
    offlineBanner: 'Offline Mode — Cached & saved chapters ready',
  },
  bn: {
    animeMode: 'অ্যানিমে মোড',
    mangaMode: 'মাঙ্গা ও মানহওয়া',
    schedule: 'শিডিউল',
    search: 'সার্চ',
    myLibrary: 'আমার লাইব্রেরি',
    signIn: 'সাইন ইন',
    switchToManga: 'মাঙ্গা ও মানহওয়া মোডে যান',
    switchToAnime: 'অ্যানিমে মোডে ফিরুন',
    watchEp1: 'পর্ব ১ দেখুন',
    resumeEp: 'চালিয়ে যান · পর্ব',
    readCh1: 'অধ্যায় ১ পড়ুন',
    resumeCh: 'পড়া চালিয়ে যান · চ্যাপ্টার',
    detailsReviews: 'বিস্তারিত ও রিভিউ',
    chaptersReviews: 'অধ্যায় ও রিভিউ',
    continueTitle: 'যেখান থেকে শেষ করেছিলেন',
    viewAllHistory: 'সব হিস্ট্রি দেখুন',
    recommendedTitle: 'আপনার জন্য বাছাইকৃত',
    recommendedSub: 'আপনার দেখা ও পড়ার পছন্দ অনুযায়ী অটোমেটিক সাজেশন।',
    ongoingTitle: 'চলমান নতুন অ্যানিমে',
    ongoingSub: 'সাপ্তাহিক নতুন পর্ব লাইভ আপডেট হচ্ছে।',
    completedTitle: 'সম্পূর্ণ সিরিজ',
    completedSub: 'প্রথম থেকে শেষ পর্ব পর্যন্ত একসাথে দেখার জন্য প্রস্তুত।',
    mangaShelfTitle: 'মাঙ্গা, মানহওয়া ও মানহুয়া',
    mangaShelfSub: 'জনপ্রিয় জাপানিজ মাঙ্গা, কোরিয়ান মানহওয়া এবং চাইনিজ মানহুয়া।',
    browseAll: 'সব দেখুন',
    exploreCatalog: 'ক্যাটালগ দেখুন',
    openReader: 'মাঙ্গা মোড খুলুন',
    latestChapters: 'সর্বশেষ চ্যাপ্টার আপডেট',
    latestChaptersSub: 'মাঙ্গা, মানহওয়া এবং মানহুয়ার একদম নতুন চ্যাপ্টার।',
    trendingManhwa: 'ট্রেন্ডিং কোরিয়ান মানহওয়া',
    popularManga: 'জনপ্রিয় জাপানিজ মাঙ্গা',
    trendingManhua: 'ট্রেন্ডিং চাইনিজ মানহুয়া',
    notificationsTitle: 'নতুন রিলিজ অ্যালার্ট',
    markAllRead: 'সব পড়া হয়েছে',
    noNotifications: 'এখনো কোনো নতুন রিলিজ অ্যালার্ট নেই। পছন্দের টাইটেল Favorite বা Watchlist-এ যোগ করুন।',
    scheduleTitle: 'সাপ্তাহিক রিলিজ ক্যালেন্ডার',
    scheduleSub: 'আগামী ৭ দিনের নতুন অ্যানিমে এপিসোড রিলিজ কাউন্টডাউন।',
    offlineBanner: 'অফলাইন মোড — সেভ করা চ্যাপ্টার পড়ার জন্য প্রস্তুত',
  },
} as const;

export type TranslationDict = typeof TRANSLATIONS['en'];

interface I18nContextValue {
  locale: Locale;
  setLocale: (loc: Locale) => void;
  toggleLocale: () => void;
  t: TranslationDict;
}

const I18nContext = createContext<I18nContextValue | null>(null);

export function I18nProvider({ children }: { children: React.ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>(() => {
    try {
      const saved = localStorage.getItem(LOCALE_STORAGE_KEY);
      return saved === 'bn' ? 'bn' : 'en';
    } catch {
      return 'en';
    }
  });

  const setLocale = useCallback((loc: Locale) => {
    setLocaleState(loc);
    try {
      localStorage.setItem(LOCALE_STORAGE_KEY, loc);
    } catch {
      // Ignore storage errors
    }
  }, []);

  const toggleLocale = useCallback(() => {
    setLocaleState((prev) => {
      const next: Locale = prev === 'en' ? 'bn' : 'en';
      try {
        localStorage.setItem(LOCALE_STORAGE_KEY, next);
      } catch {
        // Ignore
      }
      return next;
    });
  }, []);

  const value = useMemo(
    () => ({
      locale,
      setLocale,
      toggleLocale,
      t: (TRANSLATIONS[locale] || TRANSLATIONS.en) as TranslationDict,
    }),
    [locale, setLocale, toggleLocale]
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n() {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error('useI18n must be used within I18nProvider');
  return ctx;
}
