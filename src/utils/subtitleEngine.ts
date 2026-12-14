export interface SubtitleCue {
  start: number;
  end: number;
  text: string;
}

export interface OnlineSubtitleTrack {
  id: string;
  title: string;
  fileName: string;
  languageCode: string;
  languageLabel: string;
  languageNative: string;
  url: string;
  source: string;
  format: 'srt' | 'vtt' | 'ass';
  season?: number;
  episode?: number;
  isBestMatch?: boolean;
  isTranslated?: boolean;
  releaseGroup?: string;
}

export interface SubtitleStylePrefs {
  preferredLang: string; // normalized languageCode e.g. 'bn', 'en', 'hi', or ''
  fontSize: 'sm' | 'md' | 'lg' | 'xl';
  textColor: 'white' | 'yellow' | 'cyan';
  bgOpacity: 'none' | 'soft' | 'solid';
  verticalPosition: 'bottom' | 'raised';
}

export const DEFAULT_SUBTITLE_PREFS: SubtitleStylePrefs = {
  preferredLang: '',
  fontSize: 'md',
  textColor: 'white',
  bgOpacity: 'soft',
  verticalPosition: 'bottom',
};

const SUB_PREFS_KEY = 'soraka_subtitle_prefs_v1';
const SUB_CACHE_PREFIX = 'soraka_sub_cache_v1::';
const MAX_LOCAL_CACHE_ENTRIES = 16;

interface LanguageMeta {
  code: string;
  label: string;
  native: string;
  priority: number;
}

const LANGUAGE_MAP: Record<string, LanguageMeta> = {
  ben: { code: 'bn', label: 'Bangla', native: 'বাংলা', priority: 100 },
  bn: { code: 'bn', label: 'Bangla', native: 'বাংলা', priority: 100 },
  bengali: { code: 'bn', label: 'Bangla', native: 'বাংলা', priority: 100 },
  bangla: { code: 'bn', label: 'Bangla', native: 'বাংলা', priority: 100 },

  eng: { code: 'en', label: 'English', native: 'English', priority: 95 },
  en: { code: 'en', label: 'English', native: 'English', priority: 95 },
  english: { code: 'en', label: 'English', native: 'English', priority: 95 },

  hin: { code: 'hi', label: 'Hindi', native: 'हिन्दी', priority: 90 },
  hi: { code: 'hi', label: 'Hindi', native: 'हिन्दी', priority: 90 },
  hindi: { code: 'hi', label: 'Hindi', native: 'हिन्दी', priority: 90 },

  ind: { code: 'id', label: 'Indonesian', native: 'Bahasa Indonesia', priority: 82 },
  id: { code: 'id', label: 'Indonesian', native: 'Bahasa Indonesia', priority: 82 },

  ara: { code: 'ar', label: 'Arabic', native: 'العربية', priority: 80 },
  ar: { code: 'ar', label: 'Arabic', native: 'العربية', priority: 80 },

  jpn: { code: 'ja', label: 'Japanese', native: '日本語', priority: 78 },
  ja: { code: 'ja', label: 'Japanese', native: '日本語', priority: 78 },

  spa: { code: 'es', label: 'Spanish', native: 'Español', priority: 75 },
  es: { code: 'es', label: 'Spanish', native: 'Español', priority: 75 },

  fra: { code: 'fr', label: 'French', native: 'Français', priority: 72 },
  fre: { code: 'fr', label: 'French', native: 'Français', priority: 72 },
  fr: { code: 'fr', label: 'French', native: 'Français', priority: 72 },

  por: { code: 'pt', label: 'Portuguese', native: 'Português', priority: 70 },
  pob: { code: 'pt', label: 'Portuguese (BR)', native: 'Português (BR)', priority: 70 },
  pt: { code: 'pt', label: 'Portuguese', native: 'Português', priority: 70 },

  deu: { code: 'de', label: 'German', native: 'Deutsch', priority: 68 },
  ger: { code: 'de', label: 'German', native: 'Deutsch', priority: 68 },
  de: { code: 'de', label: 'German', native: 'Deutsch', priority: 68 },

  ita: { code: 'it', label: 'Italian', native: 'Italiano', priority: 65 },
  it: { code: 'it', label: 'Italian', native: 'Italiano', priority: 65 },

  tur: { code: 'tr', label: 'Turkish', native: 'Türkçe', priority: 64 },
  tr: { code: 'tr', label: 'Turkish', native: 'Türkçe', priority: 64 },

  vie: { code: 'vi', label: 'Vietnamese', native: 'Tiếng Việt', priority: 62 },
  vi: { code: 'vi', label: 'Vietnamese', native: 'Tiếng Việt', priority: 62 },

  kor: { code: 'ko', label: 'Korean', native: '한국어', priority: 60 },
  ko: { code: 'ko', label: 'Korean', native: '한국어', priority: 60 },

  zho: { code: 'zh', label: 'Chinese', native: '中文', priority: 58 },
  chi: { code: 'zh', label: 'Chinese', native: '中文', priority: 58 },
  zh: { code: 'zh', label: 'Chinese', native: '中文', priority: 58 },

  rus: { code: 'ru', label: 'Russian', native: 'Русский', priority: 56 },
  ru: { code: 'ru', label: 'Russian', native: 'Русский', priority: 56 },

  tha: { code: 'th', label: 'Thai', native: 'ไทย', priority: 54 },
  th: { code: 'th', label: 'Thai', native: 'ไทย', priority: 54 },

  msa: { code: 'ms', label: 'Malay', native: 'Bahasa Melayu', priority: 52 },
  may: { code: 'ms', label: 'Malay', native: 'Bahasa Melayu', priority: 52 },
  ms: { code: 'ms', label: 'Malay', native: 'Bahasa Melayu', priority: 52 },

  urd: { code: 'ur', label: 'Urdu', native: 'اردو', priority: 50 },
  ur: { code: 'ur', label: 'Urdu', native: 'اردو', priority: 50 },

  pol: { code: 'pl', label: 'Polish', native: 'Polski', priority: 45 },
  fas: { code: 'fa', label: 'Persian', native: 'فارسی', priority: 44 },
  sin: { code: 'si', label: 'Sinhala', native: 'සිංහල', priority: 42 },
  tam: { code: 'ta', label: 'Tamil', native: 'தமிழ்', priority: 41 },
  tel: { code: 'te', label: 'Telugu', native: 'తెలుగు', priority: 40 },
  mal: { code: 'ml', label: 'Malayalam', native: 'മലയാളം', priority: 39 },
};

export function normalizeSubtitleLanguage(raw: string): LanguageMeta {
  const key = String(raw || '').trim().toLowerCase().replace(/[^a-z]/g, '');
  if (LANGUAGE_MAP[key]) return LANGUAGE_MAP[key];
  const short = key.slice(0, 2) || 'und';
  const pretty = raw.trim() ? raw.trim().toUpperCase().slice(0, 12) : 'Unknown';
  return { code: short, label: pretty, native: pretty, priority: 10 };
}

export function getSubtitleLanguagePriority(code: string): number {
  const meta = normalizeSubtitleLanguage(code);
  return meta.priority;
}

export function parseSeasonAndEpisode(
  rawTitle: string,
  episodeNumber = 1
): { baseTitle: string; season: number; episode: number } {
  const cleaned = String(rawTitle || '')
    .replace(/\[(?:Sub\s*Indo|Subtitle\s*Indonesia|Dub|Sub|Uncensored|TV|BD)\]/gi, ' ')
    .replace(/\((?:TV|Dub|Sub|Batch|Episode\s*\d+[^)]*)\)/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  let season = 1;
  let baseTitle = cleaned;

  const seasonPatterns: Array<{ re: RegExp; group: number }> = [
    { re: /\bSeason\s*0*(\d+)\b/i, group: 1 },
    { re: /\b(\d+)(?:nd|rd|th)\s+Season\b/i, group: 1 },
    { re: /\bS0*(\d+)\b(?!E\d)/i, group: 1 },
    { re: /\bPart\s*0*(\d+)\b/i, group: 1 },
  ];

  for (const { re, group } of seasonPatterns) {
    const m = baseTitle.match(re);
    if (m && m[group]) {
      const parsed = Number(m[group]);
      if (Number.isFinite(parsed) && parsed >= 1 && parsed <= 30) {
        season = parsed;
        baseTitle = baseTitle.replace(re, ' ').replace(/[:\-–—]\s*$/, '').replace(/\s+/g, ' ').trim();
        break;
      }
    }
  }

  // Handle Roman numerals at end (e.g. "Overlord II" -> Season 2)
  if (season === 1) {
    const romanMatch = baseTitle.match(/\s+(II|III|IV|V)$/i);
    if (romanMatch) {
      const map: Record<string, number> = { II: 2, III: 3, IV: 4, V: 5 };
      season = map[romanMatch[1].toUpperCase()] || 1;
      baseTitle = baseTitle.replace(/\s+(II|III|IV|V)$/i, '').trim();
    }
  }

  const safeEpisode = Math.max(1, Math.floor(Number(episodeNumber) || 1));
  return {
    baseTitle: baseTitle || cleaned || 'Anime',
    season,
    episode: safeEpisode,
  };
}

function parseTimestampToSeconds(raw: string): number | null {
  const clean = String(raw || '').trim().replace(',', '.');
  const parts = clean.split(':');
  if (parts.length < 2 || parts.length > 3) return null;
  let hours = 0;
  let mins = 0;
  let secs = 0;
  if (parts.length === 3) {
    hours = Number(parts[0]);
    mins = Number(parts[1]);
    secs = Number(parts[2]);
  } else {
    mins = Number(parts[0]);
    secs = Number(parts[1]);
  }
  if (!Number.isFinite(hours) || !Number.isFinite(mins) || !Number.isFinite(secs)) {
    return null;
  }
  return Math.max(0, hours * 3600 + mins * 60 + secs);
}

function cleanSubtitleText(raw: string): string {
  return String(raw || '')
    .replace(/\{\\[^}]*\}/g, '') // ASS override tags like {\an8} {\pos(x,y)}
    .replace(/<[^>]+>/g, '') // HTML tags like <i>, <b>, <font color="...">
    .replace(/\\N|\\n/g, '\n')
    .replace(/\\h/g, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&nbsp;/gi, ' ')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .join('\n')
    .trim();
}

export function parseAssSubtitles(raw: string): SubtitleCue[] {
  const lines = String(raw || '').replace(/^\uFEFF/, '').split(/\r?\n/);
  const cues: SubtitleCue[] = [];
  let textFieldIndex = 9;
  let startFieldIndex = 1;
  let endFieldIndex = 2;

  for (const line of lines) {
    const trimmed = line.trim();
    if (/^Format:/i.test(trimmed)) {
      const cols = trimmed
        .slice(7)
        .split(',')
        .map((c) => c.trim().toLowerCase());
      const sIdx = cols.indexOf('start');
      const eIdx = cols.indexOf('end');
      const tIdx = cols.indexOf('text');
      if (sIdx >= 0) startFieldIndex = sIdx;
      if (eIdx >= 0) endFieldIndex = eIdx;
      if (tIdx >= 0) textFieldIndex = tIdx;
      continue;
    }

    if (!/^Dialogue:/i.test(trimmed)) continue;
    const payload = trimmed.slice(9).trim();
    // Split up to textFieldIndex commas so commas inside dialogue text stay intact
    const fields: string[] = [];
    let cursor = 0;
    for (let i = 0; i < textFieldIndex; i++) {
      const nextComma = payload.indexOf(',', cursor);
      if (nextComma === -1) break;
      fields.push(payload.slice(cursor, nextComma).trim());
      cursor = nextComma + 1;
    }
    fields.push(payload.slice(cursor));

    if (fields.length <= Math.max(startFieldIndex, endFieldIndex, textFieldIndex)) continue;
    const start = parseTimestampToSeconds(fields[startFieldIndex]);
    const end = parseTimestampToSeconds(fields[endFieldIndex]);
    const text = cleanSubtitleText(fields[textFieldIndex]);
    if (start !== null && end !== null && end > start && text) {
      cues.push({ start, end, text });
    }
  }

  return cues.sort((a, b) => a.start - b.start);
}

export function parseSrtOrVttSubtitles(raw: string): SubtitleCue[] {
  const normalized = String(raw || '')
    .replace(/^\uFEFF/, '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n');

  if (/^\[Script Info\]/im.test(normalized) || /^Dialogue:/im.test(normalized)) {
    return parseAssSubtitles(normalized);
  }

  const blocks = normalized.split(/\n{2,}/);
  const cues: SubtitleCue[] = [];

  for (const block of blocks) {
    const lines = block
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l.length > 0);
    if (lines.length === 0) continue;
    if (/^WEBVTT/i.test(lines[0]) || /^NOTE\b/i.test(lines[0]) || /^STYLE\b/i.test(lines[0])) {
      continue;
    }

    let timeLineIdx = -1;
    for (let i = 0; i < Math.min(3, lines.length); i++) {
      if (lines[i].includes('-->')) {
        timeLineIdx = i;
        break;
      }
    }
    if (timeLineIdx === -1) continue;

    const timeLine = lines[timeLineIdx];
    const [rawStart, rawEndRest] = timeLine.split('-->');
    if (!rawStart || !rawEndRest) continue;
    const rawEnd = rawEndRest.trim().split(/\s+/)[0];

    const start = parseTimestampToSeconds(rawStart);
    const end = parseTimestampToSeconds(rawEnd);
    if (start === null || end === null || end <= start) continue;

    const text = cleanSubtitleText(lines.slice(timeLineIdx + 1).join('\n'));
    if (!text) continue;
    cues.push({ start, end, text });
  }

  return cues.sort((a, b) => a.start - b.start);
}

export function findActiveSubtitleCues(
  cues: SubtitleCue[],
  currentTimeSeconds: number,
  offsetSeconds = 0
): SubtitleCue[] {
  if (!Array.isArray(cues) || cues.length === 0) return [];
  // Positive offset delays subtitles (+0.5s means cues appear 0.5s later, so effective lookup time is currentTime - offset)
  const effectiveTime = currentTimeSeconds - offsetSeconds;
  if (!Number.isFinite(effectiveTime) || effectiveTime < 0) return [];

  const active: SubtitleCue[] = [];
  for (let i = 0; i < cues.length; i++) {
    const c = cues[i];
    if (c.start > effectiveTime) break;
    if (effectiveTime >= c.start && effectiveTime <= c.end) {
      active.push(c);
    }
  }
  return active;
}

function formatSrtTimestamp(seconds: number): string {
  const safe = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
  const totalMs = Math.round(safe * 1000);
  const hrs = Math.floor(totalMs / 3600000);
  const mins = Math.floor((totalMs % 3600000) / 60000);
  const secs = Math.floor((totalMs % 60000) / 1000);
  const ms = totalMs % 1000;
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')},${String(ms).padStart(3, '0')}`;
}

export function serializeCuesToSrt(cues: SubtitleCue[], offsetSeconds = 0): string {
  return cues
    .map((cue, idx) => {
      const start = Math.max(0, cue.start + offsetSeconds);
      const end = Math.max(start + 0.1, cue.end + offsetSeconds);
      return `${idx + 1}\n${formatSrtTimestamp(start)} --> ${formatSrtTimestamp(end)}\n${cue.text}`;
    })
    .join('\n\n');
}

function formatVttTimestamp(seconds: number): string {
  const safe = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
  const totalMs = Math.round(safe * 1000);
  const hrs = Math.floor(totalMs / 3600000);
  const mins = Math.floor((totalMs % 3600000) / 60000);
  const secs = Math.floor((totalMs % 60000) / 1000);
  const ms = totalMs % 1000;
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(ms).padStart(3, '0')}`;
}

export function serializeCuesToVtt(cues: SubtitleCue[], offsetSeconds = 0): string {
  const body = cues
    .map((cue) => {
      const start = Math.max(0, cue.start + offsetSeconds);
      const end = Math.max(start + 0.1, cue.end + offsetSeconds);
      return `${formatVttTimestamp(start)} --> ${formatVttTimestamp(end)}\n${cue.text}`;
    })
    .join('\n\n');
  return `WEBVTT\n\n${body}\n`;
}

export function loadSubtitlePrefs(storage?: Storage): SubtitleStylePrefs {
  const store = storage || (typeof window !== 'undefined' ? window.localStorage : null);
  if (!store) return { ...DEFAULT_SUBTITLE_PREFS };
  try {
    const raw = store.getItem(SUB_PREFS_KEY);
    if (!raw) return { ...DEFAULT_SUBTITLE_PREFS };
    const parsed = JSON.parse(raw);
    return {
      preferredLang: typeof parsed?.preferredLang === 'string' ? parsed.preferredLang : '',
      fontSize: ['sm', 'md', 'lg', 'xl'].includes(parsed?.fontSize) ? parsed.fontSize : 'md',
      textColor: ['white', 'yellow', 'cyan'].includes(parsed?.textColor) ? parsed.textColor : 'white',
      bgOpacity: ['none', 'soft', 'solid'].includes(parsed?.bgOpacity) ? parsed.bgOpacity : 'soft',
      verticalPosition: ['bottom', 'raised'].includes(parsed?.verticalPosition)
        ? parsed.verticalPosition
        : 'bottom',
    };
  } catch {
    return { ...DEFAULT_SUBTITLE_PREFS };
  }
}

export function saveSubtitlePrefs(prefs: SubtitleStylePrefs, storage?: Storage): void {
  const store = storage || (typeof window !== 'undefined' ? window.localStorage : null);
  if (!store) return;
  try {
    store.setItem(SUB_PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // ignore storage quota errors
  }
}

export function getCachedSubtitleCues(cacheKey: string, storage?: Storage): SubtitleCue[] | null {
  const store = storage || (typeof window !== 'undefined' ? window.localStorage : null);
  if (!store || !cacheKey) return null;
  try {
    const raw = store.getItem(`${SUB_CACHE_PREFIX}${cacheKey}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed?.cues) && parsed.cues.length > 0) {
      return parsed.cues as SubtitleCue[];
    }
  } catch {
    // ignore cache read error
  }
  return null;
}

export function saveCachedSubtitleCues(
  cacheKey: string,
  cues: SubtitleCue[],
  storage?: Storage
): void {
  const store = storage || (typeof window !== 'undefined' ? window.localStorage : null);
  if (!store || !cacheKey || !Array.isArray(cues) || cues.length === 0) return;
  try {
    // Prune oldest cached subtitle entries if over cap
    const keys: Array<{ key: string; ts: number }> = [];
    for (let i = 0; i < store.length; i++) {
      const k = store.key(i);
      if (k && k.startsWith(SUB_CACHE_PREFIX)) {
        try {
          const v = JSON.parse(store.getItem(k) || '{}');
          keys.push({ key: k, ts: Number(v.savedAtMs) || 0 });
        } catch {
          keys.push({ key: k, ts: 0 });
        }
      }
    }
    if (keys.length >= MAX_LOCAL_CACHE_ENTRIES) {
      keys.sort((a, b) => a.ts - b.ts);
      for (const old of keys.slice(0, keys.length - MAX_LOCAL_CACHE_ENTRIES + 1)) {
        store.removeItem(old.key);
      }
    }
    store.setItem(
      `${SUB_CACHE_PREFIX}${cacheKey}`,
      JSON.stringify({ savedAtMs: Date.now(), cues })
    );
  } catch {
    // ignore quota errors
  }
}
