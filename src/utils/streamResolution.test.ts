import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getProviderFromId,
  parseAnimeIndoSearchHtml,
  scoreTitleMatch,
  isFrameBlockedStreamUrl,
} from './sankaMapper.ts';
import {
  scoreCandidateAgainstVariants,
} from './titleResolver.ts';
import {
  scoreArchiveOrgDoc,
  pickArchiveOrgEpisodeFile,
} from './globalProviders.ts';
import { sanitizeAdNetworkConfig } from './customization.ts';

test('getProviderFromId detects animeheaven, oploverz, and samehadaku IDs cleanly', () => {
  assert.equal(getProviderFromId('ah-62reo'), 'animeheaven');
  assert.equal(getProviderFromId('animeheaven-abc123'), 'animeheaven');
  assert.equal(getProviderFromId('op-jujutsu-kaisen'), 'oploverz');
  assert.equal(getProviderFromId('shd-solo-leveling'), 'samehadaku');
});

test('scoreTitleMatch evaluates Jujutsu Kaisen titles accurately', () => {
  const exactScore = scoreTitleMatch('JUJUTSU KAISEN', 'JUJUTSU KAISEN');
  assert.equal(exactScore, 100);
});

test('parseAnimeIndoSearchHtml extracts anime slugs and titles correctly', () => {
  const html = `
    <div class="otable">
      <a href="/anime/jujutsu-kaisen-tv/">Jujutsu Kaisen (TV)</a>
    </div>
  `;
  const hits = parseAnimeIndoSearchHtml(html);
  assert.equal(hits.length, 1);
  assert.equal(hits[0].slug, 'jujutsu-kaisen-tv');
  assert.equal(hits[0].title, 'Jujutsu Kaisen (TV)');
});

test('Archive.org scorers and file pickers select correct episodes and reject mismatches', () => {
  const variants = ['JUJUTSU KAISEN', 'Jujutsu Kaisen (TV)'];
  const validEp1Score = scoreArchiveOrgDoc(
    { identifier: 'jjk-tv-ep1', title: 'Jujutsu Kaisen Episode 1', downloads: 5000 },
    variants
  );
  assert.equal(validEp1Score > 0, true);

  const pickedEp1 = pickArchiveOrgEpisodeFile(
    [
      { name: 'Jujutsu_Kaisen_Episode_06.mp4', size: 120000000 },
      { name: 'Jujutsu_Kaisen_Episode_01.mp4', size: 120000000 },
    ],
    1,
    false
  );
  assert.equal(pickedEp1, 'Jujutsu_Kaisen_Episode_01.mp4');

  const onlyEp6 = pickArchiveOrgEpisodeFile(
    [{ name: 'Jujutsu_Kaisen_Episode_06.mp4', size: 120000000 }],
    1,
    false
  );
  assert.equal(onlyEp6, null);
});

test('sanitizeAdNetworkConfig and isFrameBlockedStreamUrl block X-Frame-Options denied origins like arena.ai', () => {
  const sanitized = sanitizeAdNetworkConfig({
    enabled: true,
    directAdUrl: 'https://arena.ai/',
    bannerImageUrl: '',
  });
  assert.equal(sanitized.directAdUrl, '');
  assert.equal(isFrameBlockedStreamUrl('https://arena.ai/'), true);
});
