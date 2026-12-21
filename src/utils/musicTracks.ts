export type MusicTrackKind = 'OP' | 'ED';

export interface MusicTrackItem {
  id: string;
  kind: MusicTrackKind;
  index: number;
  rawLabel: string;
  title: string;
  artist: string;
  previewUrl?: string;
  artworkUrl?: string;
  durationSec?: number;
  externalUrl?: string;
  source?: 'jikan' | 'itunes' | 'curated';
}

export interface AnimeMusicResponse {
  openings: string[];
  endings: string[];
  tracks: MusicTrackItem[];
}

export interface ParsedThemeText {
  title: string;
  artist: string;
  searchQuery: string;
}

const EPISODE_SUFFIX_RE = /\s*\((?:eps?\.?|episodes?)\s*[^)]*\)\s*$/i;
const LEADING_INDEX_RE = /^\s*(?:\d+\s*:\s*|#?\d+\s*[.)\-:]\s*)/;

export function parseJikanThemeText(raw: string): ParsedThemeText {
  const cleaned = String(raw || '').trim().replace(LEADING_INDEX_RE, '').replace(EPISODE_SUFFIX_RE, '').trim();
  if (!cleaned) {
    return { title: '', artist: '', searchQuery: '' };
  }

  // Matches: "Kaikai Kitan" by Eve
  const quotedMatch = cleaned.match(/^["“”'‘’]([^"“”'‘’]+)["“”'‘’]\s*(?:by|-|–|—)\s*(.+)$/i);
  if (quotedMatch) {
    const title = quotedMatch[1].trim();
    const artist = quotedMatch[2].replace(/\s*\([^)]*ver\.?[^)]*\)\s*$/i, '').trim();
    return {
      title,
      artist,
      searchQuery: `${title} ${artist}`.trim(),
    };
  }

  const byMatch = cleaned.match(/^(.+?)\s+by\s+(.+)$/i);
  if (byMatch) {
    const title = byMatch[1].replace(/^["“”]+|["“”]+$/g, '').trim();
    const artist = byMatch[2].replace(/\s*\([^)]*ver\.?[^)]*\)\s*$/i, '').trim();
    return {
      title,
      artist,
      searchQuery: `${title} ${artist}`.trim(),
    };
  }

  return {
    title: cleaned.replace(/^["“”]+|["“”]+$/g, '').trim(),
    artist: '',
    searchQuery: cleaned.replace(/["“”]/g, '').trim(),
  };
}

export function isSafeAudioPreviewUrl(url: unknown): url is string {
  if (typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed || trimmed.length > 2048) return false;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return false;
    return /(?:apple\.com|mzstatic\.com|animethemes\.moe|audio)/i.test(parsed.hostname) || /\.(?:m4a|mp3|ogg|webm)(\?|$)/i.test(parsed.pathname);
  } catch {
    return false;
  }
}

export function normalizeMusicText(value: string): string {
  return String(value || '')
    .toLowerCase()
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export interface ItunesSongCandidate {
  trackName?: string;
  artistName?: string;
  previewUrl?: string;
  artworkUrl100?: string;
  trackTimeMillis?: number;
  trackViewUrl?: string;
}

export function scoreItunesTrackMatch(
  targetTitle: string,
  targetArtist: string,
  candidate: ItunesSongCandidate
): number {
  const cTitle = normalizeMusicText(candidate.trackName || '');
  const cArtist = normalizeMusicText(candidate.artistName || '');
  const tTitle = normalizeMusicText(targetTitle);
  const tArtist = normalizeMusicText(targetArtist);
  if (!cTitle || !isSafeAudioPreviewUrl(candidate.previewUrl)) return 0;

  let score = 0;
  if (tTitle && cTitle === tTitle) score += 70;
  else if (tTitle && (cTitle.includes(tTitle) || tTitle.includes(cTitle))) score += 48;
  else if (tTitle) {
    const tWords = tTitle.split(' ').filter((w) => w.length >= 2);
    const hits = tWords.filter((w) => cTitle.includes(w)).length;
    if (tWords.length > 0) score += Math.round((hits / tWords.length) * 40);
  }

  if (tArtist && cArtist) {
    if (cArtist === tArtist || cArtist.includes(tArtist) || tArtist.includes(cArtist)) {
      score += 30;
    } else {
      const aWords = tArtist.split(' ').filter((w) => w.length >= 2);
      const hits = aWords.filter((w) => cArtist.includes(w)).length;
      if (aWords.length > 0) score += Math.round((hits / aWords.length) * 22);
    }
  }

  // Slight penalty for karaoke / cover / instrumental versions
  const rawName = String(candidate.trackName || '').toLowerCase();
  if (/karaoke|8-bit|music box|lullaby|piano cover|tribute/i.test(rawName)) {
    score -= 28;
  }

  return Math.max(0, score);
}

export function buildYoutubeMusicSearchUrl(animeTitle: string, trackTitle: string, artist: string): string {
  const q = [trackTitle, artist, animeTitle, 'anime theme'].filter(Boolean).join(' ').trim();
  return `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}`;
}

export function formatTrackTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const total = Math.floor(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export function buildTracksFromLegacyLists(
  animeTitle: string,
  openings: string[],
  endings: string[]
): MusicTrackItem[] {
  const build = (list: string[], kind: MusicTrackKind): MusicTrackItem[] =>
    list.map((raw, idx) => {
      const parsed = parseJikanThemeText(raw);
      return {
        id: `${kind.toLowerCase()}-${idx + 1}-${normalizeMusicText(parsed.title || raw).slice(0, 24) || idx}`,
        kind,
        index: idx + 1,
        rawLabel: raw,
        title: parsed.title || raw,
        artist: parsed.artist || 'Official OST',
        externalUrl: buildYoutubeMusicSearchUrl(animeTitle, parsed.title || raw, parsed.artist),
        source: 'jikan',
      };
    });
  return [...build(openings, 'OP'), ...build(endings, 'ED')];
}
