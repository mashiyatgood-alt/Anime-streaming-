import crypto from 'crypto';
import zlib from 'zlib';
import { isAllowedProxyTarget } from './mangaMapper.ts';
import { buildProgressiveTitleQueries, scoreTitleMatch } from './sankaMapper.ts';
import {
  getSubtitleLanguagePriority,
  normalizeSubtitleLanguage,
  parseSeasonAndEpisode,
  parseSrtOrVttSubtitles,
  scoreSubtitleTrackForStreaming,
  type OnlineSubtitleTrack,
  type SubtitleCue,
} from './subtitleEngine.ts';
import {
  isValidTranslateLangCode,
  normalizeTranslateLangCode,
  splitTranslatedChunk,
} from './translateLanguages.ts';

interface ResolvedImdbMeta {
  imdbId: string;
  name: string;
  kind: 'series' | 'movie';
  kitsuId?: string;
}

interface SearchSubtitlesResult {
  tracks: OnlineSubtitleTrack[];
  availableLanguages: Array<{ code: string; label: string; native: string; count: number }>;
  imdbId: string | null;
  resolvedTitle: string;
  season: number;
  episode: number;
  sourcesQueried: string[];
}

const imdbResolveCache = new Map<string, { value: ResolvedImdbMeta | null; expiresAtMs: number }>();
const subtitleSearchCache = new Map<string, { value: SearchSubtitlesResult; expiresAtMs: number }>();
const subtitleFetchCache = new Map<
  string,
  { cues: SubtitleCue[]; format: 'srt' | 'vtt' | 'ass'; expiresAtMs: number }
>();
const subtitleTranslateCache = new Map<string, { cues: SubtitleCue[]; expiresAtMs: number }>();

async function fetchJsonSafe(url: string, timeoutMs = 4500): Promise<any | null> {
  try {
    const res = await fetch(url, {
      headers: {
        Accept: 'application/json',
        'User-Agent': 'soraka-tv/1.6 SubtitleEngine',
      },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

export async function resolveImdbMetaForTitle(
  rawTitle: string,
  mediaType = 'Anime'
): Promise<ResolvedImdbMeta | null> {
  const cleaned = String(rawTitle || '').trim();
  if (cleaned.length < 2) return null;

  const preferMovie = mediaType.toLowerCase() === 'movie';
  const cacheKey = `${preferMovie ? 'movie' : 'series'}:${cleaned.toLowerCase()}`;
  const cached = imdbResolveCache.get(cacheKey);
  if (cached && Date.now() < cached.expiresAtMs) {
    return cached.value;
  }

  const queries = buildProgressiveTitleQueries(cleaned).slice(0, 3);
  if (queries.length === 0) queries.push(cleaned);

  interface Candidate extends ResolvedImdbMeta {
    score: number;
  }
  const candidates: Candidate[] = [];

  for (const q of queries) {
    const enc = encodeURIComponent(q);
    const [kitsuJson, cinemetaSeriesJson, cinemetaMovieJson] = await Promise.all([
      fetchJsonSafe(
        `https://anime-kitsu.strem.fun/catalog/anime/kitsu-anime-list/search=${enc}.json`,
        4200
      ),
      fetchJsonSafe(`https://v3-cinemeta.strem.io/catalog/series/top/search=${enc}.json`, 4200),
      fetchJsonSafe(`https://v3-cinemeta.strem.io/catalog/movie/top/search=${enc}.json`, 4200),
    ]);

    const kitsuMetas: any[] = Array.isArray(kitsuJson?.metas) ? kitsuJson.metas : [];
    for (const m of kitsuMetas.slice(0, 8)) {
      const imdb = String(m?.imdb_id || '').trim();
      const name = String(m?.name || '').trim();
      if (!/^tt\d+$/i.test(imdb) || !name) continue;
      const isMovie = String(m?.type || '').toLowerCase() === 'movie' || /\bmovie\b|\b0\b/i.test(name);
      const baseScore = Math.max(scoreTitleMatch(cleaned, name), scoreTitleMatch(q, name));
      // Slight boost for Kitsu anime index on Romaji/anime titles
      candidates.push({
        imdbId: imdb,
        name,
        kind: isMovie && preferMovie ? 'movie' : 'series',
        kitsuId: typeof m?.id === 'string' ? m.id : undefined,
        score: baseScore + 6,
      });
    }

    const seriesMetas: any[] = Array.isArray(cinemetaSeriesJson?.metas) ? cinemetaSeriesJson.metas : [];
    for (const m of seriesMetas.slice(0, 8)) {
      const imdb = String(m?.id || '').trim();
      const name = String(m?.name || '').trim();
      if (!/^tt\d+$/i.test(imdb) || !name) continue;
      if (/\breaction\b|\bblind wave\b|\breview\b/i.test(name)) continue;
      const baseScore = Math.max(scoreTitleMatch(cleaned, name), scoreTitleMatch(q, name));
      candidates.push({
        imdbId: imdb,
        name,
        kind: 'series',
        score: baseScore + (preferMovie ? 0 : 4),
      });
    }

    const movieMetas: any[] = Array.isArray(cinemetaMovieJson?.metas) ? cinemetaMovieJson.metas : [];
    for (const m of movieMetas.slice(0, 8)) {
      const imdb = String(m?.id || '').trim();
      const name = String(m?.name || '').trim();
      if (!/^tt\d+$/i.test(imdb) || !name) continue;
      if (/\breaction\b|\bblind wave\b|\breview\b/i.test(name)) continue;
      const baseScore = Math.max(scoreTitleMatch(cleaned, name), scoreTitleMatch(q, name));
      candidates.push({
        imdbId: imdb,
        name,
        kind: 'movie',
        score: baseScore + (preferMovie ? 8 : -8),
      });
    }

    if (candidates.some((c) => c.score >= 88)) break;
  }

  candidates.sort((a, b) => b.score - a.score);
  const best = candidates[0] && candidates[0].score >= 42 ? candidates[0] : null;
  const value: ResolvedImdbMeta | null = best
    ? { imdbId: best.imdbId, name: best.name, kind: best.kind, kitsuId: best.kitsuId }
    : null;

  if (imdbResolveCache.size > 400) imdbResolveCache.clear();
  imdbResolveCache.set(cacheKey, { value, expiresAtMs: Date.now() + 6 * 60 * 60 * 1000 });
  return value;
}

async function fetchOpenSubtitlesStremio(
  imdbId: string,
  kind: 'series' | 'movie',
  season: number,
  episode: number,
  displayTitle: string
): Promise<OnlineSubtitleTrack[]> {
  const pathTarget =
    kind === 'movie'
      ? `movie/${encodeURIComponent(imdbId)}.json`
      : `series/${encodeURIComponent(imdbId)}:${season}:${episode}.json`;
  const url = `https://opensubtitles-v3.strem.io/subtitles/${pathTarget}`;
  const data = await fetchJsonSafe(url, 5500);
  const rows: any[] = Array.isArray(data?.subtitles) ? data.subtitles : [];
  const tracks: OnlineSubtitleTrack[] = [];

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const subUrl = String(row?.url || '').trim();
    if (!subUrl || !isAllowedProxyTarget(subUrl)) continue;
    const langMeta = normalizeSubtitleLanguage(String(row?.lang || 'eng'));
    const rawFile = String(row?.subtitleFileName || row?.movieReleaseName || '').trim();
    const fallbackName =
      kind === 'movie'
        ? `${displayTitle} (${langMeta.label}).srt`
        : `${displayTitle} S${String(season).padStart(2, '0')}E${String(episode).padStart(2, '0')} (${langMeta.label}).srt`;
    const fileName = rawFile || fallbackName;
    const format: 'srt' | 'vtt' | 'ass' = /\.vtt$/i.test(fileName)
      ? 'vtt'
      : /\.ass$|\.ssa$/i.test(fileName)
        ? 'ass'
        : 'srt';
    const rowSeason = Number(row?.season) || (kind === 'series' ? season : undefined);
    const rowEpisode = Number(row?.episode) || (kind === 'series' ? episode : undefined);
    const exactMatch =
      kind === 'movie' ||
      (rowSeason === season && rowEpisode === episode) ||
      (!row?.season && !row?.episode);

    tracks.push({
      id: `osv3-${row?.id || i}-${langMeta.code}`,
      title: rawFile ? rawFile.replace(/\.(srt|vtt|ass|ssa)$/i, '') : `${displayTitle} · ${langMeta.label}`,
      fileName,
      languageCode: langMeta.code,
      languageLabel: langMeta.label,
      languageNative: langMeta.native,
      url: subUrl,
      source: 'OpenSubtitles Community',
      format,
      season: rowSeason,
      episode: rowEpisode,
      isBestMatch: exactMatch,
      releaseGroup: typeof row?.releaseGroup === 'string' ? row.releaseGroup : undefined,
    });
  }

  return tracks;
}

export async function searchOnlineSubtitles(params: {
  title: string;
  query?: string;
  season?: number;
  episode?: number;
  mediaType?: string;
  imdbId?: string;
  aliases?: string[];
}): Promise<SearchSubtitlesResult> {
  const rawInput = (params.query || params.title || '').trim();
  const parsed = parseSeasonAndEpisode(rawInput, params.episode || 1);
  const season =
    typeof params.season === 'number' && Number.isFinite(params.season) && params.season >= 1
      ? Math.floor(params.season)
      : parsed.season;
  const episode =
    typeof params.episode === 'number' && Number.isFinite(params.episode) && params.episode >= 1
      ? Math.floor(params.episode)
      : parsed.episode;
  const mediaType = params.mediaType || 'Anime';
  const aliasList = Array.isArray(params.aliases)
    ? params.aliases.map((a) => String(a || '').trim()).filter((a) => a.length >= 2).slice(0, 4)
    : [];

  const cacheKey = `${rawInput.toLowerCase()}|${mediaType.toLowerCase()}|s${season}e${episode}|${params.imdbId || ''}|${aliasList.join(',')}`;
  const cached = subtitleSearchCache.get(cacheKey);
  if (cached && Date.now() < cached.expiresAtMs) {
    return cached.value;
  }

  const sourcesQueried: string[] = [];
  let resolvedMeta: ResolvedImdbMeta | null = null;
  const collected: OnlineSubtitleTrack[] = [];

  const tryResolveAndFetch = async (candidateMeta: ResolvedImdbMeta): Promise<OnlineSubtitleTrack[]> => {
    const primaryKind: 'series' | 'movie' =
      mediaType.toLowerCase() === 'movie' ? 'movie' : candidateMeta.kind;

    const found: OnlineSubtitleTrack[] = [];
    const primaryTracks = await fetchOpenSubtitlesStremio(
      candidateMeta.imdbId,
      primaryKind,
      season,
      episode,
      candidateMeta.name
    );
    found.push(...primaryTracks);

    // Fallback 1: If Season > 1 returned few tracks (e.g. absolute numbering like Ep 25 in S1), check S1:episode
    if (primaryKind === 'series' && season > 1 && primaryTracks.length < 3) {
      const s1Tracks = await fetchOpenSubtitlesStremio(
        candidateMeta.imdbId,
        'series',
        1,
        episode,
        candidateMeta.name
      );
      for (const t of s1Tracks) {
        found.push({ ...t, isBestMatch: false });
      }
    }

    // Fallback 2: If movie returned 0, try series:1:episode (or vice versa for anime films indexed under series)
    if (found.length === 0) {
      const altKind = primaryKind === 'movie' ? 'series' : 'movie';
      const altTracks = await fetchOpenSubtitlesStremio(
        candidateMeta.imdbId,
        altKind,
        1,
        episode,
        candidateMeta.name
      );
      found.push(...altTracks);
    }
    return found;
  };

  if (params.imdbId && /^tt\d+$/i.test(params.imdbId.trim())) {
    resolvedMeta = {
      imdbId: params.imdbId.trim(),
      name: parsed.baseTitle,
      kind: mediaType.toLowerCase() === 'movie' ? 'movie' : 'series',
    };
    sourcesQueried.push('OpenSubtitles Community');
    collected.push(...(await tryResolveAndFetch(resolvedMeta)));
  } else {
    const titleAttempts = Array.from(
      new Set([parsed.baseTitle, rawInput, params.title, ...aliasList].map((s) => String(s || '').trim()).filter((s) => s.length >= 2))
    ).slice(0, 5);
    const triedImdbIds = new Set<string>();
    for (const attempt of titleAttempts) {
      const meta = await resolveImdbMetaForTitle(attempt, mediaType);
      if (!meta || triedImdbIds.has(meta.imdbId)) continue;
      triedImdbIds.add(meta.imdbId);
      if (!resolvedMeta) resolvedMeta = meta;
      if (!sourcesQueried.includes('OpenSubtitles Community')) {
        sourcesQueried.push('OpenSubtitles Community');
      }
      const tracks = await tryResolveAndFetch(meta);
      if (tracks.length > 0) {
        resolvedMeta = meta;
        collected.push(...tracks);
        break;
      }
    }
  }

  // Deduplicate by URL and sort by Best Match -> Language Priority (Bangla, English, Hindi first) -> release name
  const seenUrls = new Set<string>();
  const deduped: OnlineSubtitleTrack[] = [];
  for (const track of collected) {
    if (seenUrls.has(track.url)) continue;
    seenUrls.add(track.url);
    deduped.push(track);
  }

  deduped.sort((a, b) => {
    const matchDiff = (b.isBestMatch ? 1 : 0) - (a.isBestMatch ? 1 : 0);
    if (matchDiff !== 0) return matchDiff;
    const prioDiff =
      getSubtitleLanguagePriority(b.languageCode) - getSubtitleLanguagePriority(a.languageCode);
    if (prioDiff !== 0) return prioDiff;
    const streamScoreDiff =
      scoreSubtitleTrackForStreaming(b) - scoreSubtitleTrackForStreaming(a);
    if (streamScoreDiff !== 0) return streamScoreDiff;
    const grpA = a.releaseGroup ? 1 : 0;
    const grpB = b.releaseGroup ? 1 : 0;
    if (grpB !== grpA) return grpB - grpA;
    return a.fileName.localeCompare(b.fileName);
  });

  // Mark top track per language as Best Match if none flagged yet
  const langCountMap = new Map<string, { code: string; label: string; native: string; count: number }>();
  for (const t of deduped) {
    const existing = langCountMap.get(t.languageCode);
    if (existing) {
      existing.count += 1;
    } else {
      langCountMap.set(t.languageCode, {
        code: t.languageCode,
        label: t.languageLabel,
        native: t.languageNative,
        count: 1,
      });
    }
  }

  const availableLanguages = Array.from(langCountMap.values()).sort(
    (a, b) => getSubtitleLanguagePriority(b.code) - getSubtitleLanguagePriority(a.code)
  );

  const result: SearchSubtitlesResult = {
    tracks: deduped.slice(0, 80),
    availableLanguages,
    imdbId: resolvedMeta?.imdbId || null,
    resolvedTitle: resolvedMeta?.name || parsed.baseTitle,
    season,
    episode,
    sourcesQueried: sourcesQueried.length > 0 ? sourcesQueried : ['OpenSubtitles Community'],
  };

  if (subtitleSearchCache.size > 300) subtitleSearchCache.clear();
  subtitleSearchCache.set(cacheKey, { value: result, expiresAtMs: Date.now() + 15 * 60 * 1000 });
  return result;
}

export async function fetchAndParseOnlineSubtitle(
  rawUrl: string
): Promise<{ cues: SubtitleCue[]; format: 'srt' | 'vtt' | 'ass' }> {
  const targetUrl = String(rawUrl || '').trim();
  if (!targetUrl || !isAllowedProxyTarget(targetUrl)) {
    throw new Error('Blocked or invalid subtitle URL');
  }

  const cached = subtitleFetchCache.get(targetUrl);
  if (cached && Date.now() < cached.expiresAtMs) {
    return { cues: cached.cues, format: cached.format };
  }

  let res: Response | null = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    res = await fetch(targetUrl, {
      headers: {
        'User-Agent':
          attempt === 0
            ? 'soraka-tv/1.6 SubtitleEngine'
            : 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126.0.0.0 Safari/537.36',
        Accept: 'text/plain, text/vtt, application/x-subrip, */*',
      },
      redirect: 'follow',
      signal: AbortSignal.timeout(9000),
    });
    if (res.ok || res.status < 500) break;
  }
  if (!res || !res.ok) {
    throw new Error(`Subtitle download failed (HTTP ${res?.status || 502})`);
  }

  const finalUrl = res.url || targetUrl;
  if (!isAllowedProxyTarget(finalUrl)) {
    throw new Error('Blocked subtitle redirect target');
  }

  const arrayBuf = await res.arrayBuffer();
  if (arrayBuf.byteLength > 6 * 1024 * 1024) {
    throw new Error('Subtitle file too large');
  }
  let buf = Buffer.from(arrayBuf);

  // Auto-decompress gzipped .srt.gz payloads
  if (buf.length >= 2 && buf[0] === 0x1f && buf[1] === 0x8b) {
    buf = zlib.gunzipSync(buf);
  }

  const text = buf.toString('utf-8');
  const format: 'srt' | 'vtt' | 'ass' = /^\[Script Info\]/im.test(text)
    ? 'ass'
    : /^WEBVTT/im.test(text.trim())
      ? 'vtt'
      : 'srt';

  const cues = parseSrtOrVttSubtitles(text);
  if (cues.length === 0) {
    throw new Error('Subtitle file contained no valid timed dialogue cues');
  }

  if (subtitleFetchCache.size > 200) subtitleFetchCache.clear();
  subtitleFetchCache.set(targetUrl, {
    cues,
    format,
    expiresAtMs: Date.now() + 30 * 60 * 1000,
  });

  return { cues, format };
}

async function callGoogleTranslateEndpoint(
  text: string,
  targetLang: string,
  sourceLang = 'auto'
): Promise<string | null> {
  const sl = sourceLang && sourceLang !== 'local' && sourceLang !== 'und' ? sourceLang : 'auto';
  // Primary: translate.googleapis.com POST
  try {
    const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${encodeURIComponent(
      sl
    )}&tl=${encodeURIComponent(targetLang)}&dt=t`;
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8',
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
      },
      body: new URLSearchParams({ q: text }).toString(),
      signal: AbortSignal.timeout(9000),
    });
    if (res.ok) {
      const data: any = await res.json();
      const segments: any[] = Array.isArray(data?.[0]) ? data[0] : [];
      const joined = segments
        .map((seg) => (Array.isArray(seg) && typeof seg[0] === 'string' ? seg[0] : ''))
        .join('');
      if (joined.trim()) return joined;
    }
  } catch {
    // fall through to backup endpoint
  }

  // Backup 1: clients5.google.com translate_a/t
  try {
    const url2 = `https://clients5.google.com/translate_a/t?client=dict-chrome-ex&sl=${encodeURIComponent(
      sl
    )}&tl=${encodeURIComponent(targetLang)}`;
    const res2 = await fetch(url2, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8',
        'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/126.0.0.0 Safari/537.36',
      },
      body: new URLSearchParams({ q: text }).toString(),
      signal: AbortSignal.timeout(9000),
    });
    if (res2.ok) {
      const data2: any = await res2.json();
      if (Array.isArray(data2)) {
        const first = data2[0];
        if (typeof first === 'string' && first.trim()) return first;
        if (Array.isArray(first) && typeof first[0] === 'string' && first[0].trim()) return first[0];
      }
    }
  } catch {
    // fall through
  }

  return null;
}

async function translateTextChunk(
  lines: string[],
  targetLang: string,
  sourceLang = 'auto'
): Promise<string[]> {
  if (lines.length === 0) return [];

  // Pass 1: Clean newline-separated pure text (Google Translate preserves \n reliably when each line has no raw newlines!)
  const plainJoined = lines.map((l) => l.replace(/\r?\n+/g, ' ⏎ ').trim()).join('\n');
  const translatedPlain = await callGoogleTranslateEndpoint(plainJoined, targetLang, 'auto');
  if (translatedPlain) {
    const splitPlain = translatedPlain
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter((s) => s.length > 0);
    if (splitPlain.length === lines.length) {
      return splitPlain.map((s) => s.replace(/\s*⏎\s*/g, '\n'));
    }
  }

  // Pass 2: Indexed <<N>> markers with localized-digit-safe parser (handles Bengali ০-৯, Hindi ०-९, Arabic ٠-٩!)
  const markerJoined = lines
    .map((line, i) => `<<${i}>> ${line.replace(/\r?\n+/g, ' ⏎ ')}`)
    .join('\n');
  const translatedMarked = await callGoogleTranslateEndpoint(markerJoined, targetLang, sourceLang || 'auto');
  if (translatedMarked) {
    const parsed = splitTranslatedChunk(translatedMarked, lines.length, lines);
    if (parsed.matchedCount >= Math.max(1, Math.floor(lines.length * 0.5))) {
      return parsed.lines.map((s) => s.replace(/\s*⏎\s*/g, '\n'));
    }
  }

  // Pass 3: Smaller sub-batch rescue if large batch got mangled
  if (lines.length > 6) {
    const mid = Math.ceil(lines.length / 2);
    const [left, right] = await Promise.all([
      translateTextChunk(lines.slice(0, mid), targetLang, sourceLang),
      translateTextChunk(lines.slice(mid), targetLang, sourceLang),
    ]);
    return [...left, ...right];
  }

  return lines;
}

export async function translateSubtitleCues(
  cues: SubtitleCue[],
  targetLang: string,
  sourceLang = 'auto'
): Promise<SubtitleCue[]> {
  const normTarget = normalizeTranslateLangCode(targetLang || 'bn');
  if (!isValidTranslateLangCode(normTarget)) {
    throw new Error('Unsupported target subtitle language code');
  }
  const safeCues = cues
    .slice(0, 2200)
    .filter(
      (c) =>
        typeof c?.start === 'number' &&
        typeof c?.end === 'number' &&
        typeof c?.text === 'string' &&
        c.text.trim().length > 0
    )
    .map((c) => ({
      start: c.start,
      end: c.end,
      text: c.text.trim().slice(0, 400),
    }));

  if (safeCues.length === 0) return [];

  const hash = crypto
    .createHash('sha256')
    .update(
      `v2:${normTarget}:${safeCues.length}:${safeCues[0].text}:${safeCues[safeCues.length - 1].text}`
    )
    .digest('hex');
  const cached = subtitleTranslateCache.get(hash);
  if (cached && Date.now() < cached.expiresAtMs) {
    return cached.cues;
  }

  // Batch into ~18-cue groups (under ~1400 chars each) with bounded concurrency of 4
  const chunks: Array<{ startIndex: number; lines: string[] }> = [];
  let cursor = 0;
  while (cursor < safeCues.length) {
    const batch: string[] = [];
    let chars = 0;
    const batchStart = cursor;
    while (cursor < safeCues.length && batch.length < 18 && chars < 1350) {
      const t = safeCues[cursor].text.replace(/\r?\n+/g, ' ⏎ ');
      batch.push(t);
      chars += t.length + 10;
      cursor++;
    }
    chunks.push({ startIndex: batchStart, lines: batch });
  }

  const translatedTexts = safeCues.map((c) => c.text);
  const concurrency = 4;
  for (let i = 0; i < chunks.length; i += concurrency) {
    const slice = chunks.slice(i, i + concurrency);
    const results = await Promise.all(
      slice.map((ch) =>
        translateTextChunk(ch.lines, normTarget, sourceLang || 'auto').catch(() => ch.lines)
      )
    );
    slice.forEach((ch, idx) => {
      const translatedLines = results[idx];
      for (let j = 0; j < translatedLines.length; j++) {
        translatedTexts[ch.startIndex + j] = translatedLines[j].replace(/\s*⏎\s*/g, '\n');
      }
    });
  }

  const output: SubtitleCue[] = safeCues.map((c, idx) => ({
    start: c.start,
    end: c.end,
    text: (translatedTexts[idx] || c.text)
      .replace(/<<\s*[\d০-৯०-९٠-٩]+\s*>>/g, '')
      .trim() || c.text,
  }));

  if (subtitleTranslateCache.size > 100) subtitleTranslateCache.clear();
  subtitleTranslateCache.set(hash, { cues: output, expiresAtMs: Date.now() + 60 * 60 * 1000 });
  return output;
}

export async function synthesizeTtsAudioClip(text: string, lang = 'bn'): Promise<Buffer> {
  const clean = String(text || '').trim().slice(0, 300);
  if (!clean) throw new Error('Empty text for TTS synthesis');
  const targetLang = normalizeTranslateLangCode(lang) || 'bn';
  const ttsUrl = `https://translate.google.com/translate_tts?ie=UTF-8&q=${encodeURIComponent(
    clean
  )}&tl=${encodeURIComponent(targetLang)}&client=tw-ob`;
  const res = await fetch(ttsUrl, {
    headers: {
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
      Referer: 'https://translate.google.com/',
    },
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) {
    throw new Error(`TTS synthesis failed (HTTP ${res.status})`);
  }
  const ab = await res.arrayBuffer();
  if (ab.byteLength < 50) {
    throw new Error('TTS response invalid or too small');
  }
  return Buffer.from(ab);
}

