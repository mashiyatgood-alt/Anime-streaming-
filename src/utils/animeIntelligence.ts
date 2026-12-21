import type { MediaItem } from '../types/media';

export type AnimeNewsCategory =
  | 'all'
  | 'updates'
  | 'news'
  | 'events'
  | 'facts'
  | 'myths'
  | 'theories';

export interface AnimeNewsArticle {
  id: string;
  category: AnimeNewsCategory;
  title: string;
  titleBn: string;
  hook: string;
  hookBn: string;
  summary: string;
  summaryBn: string;
  deepAnalysis: string;
  deepAnalysisBn: string;
  imageUrl: string;
  sourceLabel: string;
  publishedAt: string;
  publishedAtMs?: number;
  readMinutes: number;
  tags: string[];
  linkedTitle?: string;
  externalUrl?: string;
  isLiveWire?: boolean;
  poll?: {
    question: string;
    questionBn: string;
    optionA: string;
    optionABn: string;
    optionB: string;
    optionBBn: string;
    votesA: number;
    votesB: number;
  };
}

function decodeHtmlEntities(raw: string): string {
  return raw
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#0*39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeSeriesMatchKey(raw: string): string {
  return String(raw || '')
    .toLowerCase()
    .replace(/['"`’‘:!?.,\-_/()[\]]+/g, ' ')
    .replace(/\b(season|part|cour|anime|manga|manhwa|manhua|film|movie|the|tv|ova|ona)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Matches an article's linkedTitle strictly against a resolved map or media pool.
 * NEVER falls back to an unrelated anime's image from a random index.
 */
export function findStrictMatchedArtwork(
  linkedTitle: string | undefined,
  title: string,
  resolvedArtworkMap: Record<string, string>,
  mediaPool: MediaItem[] = []
): string | null {
  const candidates = [linkedTitle, title].filter(
    (s): s is string => typeof s === 'string' && s.trim().length >= 2
  );

  for (const rawCandidate of candidates) {
    const exactKey = rawCandidate.trim().toLowerCase();
    if (resolvedArtworkMap[exactKey]) {
      return resolvedArtworkMap[exactKey];
    }
    const normKey = normalizeSeriesMatchKey(rawCandidate);
    if (normKey && resolvedArtworkMap[normKey]) {
      return resolvedArtworkMap[normKey];
    }
  }

  for (const rawCandidate of candidates) {
    const normCandidate = normalizeSeriesMatchKey(rawCandidate);
    if (!normCandidate || normCandidate.length < 3) continue;
    for (const item of mediaPool) {
      const itemNorm = normalizeSeriesMatchKey(item.title);
      if (!itemNorm || itemNorm.length < 3) continue;
      if (
        itemNorm === normCandidate ||
        (normCandidate.length >= 5 && itemNorm.includes(normCandidate)) ||
        (itemNorm.length >= 5 && normCandidate.includes(itemNorm))
      ) {
        const img = item.bannerUrl || item.coverUrl;
        if (img && img.startsWith('http')) {
          return img;
        }
      }
    }
  }

  return null;
}

export function extractSeriesTitleFromHeadline(headline: string): string {
  const cleaned = headline
    .replace(/^['"“”‘’]+/, '')
    .replace(
      /\s+(?:Anime|Manga|Manhwa|Manhua|Film|Movie|Live-Action|Season\s+\d+|Part\s+\d+|2nd\s+Season|3rd\s+Season|Video|Trailer|Teaser|Visual|Key\s+Visual|Opens|Gets|Reveals|Ends|Launches|Announces|Premieres|Streams|Casts|Adds|Debuts|Returns|Celebrates|Inspires|Goes|Enters|Hiatus|Resumes|Reaches|Tops).*$/i,
      ''
    )
    .replace(/['"“”‘’:,]+$/, '')
    .trim();
  if (cleaned.length >= 3 && cleaned.length <= 68) return cleaned;
  return headline.split(/[:–—|]/)[0].trim().slice(0, 56);
}

export function parseAnnRssNewsXml(
  xml: string,
  resolvedArtworkMap: Record<string, string> = {}
): AnimeNewsArticle[] {
  if (!xml || typeof xml !== 'string') return [];
  const items: AnimeNewsArticle[] = [];
  const itemMatches = xml.match(/<item\b[\s\S]*?<\/item>/gi) || [];

  for (let i = 0; i < itemMatches.length && items.length < 16; i++) {
    const block = itemMatches[i];
    const titleMatch = block.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);
    const linkMatch = block.match(/<link\b[^>]*>([\s\S]*?)<\/link>/i);
    const descMatch = block.match(/<description\b[^>]*>([\s\S]*?)<\/description>/i);
    const dateMatch = block.match(/<pubDate\b[^>]*>([\s\S]*?)<\/pubDate>/i);
    const mediaThumbMatch = block.match(
      /<(?:media:thumbnail|media:content|enclosure)[^>]+url=["'](https?:\/\/[^"']+)["']/i
    );

    const title = decodeHtmlEntities(titleMatch?.[1] || '');
    const link = decodeHtmlEntities(linkMatch?.[1] || '');
    const summary = decodeHtmlEntities(descMatch?.[1] || '').slice(0, 280);
    if (!title || title.length < 8) continue;

    const cleanSeriesGuess = extractSeriesTitleFromHeadline(title);
    const parsedDate = dateMatch?.[1] ? new Date(decodeHtmlEntities(dateMatch[1])) : new Date();
    const validMs = Number.isFinite(parsedDate.getTime()) ? parsedDate.getTime() : Date.now();

    const matchedImg =
      mediaThumbMatch?.[1] ||
      findStrictMatchedArtwork(cleanSeriesGuess, title, resolvedArtworkMap) ||
      '';

    const isEvent = /expo|convention|festival|concert|stage|premiere event|exhibition|panel/i.test(
      title
    );
    const isUpdate =
      /season|sequel|casting|trailer|teaser|visual|premiere|debut|streams|manga|manhwa|chapter|volume/i.test(
        title
      );

    items.push({
      id: `news-ann-${validMs}-${i}-${title.slice(0, 18).toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
      category: isEvent ? 'events' : isUpdate ? 'updates' : 'news',
      title,
      titleBn: `লাইভ অ্যানিমে নিউজ: ${title}`,
      hook: summary || 'Breaking live industry report from Anime News Network.',
      hookBn: summary || 'অ্যানিমে নিউজ নেটওয়ার্ক থেকে একদম তাজা লাইভ সংবাদ।',
      summary:
        summary ||
        `${title}. Open this title directly on soraka.tv to explore episodes and manga chapters.`,
      summaryBn:
        summary ||
        `${title}। soraka.tv-তে সার্চ করে এর সিজন, এপিসোড বা মাঙ্গা চ্যাপ্টার দেখতে পারবেন।`,
      deepAnalysis:
        'Live Wire Verification: Sourced directly from global anime broadcast and publishing feeds in real time.',
      deepAnalysisBn:
        'লাইভ ওয়্যার আপডেট: বিশ্বজুড়ে অ্যানিমে ও মাঙ্গা ইন্ডাস্ট্রির রিয়েল-টাইম ফিড থেকে সরাসরি সংগৃহীত।',
      imageUrl: matchedImg,
      sourceLabel: 'Anime News Network (Live)',
      publishedAt: new Date(validMs).toISOString().slice(0, 10),
      publishedAtMs: validMs,
      readMinutes: 2,
      tags: ['Live News', isEvent ? 'Event' : isUpdate ? 'Update' : 'Industry'],
      linkedTitle: cleanSeriesGuess.length >= 3 ? cleanSeriesGuess : undefined,
      externalUrl: /^https?:\/\//i.test(link) ? link : undefined,
      isLiveWire: true,
    });
  }

  return items;
}

/**
 * Curated Anime & Manga Facts, Myths, and Theories.
 * CRITICAL: Every single entry carries its OWN exact `linkedTitle` and official matched artwork —
 * NEVER substituted with unrelated trending anime banners.
 */
export const CURATED_ANIME_INTELLIGENCE: Omit<AnimeNewsArticle, 'id' | 'publishedAt'>[] = [
  {
    category: 'facts',
    title: 'Solo Leveling Production Secret: How A-1 Pictures Animated Sung Jinwoo’s Shadow Army',
    titleBn: 'সলো লেভেলিং সিক্রেট ফ্যাক্ট: স্যাং জিনউ-র শ্যাডো আর্মি কীভাবে অ্যানিমেট করা হয়েছে?',
    hook: 'Why do Igris and Beru look so fluid in dark battle scenes compared to standard CGI armies?',
    hookBn: 'ইগ্রিস ও শ্যাডো সোলজারদের ডার্ক অ্যাকশন সিনগুলো এত স্মুথ ও ভয়ংকর সুন্দর দেখায় কেন?',
    summary:
      'A-1 Pictures combined 2D hand-drawn key animation for Jinwoo and his named Shadow Commanders with custom violet-blue aura compositing layers inspired directly by Dubu’s (REDICE Studio) iconic manhwa panels.',
    summaryBn:
      'এ-১ পিকচার্স জিনউ ও তার প্রধান শ্যাডো কমান্ডারদের জন্য হাতে আঁকা ২ডি অ্যানিমেশনের সাথে রেডাইস স্টুডিওর মাঙ্গার বিখ্যাত বেগুনি-নীল অরা কম্পোজিটিং যুক্ত করেছে।',
    deepAnalysis:
      'Craft Insight: Hand-animated aura wisps around black silhouettes preserve readability even during 60fps high-speed dagger combat.',
    deepAnalysisBn:
      'অ্যানিমেশন বিশ্লেষণ: কালো ছায়ার চারপাশে উজ্জ্বল নীল-বেগুনি অরা থাকার কারণে দ্রুতগতির লড়াইয়েও প্রতিটি মুভমেন্ট স্পষ্ট থাকে।',
    imageUrl: 'https://s4.anilist.co/file/anilistcdn/media/anime/banner/151807-37yfQA3ym8PA.jpg',
    sourceLabel: 'Soraka Manhwa & Anime Lab',
    readMinutes: 3,
    tags: ['Solo Leveling', 'Manhwa Fact', 'A-1 Pictures'],
    linkedTitle: 'Solo Leveling',
    poll: {
      question: 'Who is Sung Jinwoo’s strongest & coolest Shadow Commander?',
      questionBn: 'সলো লেভেলিংয়ে জিনউ-র সবচেয়ে সেরা শ্যাডো কমান্ডার কে?',
      optionA: 'Igris (Blood-Red Commander)',
      optionABn: 'ইগ্রিস (ব্লাড-রেড কমান্ডার)',
      optionB: 'Beru (Ant King)',
      optionBBn: 'বেরু (অ্যান্ট কিং)',
      votesA: 2840,
      votesB: 3190,
    },
  },
  {
    category: 'myths',
    title: 'Myth Busted: Did One Piece Creator Eiichiro Oda Ever Change the Ending Because Fans Guessed It?',
    titleBn: 'মিথ বনাম সত্য: ফ্যানেরা ধরে ফেললে কি ওয়ান পিসের রচয়িতা ওডা শেষ পরিণতি বদলে দেন?',
    hook: 'A persistent rumor claims Oda rewrote the Laugh Tale treasure reveal after online sleuths cracked his notes.',
    hookBn: 'গুঞ্জন রয়েছে যে ফ্যানেরা শেষের রহস্য আন্দাজ করায় ওডা নাকি পুরো ক্লাইম্যাক্স পাল্টে ফেলেছেন।',
    summary:
      'Oda’s editors have repeatedly confirmed that the true nature of the One Piece treasure has been locked in since 1999. While arcs expand organically, the core final panel has never been altered.',
    summaryBn:
      'ওডার এডিটররা একাধিকবার নিশ্চিত করেছেন যে ১৯৯৯ সাল থেকেই ওয়ান পিসের মূল সমাপ্তি ঠিক করা আছে। গল্প বড় হলেও শেষের মূল রহস্য কখনো বদলানো হয়নি।',
    deepAnalysis:
      'Editor Verdict: Every new Shonen Jump editor assigned to One Piece is briefed privately on the exact ending on Day 1.',
    deepAnalysisBn:
      'এডিটরদের বক্তব্য: ওয়ান পিসে নতুন যে এডিটরই যুক্ত হন, প্রথম দিনেই তাঁকে মূল সমাপ্তিটি গোপনে জানিয়ে দেওয়া হয়।',
    imageUrl: 'https://s4.anilist.co/file/anilistcdn/media/anime/banner/21-wf37VakJmZqs.jpg',
    sourceLabel: 'One Piece Vault',
    readMinutes: 3,
    tags: ['One Piece', 'Eiichiro Oda', 'Anime Myth'],
    linkedTitle: 'One Piece',
  },
  {
    category: 'theories',
    title: 'Attack on Titan Final Chapter Conspiracy: The Multi-Timeline Loop Theory',
    titleBn: 'অ্যাটাক অন টাইটান কনস্পিরেসি থিওরি: ইয়েরেনের টাইম লুপ ও মাল্টিভার্স রহস্য',
    hook: 'Does the boy entering the giant tree in the final scene prove the 2,000-year Titan cycle restarts infinitely?',
    hookBn: 'শেষ দৃশ্যে বিশাল গাছের ভেতর ঢুকে পড়া ছেলেটি কি প্রমাণ করে যে টাইটানদের অভিশাপ আবার নতুন করে শুরু হচ্ছে?',
    summary:
      'Lore theorists note that the colossal tree growing over Eren’s resting place mirrors Ymir Fritz’s original tree—suggesting human conflict and the Source of All Living Matter form an eternal causal loop.',
    summaryBn:
      'তাত্ত্বিকদের মতে, ইয়েরেনের সমাধির ওপর গজানো বিশাল গাছটি হুবহু ইমিরের সেই প্রাচীন গাছটির মতোই—যা ইঙ্গিত দেয় মানব সভ্যতার এই চক্র আবারও নতুন করে শুরু হতে পারে।',
    deepAnalysis:
      'Narrative Philosophy: Cyclical history mirrors Norse Ragnarök mythology, where every ending seeds a rebirth.',
    deepAnalysisBn:
      'দর্শনের দৃষ্টিভঙ্গি: এই চক্রাকার সমাপ্তি নর্স পুরাণের র‍্যাগনারকের সাথে মিলে যায়, যেখানে প্রতিটি ধ্বংসের ভেতর থেকেই নতুন সূচনা হয়।',
    imageUrl: 'https://s4.anilist.co/file/anilistcdn/media/anime/banner/16498-8jpFCOcDmneX.jpg',
    sourceLabel: 'Titan Lore Lab',
    readMinutes: 5,
    tags: ['Attack on Titan', 'Conspiracy Theory', 'Lore Analysis'],
    linkedTitle: 'Attack on Titan',
    poll: {
      question: 'Do you believe the Titan cycle restarts in the final tree scene?',
      questionBn: 'আপনার কি মনে হয় শেষের গাছের দৃশ্যে টাইটান চক্র আবার নতুন করে শুরু হয়েছে?',
      optionA: 'Yes, eternal cycle',
      optionABn: 'হ্যাঁ, এটি অনন্ত চক্র',
      optionB: 'No, something new awakens',
      optionBBn: 'না, সম্পূর্ণ নতুন কিছু জাগবে',
      votesA: 3120,
      votesB: 1890,
    },
  },
  {
    category: 'facts',
    title: 'The Hidden Meaning Behind Studio Ghibli Food Animation Physics in Spirited Away',
    titleBn: 'স্পিরিটেড অ্যাওয়ে ও ঘিবলি মুভির খাবারগুলো দেখলে কেন এত বাস্তব ও লোভনীয় লাগে?',
    hook: 'Why do ramen bowls and banquet dishes in Spirited Away make viewers instantly hungry?',
    hookBn: 'স্পিরিটেড অ্যাওয়ে বা হাউলস মুভিং ক্যাসেলের খাবারগুলো দেখলে কেন জিভে জল চলে আসে?',
    summary:
      'Director Hayao Miyazaki instructs Ghibli animators to hand-draw exaggerated glaze highlights, elastic noodle weight, and rising steam because food represents emotional safety and humanity in overwhelming worlds.',
    summaryBn:
      'পরিচালক হায়াও মিয়াযাকি ঘিবলি অ্যানিমেটরদের খাবারে অতিরিক্ত চকচকে ভাব, বাষ্প ও নড়াচড়ার সূক্ষ্ম ডিটেইল আঁকতে বলেন, কারণ ঘিবলির গল্পে খাবার হলো নিরাপত্তা ও আবেগের প্রতীক।',
    deepAnalysis:
      'Visual Psychology: Specular highlights on warm tones trigger appetite circuits faster than photorealistic 3D renders.',
    deepAnalysisBn:
      'ভিজ্যুয়াল সাইকোলজি: উষ্ণ রঙের ওপর চকচকে আলোর প্রতিফলন মানুষের মস্তিষ্কে খাবারের আকর্ষণ বহুগুণ বাড়িয়ে দেয়।',
    imageUrl: 'https://s4.anilist.co/file/anilistcdn/media/anime/banner/199-5v5N26iA84lO.jpg',
    sourceLabel: 'Soraka Studio Archive',
    readMinutes: 3,
    tags: ['Spirited Away', 'Studio Ghibli', 'Animation Fact'],
    linkedTitle: 'Spirited Away',
    poll: {
      question: 'Which Ghibli feast looks the most mouth-watering?',
      questionBn: 'কোন ঘিবলি মুভির খাবারগুলো আপনার সবচেয়ে বেশি লোভনীয় মনে হয়?',
      optionA: 'Spirited Away Feast',
      optionABn: 'স্পিরিটেড অ্যাওয়ের ভোজ',
      optionB: 'Howl’s Moving Castle Breakfast',
      optionBBn: 'হাউলস মুভিং ক্যাসেলের নাস্তা',
      votesA: 1620,
      votesB: 2410,
    },
  },
  {
    category: 'myths',
    title: 'Myth vs Truth: Why Does Ryuk in Death Note Love Red Apples So Much?',
    titleBn: 'মিথ বনাম সত্য: ডেথ নোটে রিউকের লাল আপেল প্রীতির আসল কারণ কী?',
    hook: 'Fans assumed apples symbolized forbidden knowledge—creator Tsugumi Ohba gave a surprisingly simple answer.',
    hookBn: 'ফ্যানেরা ভাবতেন আপেল নিষিদ্ধ জ্ঞানের প্রতীক—কিন্তু লেখক সুগুমু ওবা জানালেন একেবারেই ভিন্ন কারণ।',
    summary:
      'Although audiences linked Ryuk’s obsession to biblical allegory, Tsugumi Ohba explained in Death Note 13: How to Read that bright red apples simply created the sharpest visual contrast against Ryuk’s pitch-black design.',
    summaryBn:
      'দর্শকরা একে পৌরাণিক রূপক ভাবলেও লেখক ওবা স্পষ্ট জানিয়েছেন, রিউকের ঘন কালো চেহারার পাশে উজ্জ্বল লাল আপেল আঁকলে ভিজ্যুয়াল কন্ট্রাস্ট দারুণ দেখায় বলেই এটি বেছে নেওয়া হয়েছিল।',
    deepAnalysis:
      'Creator Verdict: Pure artistic framing and silhouette contrast—not hidden mythology.',
    deepAnalysisBn:
      'লেখকের বক্তব্য: কোনো গোপন পৌরাণিক অর্থ নয়, বরং ছবির রঙের বৈপরীত্য ফুটিয়ে তুলতেই আপেল ব্যবহার করা হয়েছে।',
    imageUrl: 'https://s4.anilist.co/file/anilistcdn/media/anime/banner/1535.jpg',
    sourceLabel: 'Manga Mythbusters',
    readMinutes: 3,
    tags: ['Death Note', 'Anime Myth', 'Creator Truth'],
    linkedTitle: 'Death Note',
  },
  {
    category: 'facts',
    title: 'The Real Origin Behind Jujutsu Kaisen’s Domain Expansion Hand Signs',
    titleBn: 'জুজুতু কায়সেনের "ডোমেইন এক্সপানশন" ও হ্যান্ড সাইনের আসল উৎস কোথায়?',
    hook: 'Every sorcerer’s Domain hand seal—from Gojo’s Unlimited Void to Sukuna’s Malevolent Shrine—comes from real ancient mudras.',
    hookBn: 'গোজোর আনলিমিটেড ভয়েড থেকে সুকুনার ম্যালিভোলেন্ট শ্রাইন—প্রতিটি হ্যান্ড সাইনের পেছনে রয়েছে প্রাচীন মুদ্রার ইতিহাস।',
    summary:
      'Gege Akutami modeled Domain Expansion seals on Buddhist and Onmyodo protective mudras: Gojo’s crossed-finger Taishakuten mudra symbolizes supreme heavenly authority, while Sukuna’s Enmaten seal invokes the King of Hell.',
    summaryBn:
      'গেগে আকুতামি প্রাচীন বৌদ্ধ ও ওমইয়োদো মুদ্রা থেকে এগুলো নিয়েছেন—গোজোর আঙুলের মুদ্রা স্বর্গীয় ক্ষমতার প্রতীক, আর সুকুনার মুদ্রা পাতালরাজ এন্মাতেনকে নির্দেশ করে।',
    deepAnalysis:
      'Symbolism Breakdown: Matching each character’s mudra to their personality foreshadows their fate long before the final battles.',
    deepAnalysisBn:
      'প্রতীকী বিশ্লেষণ: প্রতিটি চরিত্রের হ্যান্ড সাইন তাদের ব্যক্তিত্ব ও ভবিষ্যতের পরিণতির ইঙ্গিত বহন করে।',
    imageUrl: 'https://s4.anilist.co/file/anilistcdn/media/anime/banner/113415-jQBSkxWAAk83.jpg',
    sourceLabel: 'Soraka Jujutsu Lab',
    readMinutes: 4,
    tags: ['Jujutsu Kaisen', 'Domain Expansion', 'Fact'],
    linkedTitle: 'Jujutsu Kaisen',
  },
  {
    category: 'theories',
    title: 'One Piece Void Century Theory: Is the Red Line an Artificial Wall Built to Divide the World?',
    titleBn: 'ওয়ান পিস কনস্পিরেসি থিওরি: রেড লাইন কি কৃত্রিমভাবে বানানো দেয়াল, যা ভেঙে "অল ব্লু" তৈরি হবে?',
    hook: 'Why do Reverse Mountain, Fish-Man Island, and Mary Geoise sit at the exact crossroads of all four seas?',
    hookBn: 'কেন রিভার্স মাউন্টেন, ফিশ-ম্যান আইল্যান্ড ও মেরি জিওইস চারটি সাগরের ঠিক সংযোগস্থলে অবস্থিত?',
    summary:
      'One of anime’s most celebrated theories predicts that destroying the Red Line at Mary Geoise will unite all four oceans into Sanji’s dream "All Blue," fulfill Madam Shyarly’s prophecy of Fish-Man Island’s destruction, and literally make the world "One Piece."',
    summaryBn:
      'জনপ্রিয় এই থিওরি অনুযায়ী, মেরি জিওইসের নিচে রেড লাইন ভেঙে গেলে চারটি মহাসাগর এক হয়ে সানজির স্বপ্নের "অল ব্লু" তৈরি হবে এবং পুরো পৃথিবী এক হয়ে "ওয়ান পিস"-এ পরিণত হবে।',
    deepAnalysis:
      'Foreshadowing Check: Connects Luffy’s liberation theme, Ancient Weapons, and Noah’s Ark into a single unified finale.',
    deepAnalysisBn:
      'গল্পের সংযোগ: লুফির স্বাধীনতার লক্ষ্য, অ্যানশিয়েন্ট ওয়েপন ও নোয়াহ জাহাজ—সবকিছুই এই একটি থিওরিতে মিলে যায়।',
    imageUrl: 'https://s4.anilist.co/file/anilistcdn/media/anime/banner/21-wf37VakJmZqs.jpg',
    sourceLabel: 'Grand Line Theorists',
    readMinutes: 4,
    tags: ['One Piece', 'Conspiracy Theory', 'All Blue'],
    linkedTitle: 'One Piece',
  },
  {
    category: 'facts',
    title: 'Demon Slayer Sword Breathing Effects: Are the Fire and Water Actually Real Inside the Story?',
    titleBn: 'ডিমন স্লেয়ারের ফ্যাক্ট: তানজিরোর তরবারির আগুন ও পানি কি গল্পের ভেতর আসলেই তৈরি হয়?',
    hook: 'Koyoharu Gotouge revealed a shocking detail in the manga extras that surprised millions of anime viewers.',
    hookBn: 'মাঙ্গার এক্সট্রা পেজে লেখক এমন একটি তথ্য দিয়েছেন যা কোটি কোটি অ্যানিমে দর্শককে চমকে দিয়েছে।',
    summary:
      'In the official manga volume notes, author Koyoharu Gotouge clarified that Breathing Style elements like Water and Flame are NOT literal elemental magic—they are artistic visualizations representing the sheer speed, sensation, and mastery of each sword strike.',
    summaryBn:
      'অফিশিয়াল মাঙ্গার নোটে লেখক কোয়োহারু গোটোগে জানিয়েছেন, ব্রিদিং স্টাইলের পানি বা আগুন কোনো জাদু নয়—তলোয়ারের অবিশ্বাস্য গতি ও কৌশল বোঝাতেই দর্শকদের চোখে এগুলো দৃশ্যমান করা হয়েছে।',
    deepAnalysis:
      'Ufotable Mastery: Translating ukiyo-e woodblock wave paintings into 3D camera sweeps turned swordsmanship into living artwork.',
    deepAnalysisBn:
      'ইউফোটেবলের কৌশল: জাপানি উকিয়ো-ই চিত্রকলার ঢেউকে আধুনিক অ্যানিমেশনে রূপ দিয়ে প্রতিটি লড়াইকে জীবন্ত করে তোলা হয়েছে।',
    imageUrl: 'https://s4.anilist.co/file/anilistcdn/media/anime/banner/101922-YfZhKBUDDS6L.jpg',
    sourceLabel: 'Soraka Demon Corps Archive',
    readMinutes: 3,
    tags: ['Demon Slayer', 'Kimetsu no Yaiba', 'Manga Fact'],
    linkedTitle: 'Demon Slayer: Kimetsu no Yaiba',
  },
  {
    category: 'theories',
    title: 'Chainsaw Man Theory: Why Pochita’s True Power Is Not Chainsaws, But Erasing Concepts',
    titleBn: 'চেইনস ম্যান থিওরি: পচিতার আসল ক্ষমতা কি চেইনস নয়, বরং অস্তিত্ব মুছে ফেলা?',
    hook: 'Why can the Chainsaw Devil erase entire historical fears from reality simply by devouring other devils?',
    hookBn: 'চেইনস ডেভিল কীভাবে অন্য ডেভিলদের খেয়ে পৃথিবীর ইতিহাস থেকে তাদের নাম-নিশানা মুছে ফেলতে পারে?',
    summary:
      'Fans theorize Pochita is actually the Birth or Extinction Devil—referencing the grim historical fact that chainsaws were originally invented in the 18th century as a medical childbirth tool before ever being used on trees.',
    summaryBn:
      'ফ্যানদের থিওরি অনুযায়ী পচিতা আসলে "বার্থ" বা "বিলুপ্তি" ডেভিল—কারণ ইতিহাসে অষ্টাদশ শতাব্দীতে চেইনস প্রথম তৈরি হয়েছিল প্রসবকালীন চিকিৎসায় সাহায্যের জন্য, গাছ কাটার জন্য নয়।',
    deepAnalysis:
      'Horror Lore Depth: Explains why Devils fear Pochita more than Primordial Fears like Darkness.',
    deepAnalysisBn:
      'হরর বিশ্লেষণ: এ কারণেই সব ডেভিল পচিতাকে সবচেয়ে বেশি ভয় পায়।',
    imageUrl: 'https://s4.anilist.co/file/anilistcdn/media/anime/banner/127230-oJ3V1l92f94S.jpg',
    sourceLabel: 'Public Safety Lore Desk',
    readMinutes: 4,
    tags: ['Chainsaw Man', 'Conspiracy Theory', 'Manga Lore'],
    linkedTitle: 'Chainsaw Man',
  },
  {
    category: 'facts',
    title: 'Frieren: Beyond Journey’s End — Every Character Name Is a Hidden German Clue',
    titleBn: 'ফ্রিরেন অ্যানিমের প্রতিটি চরিত্রের নামের ভেতর লুকিয়ে আছে গভীর জার্মান অর্থ!',
    hook: 'From Himmel ("Heaven") to Stark ("Strong") and Eisen ("Iron"), every name tells you who they are before they speak.',
    hookBn: 'হিমেল মানে স্বর্গ, স্টার্ক মানে শক্তিশালী আর আইজেন মানে লোহা—প্রতিটি নামেই লুকানো রয়েছে গল্পের ইঙ্গিত।',
    summary:
      'In Frieren: Beyond Journey’s End, nearly the entire cast is named after German words describing their emotional role: Frieren means "to freeze/feel cold," Himmel means "Heaven," Fern means "Distant," and Heiter means "Cheerful."',
    summaryBn:
      'ফ্রিরেনের প্রায় সব চরিত্রের নাম জার্মান শব্দ থেকে নেওয়া—ফ্রিরেন মানে "শীতল/জমে যাওয়া", হিমেল মানে "স্বর্গ", ফার্ন মানে "দূরবর্তী" এবং স্টার্ক মানে "শক্তিশালী"।',
    deepAnalysis:
      'Character Naming Craft: As Frieren warms up emotionally throughout the journey, her literal name becomes an ironic contrast to her growth.',
    deepAnalysisBn:
      'গল্পের গভীরতা: যাত্রার সাথে সাথে ফ্রিরেনের মন যতই উষ্ণ ও মানবিক হয়ে ওঠে, তার নামের অর্থ ততই অর্থবহ হয়ে ধরা দেয়।',
    imageUrl: 'https://s4.anilist.co/file/anilistcdn/media/anime/banner/154587-ivXNJ23SM1xB.jpg',
    sourceLabel: 'Soraka Fantasy Desk',
    readMinutes: 3,
    tags: ['Frieren', 'Anime Fact', 'Easter Egg'],
    linkedTitle: "Frieren: Beyond Journey's End",
  },
];

export function buildAutomatedAnimeIntelligence(
  trendingMedia: MediaItem[] = [],
  now = new Date(),
  resolvedArtworkMap: Record<string, string> = {},
  liveWireArticles: AnimeNewsArticle[] = []
): AnimeNewsArticle[] {
  const daySeed = now.getUTCFullYear() * 1000 + Math.floor((now.getTime() / 86400000) % 366);
  const todayStr = now.toISOString().slice(0, 10);

  // Curated Facts, Myths & Theories: STRICTLY keep each entry's own matched anime/manga image!
  const baseArticles: AnimeNewsArticle[] = CURATED_ANIME_INTELLIGENCE.map((bp, idx) => {
    const strictMatched = findStrictMatchedArtwork(
      bp.linkedTitle,
      bp.title,
      resolvedArtworkMap,
      trendingMedia
    );
    return {
      ...bp,
      // NEVER use an unrelated trending image — use strict exact match or the article's own verified official banner
      imageUrl: strictMatched || bp.imageUrl,
      id: `intel-${daySeed}-${idx}`,
      publishedAt: todayStr,
      publishedAtMs: now.getTime() - idx * 600_000,
    };
  });

  // Live Trending & Airing Pulse: EVERY card uses its OWN exact `m.bannerUrl || m.coverUrl`
  const liveTrendArticles: AnimeNewsArticle[] = trendingMedia.slice(0, 6).map((m, idx) => {
    const genre = m.genres?.[0] || 'Action';
    return {
      id: `live-trend-${m.id}-${daySeed}`,
      category: m.status === 'Upcoming' ? 'updates' : 'news',
      title: `Live Pulse: "${m.title}" (#${idx + 1} Trending Worldwide Right Now)`,
      titleBn: `লাইভ ট্রেন্ডিং আপডেট: "${m.title}" এখন বিশ্বজুড়ে #${idx + 1} নম্বরে ট্রেন্ড করছে`,
      hook: `${m.mediaType} · ${m.genres.slice(0, 3).join(' · ')} · Global Score ${m.rating}/10.`,
      hookBn: `${m.mediaType} · ${m.genres.slice(0, 3).join(' · ')} · গ্লোবাল রেটিং ${m.rating}/10।`,
      summary:
        m.synopsis?.slice(0, 260) ||
        `${m.title} is surging on global ${genre} charts with massive community buzz.`,
      summaryBn:
        m.synopsis?.slice(0, 260) ||
        `${m.title} সিরিজটি চমৎকার ${genre} গল্প ও দারুণ অ্যানিমেশনের কারণে এই মুহূর্তে বিশ্বজুড়ে দারুণ জনপ্রিয়।`,
      deepAnalysis: `Real-Time Momentum: Tracked live from global AniList & MAL popularity charts (${m.status}).`,
      deepAnalysisBn: `রিয়েল-টাইম বিশ্লেষণ: গ্লোবাল AniList ও MAL লাইভ চার্ট থেকে এই মুহূর্তের ট্রেন্ডিং ডেটা আপডেট করা হয়েছে।`,
      imageUrl: m.bannerUrl || m.coverUrl,
      sourceLabel: 'Soraka Live Pulse',
      publishedAt: todayStr,
      publishedAtMs: now.getTime() - idx * 120_000,
      readMinutes: 2,
      tags: [m.mediaType, genre, 'Live Trending'],
      linkedTitle: m.title,
      isLiveWire: true,
    };
  });

  // Enrich live RSS / MAL wire articles with strictly matched artwork (never mismatched!)
  const enrichedLiveWire: AnimeNewsArticle[] = liveWireArticles
    .map((art) => {
      const strictMatched = findStrictMatchedArtwork(
        art.linkedTitle,
        art.title,
        resolvedArtworkMap,
        trendingMedia
      );
      return {
        ...art,
        imageUrl: strictMatched || art.imageUrl,
      };
    })
    // Ensure every live wire card has a genuine image or clean fallback generated from its own title
    .map((art) => ({
      ...art,
      imageUrl:
        art.imageUrl && art.imageUrl.startsWith('http')
          ? art.imageUrl
          : `/api/artwork/${encodeURIComponent(art.linkedTitle || art.title)}?title=${encodeURIComponent(
              art.linkedTitle || art.title.slice(0, 40)
            )}`,
    }));

  // Interleave fresh live news, trending pulse, and curated facts/myths/theories
  return [...enrichedLiveWire.slice(0, 10), ...liveTrendArticles, ...baseArticles];
}
