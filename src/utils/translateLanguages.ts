export interface TranslateLanguageOption {
  code: string;
  name: string;
  nativeName: string;
  popular?: boolean;
}

export const WORLD_TRANSLATE_LANGUAGES: TranslateLanguageOption[] = [
  { code: 'bn', name: 'Bengali (Bangla)', nativeName: 'বাংলা', popular: true },
  { code: 'en', name: 'English', nativeName: 'English', popular: true },
  { code: 'hi', name: 'Hindi', nativeName: 'हिन्दी', popular: true },
  { code: 'ur', name: 'Urdu', nativeName: 'اردو', popular: true },
  { code: 'ar', name: 'Arabic', nativeName: 'العربية', popular: true },
  { code: 'id', name: 'Indonesian', nativeName: 'Bahasa Indonesia', popular: true },
  { code: 'es', name: 'Spanish', nativeName: 'Español', popular: true },
  { code: 'pt', name: 'Portuguese', nativeName: 'Português', popular: true },
  { code: 'fr', name: 'French', nativeName: 'Français', popular: true },
  { code: 'ja', name: 'Japanese', nativeName: '日本語', popular: true },
  { code: 'ko', name: 'Korean', nativeName: '한국어', popular: true },
  { code: 'ru', name: 'Russian', nativeName: 'Русский', popular: true },
  { code: 'de', name: 'German', nativeName: 'Deutsch', popular: true },
  { code: 'tr', name: 'Turkish', nativeName: 'Türkçe', popular: true },
  { code: 'vi', name: 'Vietnamese', nativeName: 'Tiếng Việt', popular: true },
  { code: 'th', name: 'Thai', nativeName: 'ไทย', popular: true },
  { code: 'zh-CN', name: 'Chinese (Simplified)', nativeName: '简体中文', popular: true },
  { code: 'zh-TW', name: 'Chinese (Traditional)', nativeName: '繁體中文' },
  { code: 'it', name: 'Italian', nativeName: 'Italiano' },
  { code: 'ms', name: 'Malay', nativeName: 'Bahasa Melayu' },
  { code: 'tl', name: 'Filipino (Tagalog)', nativeName: 'Tagalog' },
  { code: 'fa', name: 'Persian (Farsi)', nativeName: 'فارسی' },
  { code: 'ta', name: 'Tamil', nativeName: 'தமிழ்' },
  { code: 'te', name: 'Telugu', nativeName: 'తెలుగు' },
  { code: 'mr', name: 'Marathi', nativeName: 'मराठी' },
  { code: 'gu', name: 'Gujarati', nativeName: 'ગુજરાતી' },
  { code: 'pa', name: 'Punjabi', nativeName: 'ਪੰਜਾਬੀ' },
  { code: 'ml', name: 'Malayalam', nativeName: 'മലയാളം' },
  { code: 'kn', name: 'Kannada', nativeName: 'ಕನ್ನಡ' },
  { code: 'as', name: 'Assamese', nativeName: 'অসমীয়া' },
  { code: 'or', name: 'Odia (Oriya)', nativeName: 'ଓଡ଼ିଆ' },
  { code: 'ne', name: 'Nepali', nativeName: 'नेपाली' },
  { code: 'si', name: 'Sinhala', nativeName: 'සිංහල' },
  { code: 'my', name: 'Myanmar (Burmese)', nativeName: 'မြန်မာစာ' },
  { code: 'km', name: 'Khmer', nativeName: 'ខ្មែរ' },
  { code: 'lo', name: 'Lao', nativeName: 'ລາວ' },
  { code: 'pl', name: 'Polish', nativeName: 'Polski' },
  { code: 'nl', name: 'Dutch', nativeName: 'Nederlands' },
  { code: 'uk', name: 'Ukrainian', nativeName: 'Українська' },
  { code: 'ro', name: 'Romanian', nativeName: 'Română' },
  { code: 'el', name: 'Greek', nativeName: 'Ελληνικά' },
  { code: 'cs', name: 'Czech', nativeName: 'Čeština' },
  { code: 'sk', name: 'Slovak', nativeName: 'Slovenčina' },
  { code: 'hu', name: 'Hungarian', nativeName: 'Magyar' },
  { code: 'sv', name: 'Swedish', nativeName: 'Svenska' },
  { code: 'no', name: 'Norwegian', nativeName: 'Norsk' },
  { code: 'da', name: 'Danish', nativeName: 'Dansk' },
  { code: 'fi', name: 'Finnish', nativeName: 'Suomi' },
  { code: 'bg', name: 'Bulgarian', nativeName: 'Български' },
  { code: 'hr', name: 'Croatian', nativeName: 'Hrvatski' },
  { code: 'sr', name: 'Serbian', nativeName: 'Српски' },
  { code: 'bs', name: 'Bosnian', nativeName: 'Bosanski' },
  { code: 'sl', name: 'Slovenian', nativeName: 'Slovenščina' },
  { code: 'lt', name: 'Lithuanian', nativeName: 'Lietuvių' },
  { code: 'lv', name: 'Latvian', nativeName: 'Latviešu' },
  { code: 'et', name: 'Estonian', nativeName: 'Eesti' },
  { code: 'iw', name: 'Hebrew', nativeName: 'עברית' },
  { code: 'ps', name: 'Pashto', nativeName: 'پښتو' },
  { code: 'ku', name: 'Kurdish', nativeName: 'Kurdî' },
  { code: 'sd', name: 'Sindhi', nativeName: 'سنڌي' },
  { code: 'az', name: 'Azerbaijani', nativeName: 'Azərbaycan' },
  { code: 'kk', name: 'Kazakh', nativeName: 'Қазақша' },
  { code: 'uz', name: 'Uzbek', nativeName: 'Oʻzbekcha' },
  { code: 'ky', name: 'Kyrgyz', nativeName: 'Кыргызча' },
  { code: 'tg', name: 'Tajik', nativeName: 'Тоҷикӣ' },
  { code: 'tk', name: 'Turkmen', nativeName: 'Türkmen' },
  { code: 'mn', name: 'Mongolian', nativeName: 'Монгол' },
  { code: 'ka', name: 'Georgian', nativeName: 'ქართული' },
  { code: 'hy', name: 'Armenian', nativeName: 'Հայերեն' },
  { code: 'sq', name: 'Albanian', nativeName: 'Shqip' },
  { code: 'mk', name: 'Macedonian', nativeName: 'Македонски' },
  { code: 'be', name: 'Belarusian', nativeName: 'Беларуская' },
  { code: 'ca', name: 'Catalan', nativeName: 'Català' },
  { code: 'eu', name: 'Basque', nativeName: 'Euskara' },
  { code: 'gl', name: 'Galician', nativeName: 'Galego' },
  { code: 'ga', name: 'Irish', nativeName: 'Gaeilge' },
  { code: 'cy', name: 'Welsh', nativeName: 'Cymraeg' },
  { code: 'is', name: 'Icelandic', nativeName: 'Íslenska' },
  { code: 'mt', name: 'Maltese', nativeName: 'Malti' },
  { code: 'af', name: 'Afrikaans', nativeName: 'Afrikaans' },
  { code: 'sw', name: 'Swahili', nativeName: 'Kiswahili' },
  { code: 'am', name: 'Amharic', nativeName: 'አማርኛ' },
  { code: 'so', name: 'Somali', nativeName: 'Soomaali' },
  { code: 'ha', name: 'Hausa', nativeName: 'Hausa' },
  { code: 'yo', name: 'Yoruba', nativeName: 'Yorùbá' },
  { code: 'ig', name: 'Igbo', nativeName: 'Igbo' },
  { code: 'zu', name: 'Zulu', nativeName: 'isiZulu' },
  { code: 'xh', name: 'Xhosa', nativeName: 'isiXhosa' },
  { code: 'jw', name: 'Javanese', nativeName: 'Basa Jawa' },
  { code: 'su', name: 'Sundanese', nativeName: 'Basa Sunda' },
  { code: 'ceb', name: 'Cebuano', nativeName: 'Cebuano' },
  { code: 'bho', name: 'Bhojpuri', nativeName: 'भोजपुरी' },
  { code: 'mai', name: 'Maithili', nativeName: 'मैथिली' },
  { code: 'sa', name: 'Sanskrit', nativeName: 'संस्कृतम्' },
  { code: 'tt', name: 'Tatar', nativeName: 'Татарча' },
  { code: 'ug', name: 'Uyghur', nativeName: 'ئۇيغۇرچە' },
  { code: 'la', name: 'Latin', nativeName: 'Latina' },
  { code: 'eo', name: 'Esperanto', nativeName: 'Esperanto' },
  { code: 'ht', name: 'Haitian Creole', nativeName: 'Kreyòl Ayisyen' },
  { code: 'mi', name: 'Maori', nativeName: 'Māori' },
  { code: 'sm', name: 'Samoan', nativeName: 'Gagana Sāmoa' },
  { code: 'haw', name: 'Hawaiian', nativeName: 'ʻŌlelo Hawaiʻi' },
  { code: 'yi', name: 'Yiddish', nativeName: 'ייִדיש' },
  { code: 'lb', name: 'Luxembourgish', nativeName: 'Lëtzebuergesch' },
  { code: 'fy', name: 'Frisian', nativeName: 'Frysk' },
];

export const POPULAR_TRANSLATE_LANGUAGES = WORLD_TRANSLATE_LANGUAGES.filter((l) => l.popular);

const ALIAS_MAP: Record<string, string> = {
  bangla: 'bn',
  bengali: 'bn',
  he: 'iw',
  'pt-br': 'pt',
  'pt-pt': 'pt',
  pb: 'pt',
  zh: 'zh-CN',
  cn: 'zh-CN',
  jp: 'ja',
  kr: 'ko',
  fil: 'tl',
};

export function normalizeTranslateLangCode(raw: string): string {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return 'en';
  const lower = trimmed.toLowerCase();
  if (ALIAS_MAP[lower]) return ALIAS_MAP[lower];
  const exact = WORLD_TRANSLATE_LANGUAGES.find(
    (l) => l.code.toLowerCase() === lower || l.name.toLowerCase() === lower || l.nativeName.toLowerCase() === lower
  );
  if (exact) return exact.code;
  if (/^[a-z]{2,3}(-[a-z]{2,4})?$/i.test(trimmed)) {
    const [base, region] = trimmed.split('-');
    return region ? `${base.toLowerCase()}-${region.toUpperCase()}` : base.toLowerCase();
  }
  return 'en';
}

export function isValidTranslateLangCode(raw: string): boolean {
  const trimmed = String(raw || '').trim();
  return /^[a-z]{2,3}(-[a-zA-Z]{2,4})?$/.test(trimmed);
}

export function findTranslateLanguage(code: string): TranslateLanguageOption {
  const norm = normalizeTranslateLangCode(code);
  const found = WORLD_TRANSLATE_LANGUAGES.find(
    (l) => l.code.toLowerCase() === norm.toLowerCase()
  );
  if (found) return found;
  return { code: norm, name: norm.toUpperCase(), nativeName: norm.toUpperCase() };
}

export function searchTranslateLanguages(query: string): TranslateLanguageOption[] {
  const q = String(query || '').trim().toLowerCase();
  if (!q) return WORLD_TRANSLATE_LANGUAGES;
  const startsWith: TranslateLanguageOption[] = [];
  const contains: TranslateLanguageOption[] = [];
  for (const lang of WORLD_TRANSLATE_LANGUAGES) {
    const codeL = lang.code.toLowerCase();
    const nameL = lang.name.toLowerCase();
    const nativeL = lang.nativeName.toLowerCase();
    if (codeL === q || nameL.startsWith(q) || nativeL.startsWith(q)) {
      startsWith.push(lang);
    } else if (codeL.includes(q) || nameL.includes(q) || nativeL.includes(q)) {
      contains.push(lang);
    }
  }
  return [...startsWith, ...contains];
}

const UNICODE_ZERO_BASES = [
  0x09e6, // Bengali ০-৯
  0x0966, // Devanagari ०-९
  0x0660, // Arabic-Indic ٠-٩
  0x06f0, // Eastern Arabic / Persian ۰-۹
  0x0e50, // Thai ๐-๙
  0x1040, // Myanmar ၀-၉
  0x17e0, // Khmer ០-៩
  0x0a66, // Gurmukhi ੦-੯
  0x0ae6, // Gujarati ૦-૯
  0x0b66, // Oriya ୦-୯
  0x0be6, // Tamil ௦-௯
  0x0c66, // Telugu ౦-౯
  0x0ce6, // Kannada ೦-೯
  0x0d66, // Malayalam ൦-൯
  0xff10, // Fullwidth ０-９
];

export function normalizeLocalizedDigits(input: string): string {
  let out = '';
  for (let i = 0; i < input.length; i++) {
    const code = input.charCodeAt(i);
    let mapped = false;
    for (let b = 0; b < UNICODE_ZERO_BASES.length; b++) {
      const zero = UNICODE_ZERO_BASES[b];
      if (code >= zero && code <= zero + 9) {
        out += String(code - zero);
        mapped = true;
        break;
      }
    }
    if (!mapped) {
      out += input[i];
    }
  }
  return out;
}

export function cleanSubtitleMarkerArtifacts(text: string): string {
  return text
    .replace(/\[\[\s*(?:SRK|এসআরকে|एसआरके|Q|S)?[\s_:-]*[0-9\u09e6-\u09ef\u0966-\u096f\u0660-\u0669\u06f0-\u06f9]+\s*\]\]/gi, '')
    .replace(/(?:^|\s)<<\s*[0-9\u09e6-\u09ef\u0966-\u096f\u0660-\u0669\u06f0-\u06f9]+\s*>>\s*/g, '')
    .replace(/^\s*#\s*[0-9\u09e6-\u09ef\u0966-\u096f\u0660-\u0669\u06f0-\u06f9]+\s*[:.)-]\s*/g, '')
    .trim();
}

/**
 * Splits a translated multi-cue payload back into exact 1:1 cue indices.
 * Supports sentinel markers (even if digits were localized to Bangla/Hindi/Arabic),
 * separator tokens, and clean newline alignment.
 */
export function splitTranslatedChunk(
  translatedFull: string,
  expectedCount: number,
  fallbackLines: string[]
): { lines: string[]; matchedCount: number } {
  const normalizedFull = normalizeLocalizedDigits(translatedFull || '');
  const out = [...fallbackLines];
  if (!normalizedFull.trim() || expectedCount <= 0) {
    return { lines: out, matchedCount: 0 };
  }

  // Strategy 1: Match <<N>> or [[...N]] indexed sentinels (after normalizing localized digits!)
  const markerRegex = /(?:<<\s*(\d+)\s*>>|\[\[\s*(?:SRK|এসআরকে|एसआरके|S)?[\s_:-]*(\d+)\s*\]\])/gi;
  const matches: Array<{ idx: number; start: number; end: number }> = [];
  let m: RegExpExecArray | null;
  while ((m = markerRegex.exec(normalizedFull)) !== null) {
    const idx = Number(m[1] ?? m[2]);
    if (Number.isInteger(idx) && idx >= 0 && idx < expectedCount) {
      matches.push({ idx, start: m.index, end: m.index + m[0].length });
    }
  }

  if (matches.length >= Math.max(1, Math.floor(expectedCount * 0.5))) {
    let matchedCount = 0;
    for (let i = 0; i < matches.length; i++) {
      const cur = matches[i];
      const next = matches[i + 1];
      const slice = cleanSubtitleMarkerArtifacts(
        normalizedFull.slice(cur.end, next ? next.start : normalizedFull.length)
      );
      if (slice) {
        out[cur.idx] = slice;
        matchedCount++;
      }
    }
    if (matchedCount > 0) {
      return { lines: out, matchedCount };
    }
  }

  // Strategy 2: Match explicit line-separator token "§§§" or "|||"
  const sepParts = translatedFull
    .split(/\s*(?:§§§|\|\|\||###)\s*/)
    .map((s) => cleanSubtitleMarkerArtifacts(s))
    .filter(Boolean);
  if (sepParts.length === expectedCount) {
    return { lines: sepParts, matchedCount: expectedCount };
  }

  // Strategy 3: Exact newline-aligned fallback
  const splitLines = translatedFull
    .split(/\r?\n/)
    .map((s) => cleanSubtitleMarkerArtifacts(s))
    .filter(Boolean);
  if (splitLines.length === expectedCount) {
    return { lines: splitLines, matchedCount: expectedCount };
  }
  if (splitLines.length > 0 && Math.abs(splitLines.length - expectedCount) <= 2) {
    let matchedCount = 0;
    for (let i = 0; i < Math.min(splitLines.length, expectedCount); i++) {
      if (splitLines[i]) {
        out[i] = splitLines[i];
        matchedCount++;
      }
    }
    return { lines: out, matchedCount };
  }

  return { lines: out, matchedCount: 0 };
}
