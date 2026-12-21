export type FestivalId =
  | 'none'
  | 'christmas'
  | 'newyear'
  | 'valentine'
  | 'sakura'
  | 'eid'
  | 'halloween';

export interface FestivalThemeSpec {
  id: FestivalId;
  name: string;
  nameBn: string;
  greeting: string;
  greetingBn: string;
  accentHex: string;
  secondaryHex: string;
  glowRgba: string;
  navCapKind: 'snow' | 'gold-arch' | 'cobweb' | 'sakura-vine' | 'spark-trim' | 'rose-lace' | 'none';
  bulbColors: string[];
  particleKind: 'snow' | 'lantern' | 'bats' | 'confetti' | 'petals' | 'hearts' | 'none';
  footerScene: 'christmas' | 'eid' | 'halloween' | 'newyear' | 'sakura' | 'valentine' | 'none';
}

export const FESTIVAL_SPECS: Record<FestivalId, FestivalThemeSpec> = {
  christmas: {
    id: 'christmas',
    name: 'Christmas Season',
    nameBn: 'বড়দিন উৎসব',
    greeting: 'Happy Holidays',
    greetingBn: 'শুভ বড়দিন',
    accentHex: '#ef4444',
    secondaryHex: '#22c55e',
    glowRgba: 'rgba(239, 68, 68, 0.45)',
    navCapKind: 'snow',
    bulbColors: ['#ff3b5c', '#ffd166', '#2dd4bf', '#3b82f6', '#22c55e', '#f472b6'],
    particleKind: 'snow',
    footerScene: 'christmas',
  },
  newyear: {
    id: 'newyear',
    name: 'New Year Celebration',
    nameBn: 'নববর্ষ উদযাপন',
    greeting: 'Happy New Year',
    greetingBn: 'শুভ নববর্ষ',
    accentHex: '#fbbf24',
    secondaryHex: '#a855f7',
    glowRgba: 'rgba(251, 191, 36, 0.45)',
    navCapKind: 'spark-trim',
    bulbColors: ['#fbbf24', '#f472b6', '#a855f7', '#38bdf8', '#fde047'],
    particleKind: 'confetti',
    footerScene: 'newyear',
  },
  valentine: {
    id: 'valentine',
    name: "Valentine's Week",
    nameBn: 'ভালোবাসা উৎসব',
    greeting: 'Love & Anime',
    greetingBn: 'ভালোবাসার শুভেচ্ছা',
    accentHex: '#fb7185',
    secondaryHex: '#e11d48',
    glowRgba: 'rgba(251, 113, 133, 0.45)',
    navCapKind: 'rose-lace',
    bulbColors: ['#fb7185', '#f43f5e', '#f472b6', '#fde047'],
    particleKind: 'hearts',
    footerScene: 'valentine',
  },
  sakura: {
    id: 'sakura',
    name: 'Sakura Spring Matsuri',
    nameBn: 'সাকুরা বসন্ত উৎসব',
    greeting: 'Spring Matsuri',
    greetingBn: 'সাকুরা উৎসব',
    accentHex: '#f9a8d4',
    secondaryHex: '#ec4899',
    glowRgba: 'rgba(244, 114, 182, 0.45)',
    navCapKind: 'sakura-vine',
    bulbColors: ['#fbcfe8', '#f472b6', '#fde68a', '#fda4af'],
    particleKind: 'petals',
    footerScene: 'sakura',
  },
  eid: {
    id: 'eid',
    name: 'Eid Mubarak Festival',
    nameBn: 'ঈদ মোবারক উৎসব',
    greeting: 'Eid Mubarak',
    greetingBn: 'ঈদ মোবারক',
    accentHex: '#fbbf24',
    secondaryHex: '#10b981',
    glowRgba: 'rgba(251, 191, 36, 0.48)',
    navCapKind: 'gold-arch',
    bulbColors: ['#fbbf24', '#34d399', '#fde68a', '#38bdf8'],
    particleKind: 'lantern',
    footerScene: 'eid',
  },
  halloween: {
    id: 'halloween',
    name: 'Halloween Spooktacular',
    nameBn: 'হ্যালোইন স্পুকটাকুলার',
    greeting: 'Trick or Stream',
    greetingBn: 'শুভ হ্যালোইন',
    accentHex: '#f97316',
    secondaryHex: '#9333ea',
    glowRgba: 'rgba(249, 115, 22, 0.48)',
    navCapKind: 'cobweb',
    bulbColors: ['#f97316', '#a855f7', '#84cc16', '#facc15'],
    particleKind: 'bats',
    footerScene: 'halloween',
  },
  none: {
    id: 'none',
    name: 'Standard',
    nameBn: 'স্বাভাবিক',
    greeting: '',
    greetingBn: '',
    accentHex: '#a855f7',
    secondaryHex: '#d946ef',
    glowRgba: 'rgba(168, 85, 247, 0.35)',
    navCapKind: 'none',
    bulbColors: [],
    particleKind: 'none',
    footerScene: 'none',
  },
};

export interface HijriDateParts {
  month: number; // 1..12 (Shawwal=10, Dhul Hijjah=12)
  day: number; // 1..30
}

export function getIslamicHijriMonthDay(date: Date): HijriDateParts | null {
  try {
    const fmt = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura', {
      month: 'numeric',
      day: 'numeric',
    });
    const parts = fmt.formatToParts(date);
    const monthStr = parts.find((p) => p.type === 'month')?.value;
    const dayStr = parts.find((p) => p.type === 'day')?.value;
    const month = Number(monthStr);
    const day = Number(dayStr);
    if (Number.isFinite(month) && Number.isFinite(day) && month >= 1 && month <= 12) {
      return { month, day };
    }
  } catch {
    // Fallback gracefully if ICU Islamic calendar is unavailable
  }
  return null;
}

/**
 * Pure automatic festival calendar detector.
 * Determines active festival purely from date (Gregorian + Islamic Hijri)
 * so seasonal themes shift automatically without user toggles.
 */
export function detectActiveFestivalForDate(date: Date): FestivalId {
  const m = date.getMonth() + 1;
  const d = date.getDate();

  // 1. New Year window: Dec 30 - Jan 4
  if ((m === 12 && d >= 30) || (m === 1 && d <= 4)) {
    return 'newyear';
  }

  // 2. Christmas Season: Dec 15 - Dec 29
  if (m === 12 && d >= 15 && d <= 29) {
    return 'christmas';
  }

  // 3. Halloween: Oct 20 - Nov 1
  if ((m === 10 && d >= 20) || (m === 11 && d === 1)) {
    return 'halloween';
  }

  // 4. Islamic Hijri Eid al-Fitr (Shawwal 1-5) & Eid al-Adha (Dhu al-Hijjah 10-14)
  const hijri = getIslamicHijriMonthDay(date);
  if (hijri) {
    if (hijri.month === 10 && hijri.day >= 1 && hijri.day <= 5) {
      return 'eid';
    }
    if (hijri.month === 12 && hijri.day >= 10 && hijri.day <= 14) {
      return 'eid';
    }
  }

  // 5. Valentine's Week: Feb 12 - Feb 16
  if (m === 2 && d >= 12 && d <= 16) {
    return 'valentine';
  }

  // 6. Sakura Spring Matsuri: Mar 24 - Apr 10
  if ((m === 3 && d >= 24) || (m === 4 && d <= 10)) {
    return 'sakura';
  }

  return 'none';
}

export function getFestivalSpec(id: FestivalId): FestivalThemeSpec {
  return FESTIVAL_SPECS[id] || FESTIVAL_SPECS.none;
}
