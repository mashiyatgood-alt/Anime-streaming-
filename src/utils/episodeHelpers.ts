import type { Episode, MediaItem } from '../types/media.ts';

export interface TimedLine {
  start: number;
  end: number;
  text: string;
}

export function buildYoutubeEmbedUrl(
  videoId: string,
  options?: { subtitleLang?: string; playbackQuality?: string }
): string {
  const cleanId = videoId.trim().replace(/[^a-zA-Z0-9_-]/g, '');
  if (!cleanId) return '';
  const params = new URLSearchParams({
    autoplay: '1',
    rel: '0',
    modestbranding: '1',
    playsinline: '1',
    enablejsapi: '1',
  });
  if (options?.subtitleLang && options.subtitleLang !== 'Off') {
    const langCodeMap: Record<string, string> = {
      English: 'en',
      Bangla: 'bn',
      Japanese: 'ja',
      Korean: 'ko',
      Spanish: 'es',
      French: 'fr',
    };
    const hl = langCodeMap[options.subtitleLang] || 'en';
    params.set('cc_load_policy', '1');
    params.set('cc_lang_pref', hl);
  }
  if (options?.playbackQuality) {
    const qMap: Record<string, string> = {
      '2160p': 'hd2160',
      '1080p': 'hd1080',
      '720p': 'hd720',
      '480p': 'large',
      '360p': 'medium',
    };
    const vq = qMap[options.playbackQuality];
    if (vq) params.set('vq', vq);
  }
  return `https://www.youtube.com/embed/${cleanId}?${params.toString()}`;
}

export function shouldShowSkipIntro(
  currentTime: number,
  introStartSeconds = 30,
  introEndSeconds = 105
): boolean {
  return currentTime >= introStartSeconds && currentTime <= introEndSeconds;
}

export function shouldShowSkipOutro(
  currentTime: number,
  durationSeconds: number
): boolean {
  if (!Number.isFinite(durationSeconds) || durationSeconds < 180) return false;
  const outroStart = Math.max(120, durationSeconds - 95);
  return currentTime >= outroStart && currentTime < durationSeconds - 3;
}

export interface MirrorMatchResult {
  quality: string;
  serverTitle: string;
  serverId: string;
}

export function findMirrorForResolution(
  qualities: Array<{ title: string; serverList: Array<{ title: string; serverId: string }> }>,
  resolution: string
): MirrorMatchResult | null {
  if (!qualities || qualities.length === 0) return null;
  const digits = resolution.replace(/\D/g, '');
  const pickServer = (q: { title: string; serverList: Array<{ title: string; serverId: string }> }) => {
    const list = q.serverList || [];
    const safe =
      list.find((s) => /mega|vidhide|filedon|blogger|ok\.ru|pixel|mp4|stream/i.test(s.title)) || list[0];
    return safe ? { quality: q.title, serverTitle: safe.title.trim(), serverId: safe.serverId } : null;
  };
  if (digits) {
    const exact = qualities.find((q) => q.title.toLowerCase().includes(digits));
    if (exact) {
      const hit = pickServer(exact);
      if (hit) return hit;
    }
  }
  for (const q of qualities) {
    const hit = pickServer(q);
    if (hit) return hit;
  }
  return null;
}

export function findMirrorForAudioLanguage(
  qualities: Array<{ title: string; serverList: Array<{ title: string; serverId: string }> }>,
  audioLang: string
): MirrorMatchResult | null {
  if (!qualities || qualities.length === 0) return null;
  const isEnglishOrDub = /english|bangla|hindi|spanish/i.test(audioLang);
  for (const q of qualities) {
    for (const s of q.serverList || []) {
      const name = s.title.toLowerCase();
      if (isEnglishOrDub && /\b(dub|eng|english|dual)\b/.test(name)) {
        return { quality: q.title, serverTitle: s.title.trim(), serverId: s.serverId };
      }
      if (!isEnglishOrDub && /\b(sub|raw|jp|orig)\b/.test(name)) {
        return { quality: q.title, serverTitle: s.title.trim(), serverId: s.serverId };
      }
    }
  }
  return null;
}

export interface JikanEpisodeMeta {
  number: number;
  title?: string;
  aired?: string;
}

export interface EpisodeSagaGroup {
  id: string;
  label: string;
  startEpisode: number;
  endEpisode: number;
  episodes: Episode[];
}

export function resolveMediaEpisodes(item: MediaItem): Episode[] {
  if (item.episodes && item.episodes.length > 0) {
    return item.episodes;
  }
  const count = Math.max(1, Math.min(2000, item.episodeCount || 1));
  return Array.from({ length: count }, (_, idx) => ({
    number: idx + 1,
    title: `${item.title} — Episode ${idx + 1}`,
    durationSeconds: 1440,
    synopsis: item.synopsis,
    stillUrl: item.bannerUrl || item.coverUrl,
    introStartSeconds: 30,
    introEndSeconds: 105,
    sceneTheme: 'kyoto-rain',
    youtubeVideoId: undefined,
  }));
}

export function buildFullEpisodeSequence(
  item: Pick<MediaItem, 'title' | 'synopsis' | 'bannerUrl' | 'coverUrl' | 'trailerYoutubeId' | 'episodeCount'>,
  scrapedEpisodes: Episode[] = [],
  jikanEpisodesMap: Map<number, JikanEpisodeMeta> = new Map(),
  knownTotalCount?: number
): Episode[] {
  const scrapedMap = new Map<number, Episode>();
  let maxScrapedNum = 0;
  for (const ep of scrapedEpisodes) {
    const num = Math.max(1, Math.floor(Number(ep.number) || 0));
    if (num > 0) {
      scrapedMap.set(num, { ...ep, number: num });
      if (num > maxScrapedNum) maxScrapedNum = num;
    }
  }

  let maxJikanNum = 0;
  for (const k of jikanEpisodesMap.keys()) {
    if (k > maxJikanNum) maxJikanNum = k;
  }

  const totalCount = Math.min(
    2500,
    Math.max(1, Number(knownTotalCount) || 0, Number(item.episodeCount) || 0, maxScrapedNum, maxJikanNum)
  );

  const fallbackStill = item.bannerUrl || item.coverUrl;
  const result: Episode[] = [];
  for (let num = 1; num <= totalCount; num++) {
    const scraped = scrapedMap.get(num);
    const jikan = jikanEpisodesMap.get(num);
    if (scraped) {
      result.push({
        ...scraped,
        title:
          jikan?.title && (!scraped.title || /^episode\s+\d+$/i.test(scraped.title.trim()))
            ? jikan.title
            : scraped.title,
        releasedAt: scraped.releasedAt || jikan?.aired,
        stillUrl: scraped.stillUrl || fallbackStill,
      });
    } else {
      result.push({
        number: num,
        title: jikan?.title || `${item.title} — Episode ${num}`,
        durationSeconds: 1440,
        synopsis: item.synopsis,
        stillUrl: fallbackStill,
        releasedAt: jikan?.aired,
        introStartSeconds: 30,
        introEndSeconds: 105,
        sceneTheme: 'kyoto-rain',
        youtubeVideoId: undefined,
      });
    }
  }
  return result;
}

const ONE_PIECE_SAGAS: Array<{ id: string; label: string; start: number; end: number }> = [
  { id: 'east-blue', label: 'East Blue Saga', start: 1, end: 61 },
  { id: 'alabasta', label: 'Alabasta Saga', start: 62, end: 135 },
  { id: 'sky-island', label: 'Sky Island Saga', start: 136, end: 206 },
  { id: 'water-7', label: 'Water 7 & Enies Lobby', start: 207, end: 325 },
  { id: 'thriller-bark', label: 'Thriller Bark Saga', start: 326, end: 384 },
  { id: 'summit-war', label: 'Summit War Saga', start: 385, end: 516 },
  { id: 'fishman-dressrosa', label: 'Fish-Man & Dressrosa', start: 517, end: 746 },
  { id: 'whole-cake', label: 'Zou & Whole Cake Island', start: 747, end: 891 },
  { id: 'wano', label: 'Wano Country Saga', start: 892, end: 1085 },
  { id: 'egghead', label: 'Egghead & Elbaph', start: 1086, end: 9999 },
];

export function getAnimeSagaGroups(title: string, episodes: Episode[]): EpisodeSagaGroup[] {
  if (!episodes || episodes.length === 0) return [];
  const sorted = [...episodes].sort((a, b) => a.number - b.number);
  const isOnePiece = /\bone\s*piece\b/i.test(title || '');

  if (isOnePiece && sorted[sorted.length - 1].number > 61) {
    const groups: EpisodeSagaGroup[] = [];
    for (const saga of ONE_PIECE_SAGAS) {
      const eps = sorted.filter((ep) => ep.number >= saga.start && ep.number <= saga.end);
      if (eps.length > 0) {
        groups.push({
          id: saga.id,
          label: `${saga.label} (Ep ${eps[0].number}–${eps[eps.length - 1].number})`,
          startEpisode: eps[0].number,
          endEpisode: eps[eps.length - 1].number,
          episodes: eps,
        });
      }
    }
    if (groups.length > 0) return groups;
  }

  if (sorted.length <= 36) {
    return [
      {
        id: 'all-episodes',
        label: `Season 1 · All Episodes (${sorted[0].number}–${sorted[sorted.length - 1].number})`,
        startEpisode: sorted[0].number,
        endEpisode: sorted[sorted.length - 1].number,
        episodes: sorted,
      },
    ];
  }

  const chunkSize = sorted.length > 200 ? 100 : 50;
  const groups: EpisodeSagaGroup[] = [];
  for (let i = 0; i < sorted.length; i += chunkSize) {
    const slice = sorted.slice(i, i + chunkSize);
    const startEp = slice[0].number;
    const endEp = slice[slice.length - 1].number;
    const arcIdx = Math.floor(i / chunkSize) + 1;
    groups.push({
      id: `arc-${arcIdx}`,
      label: `Arc ${arcIdx} · Ep ${startEp}–${endEp}`,
      startEpisode: startEp,
      endEpisode: endEp,
      episodes: slice,
    });
  }
  return groups;
}

export function buildEpisodeSubtitleLines(
  item: MediaItem,
  episode: Episode,
  language: string
): TimedLine[] {
  if (language === 'Bangla') {
    const cleanSynopsis = (episode.synopsis || item.synopsis || '').replace(/\s+/g, ' ').trim();
    const sentences = cleanSynopsis.split(/(?<=[.!?])\s+/).map((s) => s.trim()).filter((s) => s.length > 5);
    return [
      { start: 0, end: 12, text: `${item.title} — পর্ব ${episode.number}: ${episode.title}` },
      { start: 12, end: 30, text: `${item.origin} ${item.mediaType} (${item.year}) · স্টুডিও: ${item.studioOrAuthor}` },
      { start: 30, end: 70, text: sentences[0] ? `চরিত্র সংলাপ: ${sentences[0]}` : `${item.title}: এই বিশেষ পর্বে রোমাঞ্চকর ঘটনা ঘটছে।` },
      { start: 70, end: 130, text: sentences[1] ? `দৃশ্যপট: ${sentences[1]}` : `শক্তি ও কৌশলের লড়াইয়ে নতুন মোড়!` },
      { start: 130, end: 350, text: sentences[2] ? `কাহিনী: ${sentences[2]}` : `পরবর্তী দৃশ্যে রহস্যের উন্মোচন হচ্ছে।` },
      { start: 350, end: 1800, text: `${item.title} — পর্ব ${episode.number} সাবটাইটেল সহ soraka.tv-তে চলছে।` },
    ];
  }

  // English (default)
  const cleanSynopsis = (episode.synopsis || item.synopsis || '').replace(/\s+/g, ' ').trim();
  const sentences = cleanSynopsis.split(/(?<=[.!?])\s+/).map((s) => s.trim()).filter((s) => s.length > 5);
  return [
    { start: 0, end: 12, text: `${item.title} — Episode ${episode.number}: ${episode.title}` },
    { start: 12, end: 30, text: `${item.origin} ${item.mediaType} (${item.year}) · Studio: ${item.studioOrAuthor}` },
    { start: 30, end: 70, text: sentences[0] ? `Dialog: "${sentences[0]}"` : `"${item.title}: Unfolding new secrets in this thrilling episode."` },
    { start: 70, end: 130, text: sentences[1] ? `Narrator: "${sentences[1]}"` : `"The stakes are rising as power awakens."` },
    { start: 130, end: 350, text: sentences[2] ? `Plot: "${sentences[2]}"` : `"An unexpected encounter changes everything."` },
    { start: 350, end: 1800, text: `${item.title} — Episode ${episode.number} continuing live on soraka.tv.` },
  ];
}

export function collectUntriedMirrors(
  qualities: Array<{ title: string; serverList: Array<{ title: string; serverId: string }> }>,
  activeServerLabel: string,
  failedServerIds: ReadonlySet<string>
): Array<MirrorMatchResult & { label: string }> {
  const result: Array<MirrorMatchResult & { label: string }> = [];
  for (const q of qualities || []) {
    for (const srv of q.serverList || []) {
      const serverTitle = String(srv.title || '').trim();
      const label = `${q.title} · ${serverTitle}`;
      if (!srv.serverId || label === activeServerLabel || failedServerIds.has(srv.serverId)) {
        continue;
      }
      result.push({
        quality: q.title,
        serverTitle,
        serverId: srv.serverId,
        label,
      });
    }
  }
  return result;
}

export function buildExcludeProviderParam(failedProviders: Iterable<string>): string {
  const normalized = new Set<string>();
  for (const raw of failedProviders) {
    const clean = String(raw || '').trim().toLowerCase();
    if (clean) normalized.add(clean);
  }
  return Array.from(normalized).join(',');
}

