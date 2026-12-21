import assert from 'node:assert/strict';
import test from 'node:test';
import {
  MAX_CUSTOM_AVATAR_URL_CHARS,
  MAX_CUSTOM_BANNER_URL_CHARS,
  MAX_CUSTOMIZATION_PAYLOAD_CHARS,
  fitProfileMediaToPayloadBudget,
  isCloudSafeProfileMediaUrl,
  mergeProfileMediaUrl,
  sanitizeProfileMediaUrl,
} from './profileMedia';

test('sanitizeProfileMediaUrl accepts https, http, local assets, and compact base64 images', () => {
  assert.equal(
    sanitizeProfileMediaUrl('https://s4.anilist.co/file/avatar.jpg', MAX_CUSTOM_AVATAR_URL_CHARS),
    'https://s4.anilist.co/file/avatar.jpg'
  );
  assert.equal(
    sanitizeProfileMediaUrl('/api/artwork/demo.svg?title=Test', MAX_CUSTOM_AVATAR_URL_CHARS),
    '/api/artwork/demo.svg?title=Test'
  );
  const tinyWebp = 'data:image/webp;base64,UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA=';
  assert.equal(sanitizeProfileMediaUrl(tinyWebp, MAX_CUSTOM_AVATAR_URL_CHARS), tinyWebp);
});

test('sanitizeProfileMediaUrl rejects unsafe schemes and oversized data URLs', () => {
  assert.equal(sanitizeProfileMediaUrl('javascript:alert(1)'), '');
  assert.equal(sanitizeProfileMediaUrl('data:text/html;base64,PHNjcmlwdD4='), '');
  assert.equal(sanitizeProfileMediaUrl('data:image/svg+xml;base64,PHN2Zz4='), '');
  const hugeData = `data:image/jpeg;base64,${'A'.repeat(MAX_CUSTOM_BANNER_URL_CHARS + 50)}`;
  assert.equal(sanitizeProfileMediaUrl(hugeData, MAX_CUSTOM_BANNER_URL_CHARS), '');
  assert.equal(isCloudSafeProfileMediaUrl(hugeData, 'banner'), false);
});

test('fitProfileMediaToPayloadBudget trims oversized inline data URLs while preserving https URLs', () => {
  const bigBanner = `data:image/jpeg;base64,${'B'.repeat(18000)}`;
  const bigAvatar = `data:image/jpeg;base64,${'C'.repeat(14000)}`;
  const input = {
    discordProfile: {
      customPhotoUrl: bigAvatar,
      customBannerUrl: bigBanner,
    },
    pad: 'x'.repeat(2000),
  };
  const fitted = fitProfileMediaToPayloadBudget(input, MAX_CUSTOMIZATION_PAYLOAD_CHARS);
  assert.equal(fitted.discordProfile.customBannerUrl, '');
  assert.ok(JSON.stringify(fitted).length <= MAX_CUSTOMIZATION_PAYLOAD_CHARS);
});

test('mergeProfileMediaUrl respects explicit empty clear and falls back when undefined', () => {
  assert.equal(mergeProfileMediaUrl('', 'https://example.com/old.jpg', 500), '');
  assert.equal(
    mergeProfileMediaUrl(undefined, 'https://example.com/saved.jpg', 500),
    'https://example.com/saved.jpg'
  );
  assert.equal(
    mergeProfileMediaUrl('https://example.com/new.jpg', 'https://example.com/old.jpg', 500),
    'https://example.com/new.jpg'
  );
});
