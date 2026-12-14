import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseWeebCentralSearchHtml,
  parseWeebCentralChapterListHtml,
  parseWeebCentralChapterImagesHtml,
  parseMangaPillSearchHtml,
  parseMangaPillChapterListHtml,
  parseMangaPillChapterImagesHtml,
} from './weebCentralMapper.ts';

test('parseWeebCentralSearchHtml parses series, cover, and mediaType correctly', () => {
  const html = `<article><a href="https://weebcentral.com/series/01J76XYCPSY3C4BNPBRY8JMCBE/Solo-Leveling"><img src="https://temp.compsci88.com/cover/fallback/01J76XYCPSY3C4BNPBRY8JMCBE.jpg" alt="Solo Leveling cover"></a><span>Manhwa</span></article>`;
  const hits = parseWeebCentralSearchHtml(html);
  assert.equal(hits.length, 1);
  assert.equal(hits[0].seriesId, '01J76XYCPSY3C4BNPBRY8JMCBE');
  assert.equal(hits[0].title, 'Solo Leveling');
  assert.equal(hits[0].mediaType, 'Manhwa');
  assert.ok(hits[0].coverUrl.includes('01J76XYCPSY3C4BNPBRY8JMCBE'));
});

test('parseWeebCentralChapterListHtml parses and sorts English HD chapter links ascending', () => {
  const html = `<a href="/chapters/CH2"><span class="">Episode 2</span></a><a href="/chapters/CH1"><span class="">Episode 1</span></a>`;
  const chs = parseWeebCentralChapterListHtml(html, 'series1');
  assert.equal(chs.length, 2);
  assert.equal(chs[0].number, 1);
  assert.equal(chs[0].externalChapterId, 'wc:CH1');
  assert.equal(chs[1].number, 2);
  assert.equal(chs[1].externalChapterId, 'wc:CH2');
  assert.ok(chs[0].language.includes('English'));
});

test('parseWeebCentralChapterImagesHtml extracts full HD PNG/JPG chapter pages without static badges', () => {
  const html = `<img src="/static/images/chapter-badge.svg"><img src="https://hot.planeptune.us/manga/TBATE/0001-001.png"><img src="https://hot.planeptune.us/manga/TBATE/0001-002.png">`;
  const imgs = parseWeebCentralChapterImagesHtml(html);
  assert.deepEqual(imgs, [
    'https://hot.planeptune.us/manga/TBATE/0001-001.png',
    'https://hot.planeptune.us/manga/TBATE/0001-002.png',
  ]);
});

test('MangaPill English HD parsers extract series, chapters, and pages cleanly', () => {
  const searchHtml = `<a href="/manga/368/solo-leveling"><img data-src="https://cdn.readdetectiveconan.com/cover.jpg" alt="Solo Leveling"></a><div class="mt-3 font-black">Solo Leveling</div>`;
  const hits = parseMangaPillSearchHtml(searchHtml);
  assert.equal(hits.length, 1);
  assert.equal(hits[0].mangaPath, '/manga/368/solo-leveling');
  assert.equal(hits[0].title, 'Solo Leveling');

  const chHtml = `<a href="/chapters/368-10002000/solo-leveling-chapter-2">Chapter 2</a><a href="/chapters/368-10001000/solo-leveling-chapter-1">Chapter 1</a>`;
  const chs = parseMangaPillChapterListHtml(chHtml, '368');
  assert.equal(chs.length, 2);
  assert.equal(chs[0].number, 1);
  assert.equal(chs[0].externalChapterId, 'mp:/chapters/368-10001000/solo-leveling-chapter-1');

  const imgs = parseMangaPillChapterImagesHtml(
    `<img data-src="https://cdn.readdetectiveconan.com/file/mangap/368/10001000/1.jpg">`
  );
  assert.deepEqual(imgs, ['https://cdn.readdetectiveconan.com/file/mangap/368/10001000/1.jpg']);
});
