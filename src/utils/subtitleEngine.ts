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
const SUB_SYNC_MAP_KEY = 'soraka_subtitle_sync_map_v1';
const SUB_CACHE_PREFIX = 'soraka_sub_cache_v2::';
const MAX_LOCAL_CACHE_ENTRIES = 16;
const MAX_SYNC_MAP_ENTRIES = 60;

export interface SubtitleSyncSetting {
  offsetSec: number;
  speedFactor: number; // 1.0 normal, e.g. 23.976/25 ≈ 0.95904, 25/23.976 ≈ 1.04271
  updatedAtMs: number;
}

export const SUBTITLE_FPS_PRESETS: ReadonlyArray<{
  id: string;
  label: string;
  labelBn: string;
  speedFactor: number;
}> = [
  { id: '1.0', label: '1.00× (Normal)', labelBn: '1.00× (স্বাভাবিক)', speedFactor: 1.0 },
  { id: '25-to-23976', label: '25 → 23.976 fps', labelBn: '25 → 23.976 fps (ধীরে)', speedFactor: 23.976 / 25 },
  { id: '23976-to-25', label: '23.976 → 25 fps', labelBn: '23.976 → 25 fps (দ্রুত)', speedFactor: 25 / 23.976 },
  { id: '24-to-23976', label: '24 → 23.976 fps', labelBn: '24 → 23.976 fps', speedFactor: 23.976 / 24 },
  { id: '23976-to-24', label: '23.976 → 24 fps', labelBn: '23.976 → 24 fps', speedFactor: 24 / 23.976 },
] as const;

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

const ASS_NON_DIALOGUE_STYLE_RE =
  /\b(sign|signs|karaoke|kara|kfx|romaji|kanji|credit|credits|title|note|notes|typeset|ts|logo|watermark|sfx|banner|caption_bg|screen|overlay|op|ed|opening|ending|lyric|lyrics|song|songs|eyecatch|next\s*ep|preview_bg|box|border|mask)\b/i;

const ASS_VECTOR_DRAWING_RE = /\{\\p[1-9][^}]*\}[\s\S]*?(?:\{\\p0[^}]*\}|$)/gi;
const RAW_VECTOR_PATH_RE = /^\s*m\s+-?\d+(?:\.\d+)?\s+-?\d+(?:\.\d+)?(?:\s+[lbcs]\s+-?\d+(?:\.\d+)?(?:\s+-?\d+(?:\.\d+)?)+)+\s*$/i;

function isVectorGarbageText(text: string): boolean {
  const t = text.trim();
  if (!t) return true;
  if (RAW_VECTOR_PATH_RE.test(t)) return true;
  if (/^m\s+-?\d+\s+-?\d+\s+[lb]/i.test(t) && t.length > 18) return true;
  return false;
}

/**
 * Cleans parsed subtitle cues to prevent rapid flashing / garbage sign spam:
 * - Drops vector drawing commands and zero-duration glitches
 * - Merges consecutive identical text cues (common in ASS fade/shake typesetting)
 * - Deduplicates identical overlapping cues at the same timestamp
 * - Filters extreme micro-cues (< 0.15s) that flicker faster than human vision
 */
export function sanitizeSubtitleCues(rawCues: SubtitleCue[]): SubtitleCue[] {
  if (!Array.isArray(rawCues) || rawCues.length === 0) return [];
  const valid = rawCues
    .filter(
      (c) =>
        Number.isFinite(c?.start) &&
        Number.isFinite(c?.end) &&
        c.start >= 0 &&
        c.end > c.start &&
        typeof c.text === 'string' &&
        !isVectorGarbageText(c.text)
    )
    .map((c) => ({
      start: Math.max(0, c.start),
      end: Math.min(c.end, c.start + 25), // cap runaway 5-min stuck credits/watermarks
      text: c.text.trim(),
    }))
    .filter((c) => c.text.length > 0 && c.end - c.start >= 0.15)
    .sort((a, b) => a.start - b.start || a.end - b.end);

  if (valid.length === 0) return [];

  const merged: SubtitleCue[] = [];
  for (const cue of valid) {
    const normText = cue.text.replace(/\s+/g, ' ').trim().toLowerCase();
    // Deduplicate against recent identical cues (frame-by-frame ASS fade/move copies)
    let foundMatch = false;
    for (let i = merged.length - 1; i >= Math.max(0, merged.length - 4); i -= 1) {
      const prev = merged[i];
      const prevNorm = prev.text.replace(/\s+/g, ' ').trim().toLowerCase();
      if (prevNorm === normText && cue.start <= prev.end + 0.35) {
        if (cue.end > prev.end) {
          prev.end = cue.end;
        }
        foundMatch = true;
        break;
      }
    }
    if (!foundMatch) {
      merged.push({ ...cue });
    }
  }

  return merged;
}

export function parseAssSubtitles(raw: string): SubtitleCue[] {
  const lines = String(raw || '').replace(/^\uFEFF/, '').split(/\r?\n/);
  const dialogueCues: SubtitleCue[] = [];
  const fallbackAllCues: SubtitleCue[] = [];
  let textFieldIndex = 9;
  let startFieldIndex = 1;
  let endFieldIndex = 2;
  let styleFieldIndex = 3;
  let effectFieldIndex = 8;

  for (const line of lines) {
    const trimmed = line.trim();
    if (/^Format:/i.test(trimmed)) {
      const cols = trimmed
        .slice(7)
        .split(',')
        .map((c) => c.trim().toLowerCase());
      const sIdx = cols.indexOf('start');
      const eIdx = cols.indexOf('end');
      const stIdx = cols.indexOf('style');
      const efIdx = cols.indexOf('effect');
      const tIdx = cols.indexOf('text');
      if (sIdx >= 0) startFieldIndex = sIdx;
      if (eIdx >= 0) endFieldIndex = eIdx;
      if (stIdx >= 0) styleFieldIndex = stIdx;
      if (efIdx >= 0) effectFieldIndex = efIdx;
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
    const styleName = fields[styleFieldIndex] || '';
    const effectName = fields[effectFieldIndex] || '';
    const rawTextField = String(fields[textFieldIndex] || '').replace(ASS_VECTOR_DRAWING_RE, '');
    const text = cleanSubtitleText(rawTextField);
    if (start === null || end === null || end <= start || !text || isVectorGarbageText(text)) {
      continue;
    }

    const cue: SubtitleCue = { start, end, text };
    fallbackAllCues.push(cue);

    const isNonDialogue =
      ASS_NON_DIALOGUE_STYLE_RE.test(styleName) ||
      /\b(karaoke|fx|scroll|banner)\b/i.test(effectName) ||
      /\{\\k[fo]?\d+/i.test(rawTextField); // karaoke syllable timing tags
    if (!isNonDialogue) {
      dialogueCues.push(cue);
    }
  }

  // Prefer filtered dialogue cues unless the entire file used custom style names matching the blocklist
  const chosen =
    dialogueCues.length >= 10 || dialogueCues.length >= Math.floor(fallbackAllCues.length * 0.4)
      ? dialogueCues
      : fallbackAllCues;

  return sanitizeSubtitleCues(chosen);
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

  return sanitizeSubtitleCues(cues);
}

export function findActiveSubtitleCues(
  cues: SubtitleCue[],
  currentTimeSeconds: number,
  offsetSeconds = 0,
  speedFactor = 1.0,
  maxLines = 2
): SubtitleCue[] {
  if (!Array.isArray(cues) || cues.length === 0) return [];
  const safeSpeed = Number.isFinite(speedFactor) && speedFactor > 0.5 && speedFactor < 2.0 ? speedFactor : 1.0;
  // Positive offset delays subtitles (+0.5s means cues appear 0.5s later -> lookup at currentTime - offset).
  // Dividing by safeSpeed aligns cues when subtitle FPS differs from video FPS (e.g. 25fps subs on 23.976fps video).
  const effectiveTime = (currentTimeSeconds - offsetSeconds) / safeSpeed;
  if (!Number.isFinite(effectiveTime) || effectiveTime < 0) return [];

  const active: SubtitleCue[] = [];
  const seenText = new Set<string>();
  for (let i = 0; i < cues.length; i++) {
    const c = cues[i];
    if (c.start > effectiveTime) break;
    if (effectiveTime >= c.start && effectiveTime <= c.end) {
      const norm = c.text.replace(/\s+/g, ' ').trim().toLowerCase();
      if (!seenText.has(norm)) {
        seenText.add(norm);
        active.push(c);
      }
    }
  }
  if (maxLines > 0 && active.length > maxLines) {
    // Keep the most recent cues so screen never floods with overlapping signs
    return active.slice(-maxLines);
  }
  return active;
}

export interface SubtitleSyncDiagnostic {
  status: 'ok' | 'fps_mismatch' | 'cut_mismatch' | 'sparse_signs_only';
  suggestedSpeedFactor?: number;
  message?: string;
  cueSpanSec: number;
  cueCount: number;
}

export function diagnoseSubtitleSync(
  cues: SubtitleCue[],
  videoDurationSec: number
): SubtitleSyncDiagnostic {
  if (!Array.isArray(cues) || cues.length === 0) {
    return { status: 'ok', cueSpanSec: 0, cueCount: 0 };
  }
  const cueSpanSec = Math.max(...cues.map((c) => c.end));
  if (cues.length <= 22 && videoDurationSec >= 300) {
    return {
      status: 'sparse_signs_only',
      cueSpanSec,
      cueCount: cues.length,
      message: 'This subtitle file looks like signs/forced-only (very few lines). Try picking another track.',
    };
  }
  if (videoDurationSec >= 180 && cueSpanSec >= 180) {
    const ratio = videoDurationSec / cueSpanSec;
    // Detect classic 25fps <-> 23.976fps PAL/NTSC drift (~4.27%)
    if (Math.abs(ratio - 23.976 / 25) < 0.015) {
      return {
        status: 'fps_mismatch',
        suggestedSpeedFactor: 23.976 / 25,
        cueSpanSec,
        cueCount: cues.length,
        message: 'Detected 25 → 23.976 fps speed drift. Tap Auto-Fit FPS to resync voice and text.',
      };
    }
    if (Math.abs(ratio - 25 / 23.976) < 0.015) {
      return {
        status: 'fps_mismatch',
        suggestedSpeedFactor: 25 / 23.976,
        cueSpanSec,
        cueCount: cues.length,
        message: 'Detected 23.976 → 25 fps speed drift. Tap Auto-Fit FPS to resync voice and text.',
      };
    }
    // Major cut mismatch (> 12% duration difference between video and subtitle file)
    if (ratio < 0.88 || ratio > 1.14) {
      return {
        status: 'cut_mismatch',
        cueSpanSec,
        cueCount: cues.length,
        message: 'Subtitle length differs significantly from this video cut (TV vs Blu-ray/OVA). Try another track.',
      };
    }
  }
  return { status: 'ok', cueSpanSec, cueCount: cues.length };
}

export function scoreSubtitleTrackForStreaming(track: {
  title?: string;
  fileName?: string;
  releaseGroup?: string;
  isBestMatch?: boolean;
}): number {
  const blob = `${track.fileName || ''} ${track.title || ''} ${track.releaseGroup || ''}`.toLowerCase();
  let score = track.isBestMatch ? 30 : 0;
  // Boost common streaming-synced anime release cuts
  if (/\b(web[-_. ]?dl|web[-_. ]?rip|web|crunchyroll|cr|subsplease|erai[-_. ]?raws|nf|netflix|hidive|amzn|dsnp)\b/.test(blob)) {
    score += 22;
  }
  if (/\b(1080p|720p|hevc|x264|x265)\b/.test(blob)) {
    score += 6;
  }
  // Penalize signs-only, forced, commentary, or hearing-impaired/SDH tracks that break dialogue flow
  if (/\b(forced|signs?\s*(?:only|&|and)\s*songs?|songs?\s*only|signs?\s*only|commentary|trailer|preview|sample)\b/.test(blob)) {
    score -= 45;
  }
  if (/\b(sdh|hi|hearing[\s_-]?impaired)\b/.test(blob)) {
    score -= 8;
  }
  return score;
}

export function loadSubtitleSyncSetting(seriesKey: string, storage?: Storage): SubtitleSyncSetting {
  const store = storage || (typeof window !== 'undefined' ? window.localStorage : null);
  const fallback: SubtitleSyncSetting = { offsetSec: 0, speedFactor: 1.0, updatedAtMs: 0 };
  if (!store || !seriesKey) return fallback;
  try {
    const raw = store.getItem(SUB_SYNC_MAP_KEY);
    if (!raw) return fallback;
    const map = JSON.parse(raw);
    const entry = map?.[seriesKey];
    if (!entry) return fallback;
    const offsetSec = Number.isFinite(entry.offsetSec)
      ? Math.max(-180, Math.min(180, Math.round(entry.offsetSec * 10) / 10))
      : 0;
    const speedFactor =
      Number.isFinite(entry.speedFactor) && entry.speedFactor > 0.5 && entry.speedFactor < 2.0
        ? entry.speedFactor
        : 1.0;
    return { offsetSec, speedFactor, updatedAtMs: Number(entry.updatedAtMs) || 0 };
  } catch {
    return fallback;
  }
}

export function saveSubtitleSyncSetting(
  seriesKey: string,
  offsetSec: number,
  speedFactor = 1.0,
  storage?: Storage
): void {
  const store = storage || (typeof window !== 'undefined' ? window.localStorage : null);
  if (!store || !seriesKey) return;
  try {
    const raw = store.getItem(SUB_SYNC_MAP_KEY);
    const map: Record<string, SubtitleSyncSetting> = raw ? JSON.parse(raw) || {} : {};
    const safeOffset = Math.max(-180, Math.min(180, Math.round((Number(offsetSec) || 0) * 10) / 10));
    const safeSpeed =
      Number.isFinite(speedFactor) && speedFactor > 0.5 && speedFactor < 2.0 ? speedFactor : 1.0;
    if (safeOffset === 0 && Math.abs(safeSpeed - 1.0) < 0.001) {
      delete map[seriesKey];
    } else {
      map[seriesKey] = {
        offsetSec: safeOffset,
        speedFactor: safeSpeed,
        updatedAtMs: Date.now(),
      };
    }
    const keys = Object.keys(map);
    if (keys.length > MAX_SYNC_MAP_ENTRIES) {
      keys
        .sort((a, b) => (map[a]?.updatedAtMs || 0) - (map[b]?.updatedAtMs || 0))
        .slice(0, keys.length - MAX_SYNC_MAP_ENTRIES)
        .forEach((k) => delete map[k]);
    }
    store.setItem(SUB_SYNC_MAP_KEY, JSON.stringify(map));
  } catch {
    // ignore storage errors
  }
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

export function serializeCuesToSrt(
  cues: SubtitleCue[],
  offsetSeconds = 0,
  speedFactor = 1.0
): string {
  const safeSpeed = Number.isFinite(speedFactor) && speedFactor > 0.5 && speedFactor < 2.0 ? speedFactor : 1.0;
  return cues
    .map((cue, idx) => {
      const start = Math.max(0, cue.start * safeSpeed + offsetSeconds);
      const end = Math.max(start + 0.1, cue.end * safeSpeed + offsetSeconds);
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

export function serializeCuesToVtt(
  cues: SubtitleCue[],
  offsetSeconds = 0,
  speedFactor = 1.0
): string {
  const safeSpeed = Number.isFinite(speedFactor) && speedFactor > 0.5 && speedFactor < 2.0 ? speedFactor : 1.0;
  const body = cues
    .map((cue) => {
      const start = Math.max(0, cue.start * safeSpeed + offsetSeconds);
      const end = Math.max(start + 0.1, cue.end * safeSpeed + offsetSeconds);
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
