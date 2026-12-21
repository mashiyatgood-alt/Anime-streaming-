import { useEffect, useMemo, useState } from 'react';
import { Calendar, Clock, Play, RefreshCw, Sparkles } from 'lucide-react';
import { useI18n } from '../context/I18nContext';
import { usePlatform } from '../context/PlatformContext';
import type { MediaItem } from '../types/media';
import {
  ORDERED_DAY_KEYS,
  getDayKeyFromMs,
  groupScheduleByDay,
  type DayKey,
  type ScheduleEntry,
} from '../utils/scheduleHelpers';
import { MediaPoster } from './MediaPoster';

interface ReleaseScheduleViewProps {
  initialEntries?: ScheduleEntry[];
  onSelectMedia: (item: MediaItem) => void;
  onWatch: (item: MediaItem, episodeNumber?: number) => void;
}

const DAY_LABELS: Record<DayKey, { en: string; bn: string }> = {
  Sun: { en: 'Sunday', bn: 'রবিবার' },
  Mon: { en: 'Monday', bn: 'সোমবার' },
  Tue: { en: 'Tuesday', bn: 'মঙ্গলবার' },
  Wed: { en: 'Wednesday', bn: 'বুধবার' },
  Thu: { en: 'Thursday', bn: 'বৃহস্পতিবার' },
  Fri: { en: 'Friday', bn: 'শুক্রবার' },
  Sat: { en: 'Saturday', bn: 'শনিবার' },
};

export function ReleaseScheduleView({
  initialEntries = [],
  onSelectMedia,
  onWatch,
}: ReleaseScheduleViewProps) {
  const { locale, t } = useI18n();
  const { registerMediaItems } = usePlatform();

  const todayKey = useMemo(() => getDayKeyFromMs(Date.now()), []);
  const [selectedDay, setSelectedDay] = useState<DayKey>(todayKey);
  const [entries, setEntries] = useState<ScheduleEntry[]>(initialEntries);
  const [loading, setLoading] = useState<boolean>(initialEntries.length === 0);
  const [refreshTick, setRefreshTick] = useState(0);

  useEffect(() => {
    if (initialEntries.length > 0 && entries.length === 0) {
      setEntries(initialEntries);
    }
  }, [entries.length, initialEntries]);

  useEffect(() => {
    let active = true;
    setLoading(true);

    fetch(refreshTick > 0 ? '/api/schedule?refresh=1' : '/api/schedule')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!active || !data?.entries) return;
        const nextEntries = data.entries as ScheduleEntry[];
        setEntries(nextEntries);
        const mediaList = nextEntries.map((e) => e.mediaItem).filter(Boolean);
        if (mediaList.length > 0) registerMediaItems(mediaList);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [refreshTick, registerMediaItems]);

  const orderedDays = useMemo(() => {
    const startIdx = ORDERED_DAY_KEYS.indexOf(todayKey);
    if (startIdx < 0) return ORDERED_DAY_KEYS;
    return [
      ...ORDERED_DAY_KEYS.slice(startIdx),
      ...ORDERED_DAY_KEYS.slice(0, startIdx),
    ];
  }, [todayKey]);

  const grouped = useMemo(() => groupScheduleByDay(entries, Date.now()), [entries]);
  const dayEntries = grouped[selectedDay] || [];

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 pb-12 xl:pb-14 space-y-6 animate-fade-in">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#a855f7]/20 pb-5">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-xl bg-[#a855f7]/15 border border-[#a855f7]/35 text-xs font-semibold text-[#e9d5ff]">
            <Calendar className="w-3.5 h-3.5 text-[#d946ef]" aria-hidden="true" />
            <span>{locale === 'bn' ? 'লাইভ সিমুলকাস্ট সূচি' : 'Live 7-Day Simulcast Calendar'}</span>
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-[#F4F5F7]">
            {t.scheduleTitle}
          </h1>
          <p className="text-sm text-[#9BA1AE]">{t.scheduleSub}</p>
        </div>

        <button
          type="button"
          onClick={() => setRefreshTick((n) => n + 1)}
          className="self-start sm:self-auto px-4 py-2.5 text-xs font-semibold rounded-xl bg-[#0e0b16] hover:bg-[#191229] text-[#e9d5ff] border border-[#a855f7]/30 flex items-center gap-2 min-h-[42px] transition-colors"
        >
          <RefreshCw className={`w-4 h-4 text-[#c084fc] ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
          <span>{locale === 'bn' ? 'রিফ্রেশ করুন' : 'Sync Schedule'}</span>
        </button>
      </div>

      {/* Day Tabs */}
      <div
        role="tablist"
        aria-label="Release day filter"
        className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1"
      >
        {orderedDays.map((dayKey) => {
          const isToday = dayKey === todayKey;
          const active = selectedDay === dayKey;
          const count = grouped[dayKey]?.length || 0;
          return (
            <button
              key={dayKey}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setSelectedDay(dayKey)}
              className={`px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 flex items-center gap-2 min-h-[42px] transition-all border ${
                active
                  ? 'bg-gradient-to-r from-[#d946ef] via-[#a855f7] to-[#7c3aed] text-white border-[#a855f7] shadow-[0_0_20px_rgba(168,85,247,0.4)]'
                  : 'bg-[#0e0b16] text-[#9BA1AE] hover:text-white border-white/[0.08]'
              }`}
            >
              <span>
                {isToday
                  ? locale === 'bn'
                    ? 'আজকে'
                    : 'Today'
                  : DAY_LABELS[dayKey][locale]}
              </span>
              <span
                className={`px-1.5 py-0.5 rounded-md text-[11px] font-mono-nums ${
                  active ? 'bg-black/30 text-white' : 'bg-[#191229] text-[#c084fc]'
                }`}
              >
                {count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Schedule Grid */}
      {loading && dayEntries.length === 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {Array.from({ length: 6 }).map((_, i) => (
            <div
              key={i}
              className="h-32 rounded-2xl bg-[#0e0b16] animate-pulse border border-[#a855f7]/15"
            />
          ))}
        </div>
      ) : dayEntries.length === 0 ? (
        <div className="py-16 text-center bg-[#0e0b16] border border-[#a855f7]/20 rounded-2xl space-y-2">
          <Sparkles className="w-6 h-6 text-[#c084fc] mx-auto" aria-hidden="true" />
          <p className="text-sm font-semibold text-white">
            {locale === 'bn'
              ? 'এই দিনে নির্ধারিত কোনো এপিসোড নেই।'
              : 'No simulcast drops scheduled for this day yet.'}
          </p>
          <p className="text-xs text-[#9BA1AE]">
            {locale === 'bn'
              ? 'অন্যান্য দিন চেক করুন অথবা অ্যানিমে মোড ব্রাউজ করুন।'
              : 'Check another day tab or explore Ongoing releases on the home screen.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {dayEntries.map((entry) => {
            const localTime = new Date(entry.airingAtMs).toLocaleTimeString([], {
              hour: '2-digit',
              minute: '2-digit',
            });
            return (
              <div
                key={entry.id}
                className="flex gap-3.5 p-3.5 rounded-2xl bg-[#0e0b16] border border-[#a855f7]/20 hover:border-[#a855f7]/55 transition-all group"
              >
                <button
                  type="button"
                  onClick={() => onSelectMedia(entry.mediaItem)}
                  className="w-20 aspect-[3/4] rounded-xl overflow-hidden shrink-0 bg-[#141022]"
                >
                  <MediaPoster
                    src={entry.mediaItem.coverUrl}
                    alt={entry.mediaItem.title}
                    title={entry.mediaItem.title}
                    origin={entry.mediaItem.origin}
                    mediaType={entry.mediaItem.mediaType}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                  />
                </button>

                <div className="flex-1 min-w-0 flex flex-col justify-between py-0.5">
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[#a855f7]/20 border border-[#a855f7]/35 text-[11px] font-bold text-[#e9d5ff] font-mono-nums">
                        <Clock className="w-3 h-3 text-[#d946ef]" aria-hidden="true" />
                        <span>{entry.countdownLabel}</span>
                      </span>
                      <span className="text-[11px] text-[#9BA1AE] font-mono-nums shrink-0">
                        {localTime}
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() => onSelectMedia(entry.mediaItem)}
                      className="text-sm font-bold text-[#F4F5F7] hover:text-[#d8b4fe] line-clamp-2 text-left transition-colors"
                    >
                      {entry.mediaItem.title}
                    </button>

                    <p className="text-xs text-[#c084fc] font-medium">
                      {locale === 'bn' ? `পর্ব ${entry.episodeNumber}` : `Episode ${entry.episodeNumber}`}
                      {entry.mediaItem.genres[0] ? ` · ${entry.mediaItem.genres[0]}` : ''}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => onWatch(entry.mediaItem, Math.max(1, entry.episodeNumber - 1))}
                      className="soraka-btn-primary px-3 py-1.5 text-xs font-semibold rounded-lg text-white flex items-center gap-1.5"
                    >
                      <Play className="w-3 h-3 fill-current" aria-hidden="true" />
                      <span>{locale === 'bn' ? 'দেখুন' : 'Watch'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onSelectMedia(entry.mediaItem)}
                      className="px-3 py-1.5 text-xs font-medium rounded-lg bg-[#141022] hover:bg-[#1e1833] text-[#CBD0DA] border border-white/[0.08]"
                    >
                      {locale === 'bn' ? 'বিস্তারিত' : 'Details'}
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
