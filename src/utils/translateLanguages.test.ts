import test from 'node:test';
import assert from 'node:assert/strict';
import {
  WORLD_TRANSLATE_LANGUAGES,
  cleanSubtitleMarkerArtifacts,
  findTranslateLanguage,
  isValidTranslateLangCode,
  normalizeLocalizedDigits,
  normalizeTranslateLangCode,
  searchTranslateLanguages,
  splitTranslatedChunk,
} from './translateLanguages';

test('WORLD_TRANSLATE_LANGUAGES exposes 100+ world languages with accurate search and code normalization', () => {
  assert.equal(WORLD_TRANSLATE_LANGUAGES.length >= 100, true);
  assert.equal(normalizeTranslateLangCode('Bangla'), 'bn');
  assert.equal(normalizeTranslateLangCode('pt-BR'), 'pt');
  assert.equal(normalizeTranslateLangCode('zh'), 'zh-CN');
  assert.equal(isValidTranslateLangCode('bn'), true);
  assert.equal(isValidTranslateLangCode('zh-CN'), true);
  assert.equal(isValidTranslateLangCode('pt'), true);
  assert.equal(isValidTranslateLangCode('invalid_code_123'), false);

  const bn = findTranslateLanguage('bn');
  assert.equal(bn.nativeName, 'বাংলা');

  const banglaMatches = searchTranslateLanguages('bangla');
  assert.equal(banglaMatches[0]?.code, 'bn');

  const nativeMatches = searchTranslateLanguages('বাংলা');
  assert.equal(nativeMatches[0]?.code, 'bn');

  const ptMatches = searchTranslateLanguages('portug');
  assert.equal(ptMatches[0]?.code, 'pt');

  const swMatches = searchTranslateLanguages('swahili');
  assert.equal(swMatches[0]?.code, 'sw');
});

test('normalizeLocalizedDigits and splitTranslatedChunk recover exact cue alignment across Bengali, Hindi, and Arabic numerals', () => {
  assert.equal(normalizeLocalizedDigits('<<০>> হ্যালো <<১>> দুনিয়া'), '<<0>> হ্যালো <<1>> দুনিয়া');
  assert.equal(normalizeLocalizedDigits('[[SRK_०]] नमस्ते [[SRK_१]]'), '[[SRK_0]] नमस्ते [[SRK_1]]');
  assert.equal(normalizeLocalizedDigits('<<٠>> مرحبا <<١>>'), '<<0>> مرحبا <<1>>');

  const bnPayload = '<<০>> তুমি কি প্রস্তুত?\n<<১>> চলো শুরু করি!\n<<২>> সাবধান থেকো।';
  const bnParsed = splitTranslatedChunk(bnPayload, 3, ['Are you ready?', 'Let us start!', 'Be careful.']);
  assert.equal(bnParsed.matchedCount, 3);
  assert.deepEqual(bnParsed.lines, ['তুমি কি প্রস্তুত?', 'চলো শুরু করি!', 'সাবধান থেকো।']);

  // Pure newline fallback without markers
  const ptToEn = 'Good morning everyone.\nWe must protect the village.';
  const enParsed = splitTranslatedChunk(ptToEn, 2, ['Bom dia a todos.', 'Devemos proteger a vila.']);
  assert.equal(enParsed.matchedCount, 2);
  assert.deepEqual(enParsed.lines, ['Good morning everyone.', 'We must protect the village.']);

  assert.equal(cleanSubtitleMarkerArtifacts('[[SRK_0]] Hello world'), 'Hello world');
  assert.equal(cleanSubtitleMarkerArtifacts('<<১২>> বাংলা লাইন'), 'বাংলা লাইন');
});
