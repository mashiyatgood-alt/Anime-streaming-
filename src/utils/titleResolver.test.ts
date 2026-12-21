import test from 'node:test';
import assert from 'node:assert/strict';
import {
  expandTitleVariants,
  scoreCandidateAgainstVariants,
  isBloggerVideoEmbedUrl,
  isBrokenEmbedPlayerHtml,
  parseMangaKatanaSearchHtml,
  parseMangaKatanaChapterListHtml,
  parseMangaKatanaChapterImagesHtml,
  isDoujinshiOrFanworkItem,
  filterSearchNoiseAndDoujinshi,
} from './titleResolver';
import { scoreTitleMatch, pickBestArtworkCandidate } from './sankaMapper';

test('expandTitleVariants extracts canonical Romaji base title from colon subtitles like Fighting Spirit -> Hajime no Ippo', () => {
  const variants = expandTitleVariants(
    'Fighting Spirit',
    ['Hajime no Ippo: THE FIGHTING!', 'The First Step', 'はじめの一歩 THE FIGHTING!'],
    'はじめの一歩'
  );
  assert.equal(variants.includes('Fighting Spirit'), true);
  assert.equal(variants.includes('Hajime no Ippo'), true);
  assert.equal(variants.includes('Hajime no Ippo: THE FIGHTING!'), true);
  // Short canonical Romaji title must appear early (within top 4 search queries)
  assert.equal(variants.indexOf('Hajime no Ippo') <= 3, true);
  // Non-Latin-only native Japanese text must not consume Latin search slots
  assert.equal(variants.includes('はじめの一歩'), false);
});

test('scoreCandidateAgainstVariants matches WeebCentral/AnimeStream Hajime no Ippo against Fighting Spirit aliases', () => {
  const variants = expandTitleVariants('Fighting Spirit', ['Hajime no Ippo: THE FIGHTING!']);
  const score = scoreCandidateAgainstVariants(variants, ['Hajime No Ippo']);
  assert.equal(score, 100);

  const wrongScore = scoreCandidateAgainstVariants(variants, ['Naruto Shippuden']);
  assert.equal(wrongScore < 30, true);
});

test('isBloggerVideoEmbedUrl and isBrokenEmbedPlayerHtml catch broken Blogger/YouTube error screens', () => {
  assert.equal(isBloggerVideoEmbedUrl('https://www.blogger.com/video.g?token=AD6v5dwXYZ'), true);
  assert.equal(isBloggerVideoEmbedUrl('https://hls.xtwap.top/video/index.m3u8'), false);

  assert.equal(
    isBrokenEmbedPlayerHtml('<html><body>An error occurred. Please try again later.</body></html>'),
    true
  );
  assert.equal(
    isBrokenEmbedPlayerHtml('<script>var VIDEO_CONFIG = {"streams": []};</script>'),
    true
  );
  assert.equal(
    isBrokenEmbedPlayerHtml('<script>var VIDEO_CONFIG = {"streams": [{"play_url":"https://rr1.googlevideo.com/videoplayback"}]};</script>'),
    false
  );
});

test('MangaKatana parsers extract search hits, sorted chapters, and HD pages', () => {
  const searchHtml = `
    <div class="item">
      <div class="wrap_img"><img src="https://mangakatana.com/imgs/cover/ippo.jpg" /></div>
      <div class="text"><h3 class="title"><a href="https://mangakatana.com/manga/hajime-no-ippo.321">Hajime no Ippo</a></h3></div>
    </div>
  `;
  const hits = parseMangaKatanaSearchHtml(searchHtml);
  assert.equal(hits.length, 1);
  assert.equal(hits[0].slug, 'hajime-no-ippo.321');
  assert.equal(hits[0].title, 'Hajime no Ippo');

  const chHtml = `
    <a href="https://mangakatana.com/manga/hajime-no-ippo.321/c2">Chapter 2</a>
    <a href="https://mangakatana.com/manga/hajime-no-ippo.321/c1">Chapter 1: The First Step</a>
  `;
  const chapters = parseMangaKatanaChapterListHtml(chHtml, 'hajime-no-ippo.321');
  assert.equal(chapters.length, 2);
  assert.equal(chapters[0].number, 1);
  assert.equal(chapters[0].externalChapterId, 'mk:manga/hajime-no-ippo.321/c1');

  const pageHtml = `<script>var thzq=['https://i1.mangakatana.com/token/p1.jpg','https://i1.mangakatana.com/token/p2.jpg'];</script>`;
  const pages = parseMangaKatanaChapterImagesHtml(pageHtml);
  assert.deepEqual(pages, [
    'https://i1.mangakatana.com/token/p1.jpg',
    'https://i1.mangakatana.com/token/p2.jpg',
  ]);
});

test('filterSearchNoiseAndDoujinshi strips fan-made Doujinshi/explicit parody spam from mainstream searches while keeping official titles', () => {
  const sample = [
    { id: '1', title: 'SPY x FAMILY', mediaType: 'Anime', genres: ['Action', 'Comedy'], isAdult: false },
    { id: '2', title: 'SPY x FAMILY - Sex Hypnosis Plan (Doujinshi)', mediaType: 'Manga', genres: ['Doujinshi', 'Hentai'], isAdult: true },
    { id: '3', title: 'Spy x Sex (Doujinshi)', mediaType: 'Manga', genres: ['Doujinshi'], isAdult: true },
    { id: '4', title: 'Haikyuu!! - Overflow (Doujinshi)', mediaType: 'Manga', genres: ['Doujinshi'], isAdult: false },
    { id: '5', title: 'Overflow', mediaType: 'Anime', genres: ['Hentai', 'Romance'], isAdult: true },
  ];

  assert.equal(isDoujinshiOrFanworkItem(sample[0]), false);
  assert.equal(isDoujinshiOrFanworkItem(sample[1]), true);
  assert.equal(isDoujinshiOrFanworkItem(sample[2]), true);
  assert.equal(isDoujinshiOrFanworkItem(sample[3]), true);
  assert.equal(isDoujinshiOrFanworkItem(sample[4]), false);

  const spyFiltered = filterSearchNoiseAndDoujinshi(sample, 'SPY x FAMILY', true, false);
  assert.deepEqual(spyFiltered.map((x) => x.id), ['1', '5']);

  const overflowFiltered = filterSearchNoiseAndDoujinshi(sample, 'Overflow', true, true);
  assert.equal(overflowFiltered.some((x) => x.id === '5'), true);
  assert.equal(overflowFiltered.some((x) => x.id === '4'), false);

  // Explicit user request for doujinshi still allows them
  const explicitDoujin = filterSearchNoiseAndDoujinshi(sample, 'SPY x FAMILY doujinshi', true, true);
  assert.equal(explicitDoujin.some((x) => x.id === '2'), true);
});

test('Overflow strictly rejects Haikyuu!! Unofficial Fanbook and buried substring cover mismatches', () => {
  const fanbook = 'Haikyuu!! - Overflow: Unofficial Fanbook Miya Atsumu x Hinata Shoyo';
  assert.ok(scoreTitleMatch('Overflow', fanbook) < 40);
  assert.ok(scoreTitleMatch('Overflow', 'Overflowing the Full Cup of Water') < 40);
  assert.ok(scoreCandidateAgainstVariants(['Overflow'], [fanbook]) < 20);
  assert.ok(scoreCandidateAgainstVariants(['Overflow'], ['Overflowing the Full Cup of Water']) < 40);
  assert.equal(scoreTitleMatch('Overflow', 'Overflow'), 100);
  assert.ok(scoreTitleMatch('Overflow', 'Overflow (Uncensored)') >= 85);

  const picked = pickBestArtworkCandidate(
    'Overflow',
    [
      { title: fanbook },
      { title: 'Overflow Official Manga' },
    ],
    (x) => [x.title],
    62
  );
  assert.equal(picked?.item.title, 'Overflow Official Manga');

  const onlyFanbook = pickBestArtworkCandidate('Overflow', [{ title: fanbook }], (x) => [x.title], 62);
  assert.equal(onlyFanbook, null);
});
