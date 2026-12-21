import test from 'node:test';
import assert from 'node:assert/strict';
import {
  extractComickImageUrls,
  isExplicitComickEntry,
  mapComickChapterList,
  mapComickSearchEntry,
  parseAnimeHeavenDetailHtml,
  parseAnimeHeavenGateHtml,
  parseAnimeHeavenSearchHtml,
  parseSamehadakuDirectDetailHtml,
  parseSamehadakuDirectEpisodeHtml,
  parseSamehadakuDirectSearchHtml,
  pickArchiveOrgEpisodeFile,
  scoreArchiveOrgDoc,
  scoreDailymotionEpisode,
  stripHtmlComments,
} from './globalProviders.ts';
import { buildExcludeProviderParam, collectUntriedMirrors } from './episodeHelpers.ts';

test('AnimeHeaven parsers strip honeypot comments and extract real HD MP4 mirrors', () => {
  const searchHtml = `
    <div class='similarimg'>
      <a href='anime.php?ipjyi'><img src='image.php?ipjyi'></a>
      <a href='anime.php?ipjyi'>SHIMONETA: A Boring World Where the Concept of Dirty Jokes Doesn’t Exist</a>
    </div>
    <div class='similarimg'>
      <a href='anime.php?nqbd0'><img src='image.php?nqbd0'></a>
      <a href='anime.php?nqbd0'>The Ghost in the Shell</a>
    </div>
  `;
  const hits = parseAnimeHeavenSearchHtml(searchHtml);
  assert.equal(hits.length, 2);
  assert.equal(hits[0].animeKey, 'ipjyi');
  assert.equal(hits[0].posterUrl, 'https://animeheaven.me/image.php?ipjyi');

  const detailHtml = `
    <div class='infotitle'>SHIMONETA</div>
    <div class='infotitlejp'>Shimoneta to Iu Gainen ga Sonzai Shinai Taikutsu na Sekai</div>
    <div class='infodes'>Banned dirty jokes comedy.</div>
    <img class='posterimg' src='image.php?ipjyi' />
    <a href='tags.php?tag=Ecchi'>Ecchi</a>
    <a class='c' id='ep1key' onclick='gatea( "111aaa")' onmouseover='gateh( "111aaa")' href='gate.php'><div class= ' watch2 bc ' >1</div></a>
    <a class='c' id='ep12key' onclick='gatea( "724dcf" )' href='gate.php'><div class='watch2'>12</div></a>
  `;
  const detail = parseAnimeHeavenDetailHtml(detailHtml, 'ipjyi');
  assert.ok(detail);
  assert.equal(detail.episodes?.length, 2);
  assert.equal(detail.episodes?.[0].sankaEpisodeId, '111aaa');
  assert.equal(detail.episodes?.[1].number, 12);

  const gateHtml = `
    <!--<video><source src='https://ct.animeheaven.me/video.mp4?724dcf&bot' type='video/mp4'></video>-->
    <video><source src='https://ct.animeheaven.me/video.mp4?2c523c8cd9cc129bd13fc7407fa81220&eed' type='video/mp4'></video>
    <video><source src='https://ct.animeheaven.me/video.mp4?724dcf&token&error' type='video/mp4'></video>
    <video><source src='https://ck.animeheaven.me/video.mp4?724dcf&token&error2' type='video/mp4'></video>
    <video><source src='https://ax.animeheaven.me/video.mp4?724dcf&token' type='video/mp4'></video>
  `;
  const cleanGate = stripHtmlComments(gateHtml);
  assert.equal(cleanGate.includes('&bot'), false);
  const gate = parseAnimeHeavenGateHtml(gateHtml, '724dcf');
  assert.equal(gate.primaryUrl, 'https://ax.animeheaven.me/video.mp4?724dcf&token');
  assert.equal(gate.mirrors.length, 1);
});

test('Samehadaku Direct HTML parser ignores sidebar widgets and extracts Pixeldrain/Blogger', () => {
  const html = `
    <main>
      <article class="animpost">
        <a href="https://v1.samehadaku.si/anime/high-school-dxd-hero/">
          <img src="https://v1.samehadaku.si/wp-content/uploads/dxd.jpg" />
          <div class="title"><h2>High School DxD Hero</h2></div>
        </a>
      </article>
    </main>
    <aside>
      <article class="animpost">
        <a href="https://v1.samehadaku.si/anime/unrelated-sidebar-anime/"><h2>Unrelated</h2></a>
      </article>
    </aside>
  `;
  const hits = parseSamehadakuDirectSearchHtml(html);
  assert.equal(hits.length, 1);
  assert.equal(hits[0].slug, 'high-school-dxd-hero');

  const epHtml = `
    <h1>High School DxD Hero Episode 12</h1>
    <iframe src="https://www.blogger.com/video.g?token=abc123"></iframe>
    <a href="https://pixeldrain.com/u/g4WHAehX">Pixeldrain 720p</a>
  `;
  const ep = parseSamehadakuDirectEpisodeHtml(epHtml);
  assert.equal(ep.candidates.length, 2);
  assert.equal(ep.candidates[0].label, 'Pixeldrain HD');
  assert.equal(ep.candidates[1].label, 'Blogger Direct HD');

  const detHtml = `
    <h1 class="entry-title">High School DxD Hero</h1>
    <div class="lstepsiode"><ul><li><span class="lchx"><a href="https://v1.samehadaku.si/high-school-dxd-hero-episode-1/">Episode 1</a></span></li></ul></div>
  `;
  const det = parseSamehadakuDirectDetailHtml(detHtml, 'high-school-dxd-hero');
  assert.equal(det?.episodes?.[0]?.sankaEpisodeId, 'direct:high-school-dxd-hero-episode-1');
});

test('ComicK mappers support Manga/Manhwa/Manhua, filter explicit erotica/hentai, and extract images', () => {
  const safeManhwa = mapComickSearchEntry({
    slug: '00-solo-leveling',
    title: 'Solo Leveling',
    country: 'kr',
    year: 2018,
    bayesian_rating: 8.9,
    last_chapter: 200,
    content_rating: 'safe',
    md_covers: [{ b2key: 'abc.jpg' }],
  });
  assert.equal(safeManhwa?.mediaType, 'Manhwa');
  assert.equal(safeManhwa?.origin, 'Korean');

  assert.equal(
    isExplicitComickEntry({ title: 'Explicit Hentai Work', content_rating: 'erotica' }),
    true
  );
  assert.equal(
    mapComickSearchEntry({ slug: 'bad', title: 'Bad Work', content_rating: 'pornographic' }),
    null
  );

  const chapters = mapComickChapterList(
    [
      { hid: 'h1', chap: '1', lang: 'en', up_count: 5 },
      { hid: 'h2', chap: '1', lang: 'en', up_count: 50 },
      { hid: 'h3', chap: '2', lang: 'fr', up_count: 99 },
    ],
    'ck-00-solo-leveling',
    '00-solo-leveling'
  );
  assert.equal(chapters.length, 1);
  assert.equal(chapters[0].externalChapterId, 'ck:00-solo-leveling:h2:1');

  const imgs = extractComickImageUrls({
    chapter: { images: [{ url: 'https://cdn1.comicknew.pictures/0.webp' }] },
  });
  assert.deepEqual(imgs, ['https://cdn1.comicknew.pictures/0.webp']);

  const htmlImgs = extractComickImageUrls(
    '<script id="chapter-data" type="application/json">{"images":[{"url":"https:\\/\\/cdn2.comicknew.pictures\\/solo\\/0.webp"},{"url":"https:\\/\\/cdn2.comicknew.pictures\\/solo\\/1.webp"}]}</script>'
  );
  assert.deepEqual(htmlImgs, [
    'https://cdn2.comicknew.pictures/solo/0.webp',
    'https://cdn2.comicknew.pictures/solo/1.webp',
  ]);
});

test('Archive.org and Dailymotion scorers reject clips/reviews/spam and keep real episodes/movies', () => {
  assert.equal(
    scoreArchiveOrgDoc(
      { identifier: 'weird-anime-sex', title: 'WEIRD ANIME SEX! (Review)', mediatype: 'movies', downloads: 9000 },
      ['Shimoneta']
    ),
    0
  );
  assert.ok(
    scoreArchiveOrgDoc(
      { identifier: 'high-school-dxd-sub', title: 'High School DxD', mediatype: 'movies', downloads: 50000 },
      ['High School DxD']
    ) >= 90
  );
  assert.equal(
    pickArchiveOrgEpisodeFile(
      [
        { name: 'High School DxD 01.mp4', size: 139000000 },
        { name: 'High School DxD 01.ia.mp4', size: 139000000 },
        { name: 'High School DxD 02.mp4', size: 133000000 },
      ],
      2,
      false
    ),
    'High School DxD 02.mp4'
  );

  assert.equal(
    scoreDailymotionEpisode(
      { id: 'x1', title: 'First Reaction: Shimoneta Episode 1', duration: 600 },
      ['Shimoneta'],
      1,
      false
    ),
    0
  );
  assert.equal(
    scoreDailymotionEpisode(
      { id: 'x2', title: 'Doraemon (2005) Episode 1', duration: 32 },
      ['Doraemon (2005)', 'Doraemon'],
      1,
      false
    ),
    0
  );
  assert.ok(
    scoreDailymotionEpisode(
      { id: 'x3', title: 'Doraemon (2005) Episode 1 English Sub', duration: 620 },
      ['Doraemon (2005)', 'Doraemon'],
      1,
      false
    ) >= 80
  );
});

test('Failover helpers skip active/failed mirrors and deduplicate excluded providers', () => {
  const untried = collectUntriedMirrors(
    [
      {
        title: '720p',
        serverList: [
          { title: 'Nakama 720p', serverId: 's1' },
          { title: 'Pixeldrain HD', serverId: 's2' },
        ],
      },
      {
        title: '1080p',
        serverList: [{ title: 'Direct MP4', serverId: 's3' }],
      },
    ],
    '720p · Nakama 720p',
    new Set(['s2'])
  );
  assert.equal(untried.length, 1);
  assert.equal(untried[0].serverId, 's3');
  assert.equal(buildExcludeProviderParam(['Samehadaku', 'samehadaku', 'animeheaven', '']), 'samehadaku,animeheaven');
});
