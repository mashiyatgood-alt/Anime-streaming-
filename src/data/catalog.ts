import type { MediaItem } from '../types/media';

export const WORLDWIDE_CATALOG: MediaItem[] = [];

export const ALL_GENRES: string[] = [
  'Action',
  'Adventure',
  'Comedy',
  'Dark Fantasy',
  'Drama',
  'Fantasy',
  'Historical',
  'Horror',
  'Martial Arts',
  'Mystery',
  'Romance',
  'Sci-Fi',
  'Seinen',
  'Slice of Life',
  'Supernatural',
  'Thriller',
];

export const SAMPLE_SUBTITLE_LINES: Record<
  string,
  Array<{ start: number; end: number; text: string }>
> = {
  English: [
    { start: 0, end: 10, text: 'Search any worldwide anime, manga, manhwa, or manhua title above.' },
    { start: 10, end: 1800, text: 'Stream free worldwide in high resolution with multilingual subtitles and audio dubs.' },
  ],
  Bangla: [
    { start: 0, end: 10, text: 'উপরের সার্চ বক্সে যেকোনো অ্যানিমে, মাঙ্গা, মানহোয়া বা মানুয়া অনুসন্ধান করুন।' },
    { start: 10, end: 1800, text: 'soraka.tv-তে সম্পূর্ণ ফ্রিতে হাই-রেজোলিউশনে বিশ্বমানের অ্যানিমে ও মাঙ্গা উপভোগ করুন।' },
  ],
  Japanese: [
    { start: 0, end: 10, text: '上の検索バーで好きなアニメ、マンガを検索してください。' },
    { start: 10, end: 1800, text: 'soraka.tvで世界中のアニメを無料・高画質でストリーミング。' },
  ],
  Spanish: [
    { start: 0, end: 10, text: 'Busca cualquier anime, manga, manhwa o manhua en todo el mundo.' },
    { start: 10, end: 1800, text: 'Disfruta de streaming gratuito en alta resolución.' },
  ],
  French: [
    { start: 0, end: 10, text: 'Recherchez n’importe quel anime, manga, manhwa ou manhua.' },
    { start: 10, end: 1800, text: 'Diffusez gratuitement en haute résolution sur soraka.tv.' },
  ],
  Hindi: [
    { start: 0, end: 10, text: 'ऊपर दिए गए खोज बॉक्स में किसी भी एनीमे, मंगा या manhwa को खोजें।' },
    { start: 10, end: 1800, text: 'soraka.tv पर निःशुल्क उच्च रिज़ॉल्यूशन में स्ट्रीम करें।' },
  ],
  Mandarin: [
    { start: 0, end: 10, text: '在上方搜索栏中搜索任意动漫、漫画或国漫。' },
    { start: 10, end: 1800, text: '在 soraka.tv 上免费高清畅享全球动漫。' },
  ],
  Korean: [
    { start: 0, end: 10, text: '상단 검색창에서 원하는 애니메이션, 만화, 웹툰을 검색하세요.' },
    { start: 10, end: 1800, text: 'soraka.tv에서 무료로 고화질 스트리밍을 즐기세요.' },
  ],
};
