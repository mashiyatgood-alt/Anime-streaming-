import type { MangaChapter, MediaType } from '../types/media.ts';

export interface WeebCentralSeriesHit {
  seriesId: string;
  slug: string;
  title: string;
  coverUrl: string;
  mediaType?: MediaType;
}

export interface MangaPillSeriesHit {
  mangaPath: string;
  slug: string;
  title: string;
  coverUrl: string;
  mediaType?: MediaType;
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;|&#x27;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#(\d+);/g, (_m, n) => String.fromCharCode(Number(n) || 32))
    .replace(/\s+/g, ' ')
    .trim();
}

export function parseWeebCentralSearchHtml(html: string): WeebCentralSeriesHit[] {
  const hits: WeebCentralSeriesHit[] = [];
  if (!html) return hits;

  const seenIds = new Set<string>();

  // Rich article blocks (live WeebCentral Full Display response)
  const articleRegex = /<article\b[\s\S]*?<\/article>/gi;
  let artMatch: RegExpExecArray | null;
  while ((artMatch = articleRegex.exec(html)) !== null) {
    const block = artMatch[0];
    const linkMatch = /series\/([a-zA-Z0-9]+)\/([a-zA-Z0-9-]+)/i.exec(block);
    if (!linkMatch) continue;
    const seriesId = linkMatch[1];
    const slug = linkMatch[2];
    if (!seriesId || !slug || seenIds.has(seriesId)) continue;
    seenIds.add(seriesId);

    const imgMatch =
      /<img[^>]+src="([^"]+)"[^>]*alt="([^"]*)"/i.exec(block) ||
      /<img[^>]+alt="([^"]*)"[^>]*src="([^"]+)"/i.exec(block);
    const rawAlt = imgMatch
      ? decodeHtmlEntities((imgMatch[2]?.startsWith('http') ? imgMatch[1] : imgMatch[2]) || '')
          .replace(/\s+cover$/i, '')
          .trim()
      : '';
    const coverSrc = imgMatch
      ? (imgMatch[1]?.startsWith('http') ? imgMatch[1] : imgMatch[2]) || ''
      : `https://temp.compsci88.com/cover/fallback/${seriesId}.jpg`;
    const typeMatch = /\b(Manhwa|Manhua|Manga|OEL|Comic)\b/i.exec(block);
    const rawType = (typeMatch?.[1] || '').toLowerCase();
    const mediaType: MediaType =
      rawType === 'manhwa'
        ? 'Manhwa'
        : rawType === 'manhua'
          ? 'Manhua'
          : rawType === 'oel' || rawType === 'comic'
            ? 'Comic'
            : 'Manga';

    hits.push({
      seriesId,
      slug,
      title: rawAlt || slug.replace(/-/g, ' '),
      coverUrl: coverSrc || `https://temp.compsci88.com/cover/fallback/${seriesId}.jpg`,
      mediaType,
    });
  }

  // Lightweight fallback for minimal/anchor-only HTML snippets
  if (hits.length === 0) {
    const seriesRegex = /series\/([a-zA-Z0-9]+)\/([a-zA-Z0-9-]+)/gi;
    let match: RegExpExecArray | null;
    while ((match = seriesRegex.exec(html)) !== null) {
      const seriesId = match[1];
      const slug = match[2];
      if (seriesId && slug && !seenIds.has(seriesId)) {
        seenIds.add(seriesId);
        hits.push({
          seriesId,
          slug,
          title: slug.replace(/-/g, ' '),
          coverUrl: `https://temp.compsci88.com/cover/fallback/${seriesId}.jpg`,
          mediaType: 'Manga',
        });
      }
    }
  }

  return hits;
}

export function parseWeebCentralChapterListHtml(html: string, seriesId: string): MangaChapter[] {
  const rawList: Array<{
    chapterId: string;
    label: string;
    parsedNum: number | null;
    releasedAt: string;
  }> = [];
  if (!html) return [];

  const seenIds = new Set<string>();
  const anchorRegex = /<a[^>]+href="[^"]*chapters\/([a-zA-Z0-9_-]+)"[^>]*>([\s\S]*?)<\/a>/gi;
  let match: RegExpExecArray | null;
  while ((match = anchorRegex.exec(html)) !== null) {
    const chapterId = match[1];
    if (!chapterId || seenIds.has(chapterId)) continue;
    seenIds.add(chapterId);

    const innerHtml = match[2] || '';
    const spanMatch = /<span[^>]*class=""[^>]*>([\s\S]*?)<\/span>/i.exec(innerHtml);
    const plain = decodeHtmlEntities((spanMatch?.[1] || innerHtml).replace(/<[^>]+>/g, ' '))
      .replace(/\bLast Read\b/gi, '')
      .trim();
    const numMatch = /(?:chapter|episode|ch\.?|ep\.?|#)\s*(\d+(?:\.\d+)?)/i.exec(plain) ||
      /\b(\d+(?:\.\d+)?)\b/.exec(plain);
    const parsedNum = numMatch ? Number(numMatch[1]) : null;
    const dateMatch = /(\d{4}-\d{2}-\d{2})/.exec(innerHtml);

    rawList.push({
      chapterId,
      label: plain || '',
      parsedNum: parsedNum !== null && Number.isFinite(parsedNum) ? parsedNum : null,
      releasedAt: dateMatch?.[1] || '2026-01-01',
    });
  }

  // Fallback for plain links without full <a>...</a> bodies
  if (rawList.length === 0) {
    const chapterRegex = /chapters\/([a-zA-Z0-9_-]+)/gi;
    while ((match = chapterRegex.exec(html)) !== null) {
      const chapterId = match[1];
      if (!chapterId || seenIds.has(chapterId)) continue;
      seenIds.add(chapterId);
      rawList.push({
        chapterId,
        label: '',
        parsedNum: null,
        releasedAt: '2026-01-01',
      });
    }
  }

  // WeebCentral lists newest first; reverse unnumbered lists and always return ascending order
  const ascending = rawList.reverse();
  const usedNums = new Set<number>();
  return ascending
    .map((ch, idx) => {
      let num = ch.parsedNum !== null && ch.parsedNum > 0 ? ch.parsedNum : idx + 1;
      while (usedNums.has(num)) {
        num = Math.round((num + 0.1) * 10) / 10;
      }
      usedNums.add(num);
      return {
        id: `wc-${seriesId}-${idx + 1}`,
        number: num,
        title: ch.label && !/^chapter$/i.test(ch.label) ? ch.label : `Chapter ${num}`,
        pageCount: 25,
        language: 'English (WeebCentral HD)',
        releasedAt: ch.releasedAt,
        externalChapterId: `wc:${ch.chapterId}`,
      };
    })
    .sort((a, b) => a.number - b.number);
}

export function parseWeebCentralChapterImagesHtml(html: string): string[] {
  const images: string[] = [];
  if (!html) return images;
  const imgRegex =
    /(?:src|data-src)="(https:\/\/[^"'\s]+\.(?:png|jpg|jpeg|webp)(?:\?[^"'\s]*)?)"/gi;
  let match: RegExpExecArray | null;
  while ((match = imgRegex.exec(html)) !== null) {
    const url = match[1].trim();
    if (
      url &&
      !url.includes('/static/') &&
      !url.includes('/images/chapter-badge') &&
      !url.includes('/cover/') &&
      !images.includes(url)
    ) {
      images.push(url);
    }
  }
  if (images.length === 0) {
    const fallbackRegex =
      /https:\/\/[^"'\s]+\/manga\/[^"'\s]+|\bhttps:\/\/[^"'\s]+\/[^"'\s]+\.(?:jpg|jpeg|png|webp)/gi;
    while ((match = fallbackRegex.exec(html)) !== null) {
      const url = match[0].trim();
      if (url && !url.includes('/static/') && !url.includes('/images/') && !images.includes(url)) {
        images.push(url);
      }
    }
  }
  return images;
}

export function parseMangaPillSearchHtml(html: string): MangaPillSeriesHit[] {
  const hits: MangaPillSeriesHit[] = [];
  if (!html) return hits;
  const seen = new Set<string>();
  const cardRegex =
    /<a[^>]+href="(\/manga\/\d+\/([^"/?#]+))"[^>]*>[\s\S]{0,900}?<\/a>(?:[\s\S]{0,500}?<div[^>]*class="[^"]*mt-3[^"]*"[^>]*>([\s\S]*?)<\/div>)?/gi;
  let m: RegExpExecArray | null;
  while ((m = cardRegex.exec(html)) !== null) {
    const mangaPath = m[1];
    const slug = m[2];
    if (!mangaPath || seen.has(mangaPath)) continue;
    seen.add(mangaPath);
    const block = m[0];
    const imgMatch = /(?:data-src|src)="(https:\/\/[^"]+)"/i.exec(block);
    const titleFromDiv = m[3] ? decodeHtmlEntities(m[3].replace(/<[^>]+>/g, ' ')) : '';
    const altMatch = /alt="([^"]+)"/i.exec(block);
    const title =
      titleFromDiv ||
      (altMatch ? decodeHtmlEntities(altMatch[1]) : '') ||
      slug.replace(/-/g, ' ');
    hits.push({
      mangaPath,
      slug,
      title,
      coverUrl: imgMatch?.[1] || '',
      mediaType: 'Manga',
    });
  }
  return hits;
}

export function parseMangaPillChapterListHtml(html: string, seriesId: string): MangaChapter[] {
  if (!html) return [];
  const raw: Array<{ path: string; label: string; num: number | null }> = [];
  const seen = new Set<string>();
  const chRegex =
    /<a[^>]+href="(\/chapters\/\d+-\d+\/[^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
  let m: RegExpExecArray | null;
  while ((m = chRegex.exec(html)) !== null) {
    const path = m[1];
    if (!path || seen.has(path)) continue;
    seen.add(path);
    const label = decodeHtmlEntities(m[2].replace(/<[^>]+>/g, ' '));
    const numMatch = /(?:chapter|ch\.?)\s*(\d+(?:\.\d+)?)/i.exec(label) ||
      /chapter-(\d+(?:\.\d+)?)/i.exec(path);
    const parsedNum = numMatch ? Number(numMatch[1]) : null;
    raw.push({
      path,
      label: label || `Chapter`,
      num: parsedNum !== null && Number.isFinite(parsedNum) ? parsedNum : null,
    });
  }
  // MangaPill lists newest first -> reverse to ascending
  const ascending = raw.reverse();
  const used = new Set<number>();
  return ascending.map((ch, idx) => {
    let num = ch.num !== null && ch.num > 0 ? ch.num : idx + 1;
    while (used.has(num)) num = Math.round((num + 0.1) * 10) / 10;
    used.add(num);
    return {
      id: `mp-${seriesId}-${idx + 1}`,
      number: num,
      title: ch.label && !/^chapter$/i.test(ch.label) ? ch.label : `Chapter ${num}`,
      pageCount: 25,
      language: 'English (MangaPill HD)',
      releasedAt: '2026-01-01',
      externalChapterId: `mp:${ch.path}`,
    };
  });
}

export function parseMangaPillChapterImagesHtml(html: string): string[] {
  if (!html) return [];
  const images: string[] = [];
  const regex =
    /(?:data-src|src)="(https:\/\/[^"'\s]+\.(?:jpg|jpeg|png|webp)(?:\?[^"'\s]*)?)"/gi;
  let m: RegExpExecArray | null;
  while ((m = regex.exec(html)) !== null) {
    const url = m[1].trim();
    if (
      url &&
      !url.includes('/static/') &&
      !url.includes('avatar') &&
      !url.includes('logo') &&
      !images.includes(url)
    ) {
      images.push(url);
    }
  }
  return images;
}
