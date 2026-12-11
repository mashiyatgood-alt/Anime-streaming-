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
  readMinutes: number;
  tags: string[];
  linkedTitle?: string;
  externalUrl?: string;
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
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function parseAnnRssNewsXml(xml: string, fallbackImages: string[] = []): AnimeNewsArticle[] {
  if (!xml || typeof xml !== 'string') return [];
  const items: AnimeNewsArticle[] = [];
  const itemMatches = xml.match(/<item\b[\s\S]*?<\/item>/gi) || [];

  for (let i = 0; i < itemMatches.length && items.length < 14; i++) {
    const block = itemMatches[i];
    const titleMatch = block.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);
    const linkMatch = block.match(/<link\b[^>]*>([\s\S]*?)<\/link>/i);
    const descMatch = block.match(/<description\b[^>]*>([\s\S]*?)<\/description>/i);
    const dateMatch = block.match(/<pubDate\b[^>]*>([\s\S]*?)<\/pubDate>/i);

    const title = decodeHtmlEntities(titleMatch?.[1] || '');
    const link = decodeHtmlEntities(linkMatch?.[1] || '');
    const summary = decodeHtmlEntities(descMatch?.[1] || '').slice(0, 260);
    if (!title || title.length < 8) continue;

    const cleanSeriesGuess = title
      .replace(/\s+(?:Anime|Manga|Film|Live-Action|Season\s+\d+|Part\s+\d+|Video|Trailer|Visual|Opens|Gets|Reveals|Ends).*$/i, '')
      .replace(/^['"]|['"]$/g, '')
      .trim();

    const fallbackImg =
      fallbackImages.length > 0
        ? fallbackImages[items.length % fallbackImages.length]
        : 'https://s4.anilist.co/file/anilistcdn/media/anime/banner/151807-37qyf3406k43.jpg';

    const isEvent = /expo|convention|festival|concert|stage|premiere event/i.test(title);
    const isUpdate = /season|sequel|casting|trailer|teaser|visual|date/i.test(title);

    items.push({
      id: `news-ann-${i}-${title.slice(0, 18).toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
      category: isEvent ? 'events' : isUpdate ? 'updates' : 'news',
      title,
      titleBn: `অ্যানিমে আপডেট: ${title}`,
      hook: summary || 'Fresh industry report straight from the global anime wire.',
      hookBn: summary || 'বিশ্বজুড়ে অ্যানিমে ইন্ডাস্ট্রির একদম তাজা ও নির্ভরযোগ্য সংবাদ।',
      summary: summary || `${title}. Tap below to search related episodes and manga chapters live on soraka.tv.`,
      summaryBn: summary || `${title}। soraka.tv-তে এর সমস্ত সিজন ও এপিসোড সরাসরি দেখতে পারবেন।`,
      deepAnalysis: 'Industry Impact: This announcement shapes upcoming broadcast slates and streaming schedules worldwide.',
      deepAnalysisBn: 'বিশ্লেষণ: এই ঘোষণাটি বিশ্বজুড়ে আসন্ন অ্যানিমে ব্রডকাস্ট ও স্ট্রিমিং শিডিউলকে সরাসরি প্রভাবিত করবে।',
      imageUrl: fallbackImg,
      sourceLabel: 'Global Anime Wire',
      publishedAt: dateMatch?.[1]
        ? new Date(decodeHtmlEntities(dateMatch[1])).toISOString().slice(0, 10)
        : new Date().toISOString().slice(0, 10),
      readMinutes: 2,
      tags: ['Anime News', isEvent ? 'Event' : 'Broadcast'],
      linkedTitle: cleanSeriesGuess.length >= 3 ? cleanSeriesGuess : undefined,
      externalUrl: /^https?:\/\//i.test(link) ? link : undefined,
    });
  }

  return items;
}

const CURATED_ANIME_INTELLIGENCE: Omit<AnimeNewsArticle, 'id' | 'publishedAt'>[] = [
  {
    category: 'facts',
    title: 'The Hidden Meaning Behind Studio Ghibli Food Animation Physics',
    titleBn: 'স্টুডিও ঘিবলির অ্যানিমেশনের খাবারে কেন এত প্রাণ থাকে? (বিখ্যাত সিক্রেট ফ্যাক্ট)',
    hook: 'Why do ramen bowls and bento boxes in Spirited Away or Howl’s Moving Castle make viewers instantly hungry?',
    hookBn: 'স্পিরিটেড অ্যাওয়ে বা হাউলস মুভিং ক্যাসেলের খাবারগুলো দেখলে কেন জিভে জল চলে আসে?',
    summary:
      'Director Hayao Miyazaki insists that animators hand-draw food textures with exaggerated grease reflections and steam physics because food represents comfort, safety, and emotional bonding in times of trauma.',
    summaryBn:
      'পরিচালক হায়াও মিয়াযাকি ঘিবলি অ্যানিমেটরদের নির্দেশ দেন খাবারে অতিরিক্ত তেল ও বাষ্পের ডিটেইল ফুটিয়ে তুলতে, কারণ ঘিবলির গল্পে খাবার হলো নিরাপত্তা ও মানসিক শান্তির প্রতীক।',
    deepAnalysis: 'Neurological response: Visual fat sheen triggers the brain’s hunger reward circuit far faster than static illustrations.',
    deepAnalysisBn: 'মস্তিষ্কের প্রতিক্রিয়া: খাবারের বাস্তবসম্মত চকমকে ভাব মানুষের মস্তিষ্কের রিওয়ার্ড সেন্টারকে দ্রুত উদ্দীপ্ত করে।',
    imageUrl: 'https://s4.anilist.co/file/anilistcdn/media/anime/banner/16498-8jpFCOcDmneX.jpg',
    sourceLabel: 'Soraka Studio Archive',
    readMinutes: 3,
    tags: ['Studio Ghibli', 'Animation Fact', 'Art Secret'],
    linkedTitle: 'Spirited Away',
    poll: {
      question: 'Which Ghibli feast looks the most mouth-watering?',
      questionBn: 'কোন ঘিবলি মুভির খাবারগুলো আপনার সবচেয়ে বেশি লোভনীয় মনে হয়?',
      optionA: 'Spirited Away (Parents Feast)',
      optionABn: 'স্পিরিটেড অ্যাওয়ে (অভিভাবকদের ভোজ)',
      optionB: 'Howl’s Moving Castle (Bacon & Eggs)',
      optionBBn: 'হাউলস মুভিং ক্যাসেল (বেকন ও ডিম)',
      votesA: 1420,
      votesB: 2310,
    },
  },
  {
    category: 'myths',
    title: 'Debunking the Myth: Did Death Ryuk’s Apple Addiction Have a Real-World Origin?',
    titleBn: 'মিথ বনাম সত্য: ডেথ নোটে রিউকের আপেল প্রীতির পেছনে কি আসলেই কোনো বাস্তব কারণ ছিল?',
    hook: 'Fans long believed apples were chosen because of Japanese folklore. Tsugumi Ohba revealed the actual reason is much weirder.',
    hookBn: 'ফ্যানেরা ভাবতেন আপেল বেছে নেওয়ার পেছনে জাপানি লোকগাথা আছে। কিন্তু রচিয়তা সুগুমু ওবা আসল কারণ জানান একেবারেই ভিন্ন।',
    summary:
      'A popular internet myth claimed apples symbolize forbidden knowledge in Shinigami lore. In reality, Ohba simply stated that drawing Ryuk interacting with a round, red fruit created striking visual contrast against the dark shinigami realm.',
    summaryBn:
      'জনপ্রিয় এক মিথ অনুযায়ী আপেল হলো নিষিদ্ধ জ্ঞানের প্রতীক। কিন্তু রচিয়তা ওবা স্পষ্ট জানিয়েছেন, অন্ধকার শিনিগামি দুনিয়ায় লাল আপেলের ভিজ্যুয়াল কন্ট্রাস্ট বা বৈপরীত্য দেখতে দারুণ লাগে বলেই এটি নেওয়া হয়েছিল।',
    deepAnalysis: 'Myth Verdict: Purely artistic composition choice over mythological allegory.',
    deepAnalysisBn: 'মিথ সত্যতা: পৌরাণিক রূপক নয়, এটি মূলত নিখাদ ভিজ্যুয়াল কম্পোজিশনের সিদ্ধান্ত ছিল।',
    imageUrl: 'https://s4.anilist.co/file/anilistcdn/media/anime/banner/151807-37yfQA3ym8PA.jpg',
    sourceLabel: 'Manga Mythbusters',
    readMinutes: 3,
    tags: ['Death Note', 'Anime Myth', 'Creator Truth'],
    linkedTitle: 'Death Note',
  },
  {
    category: 'theories',
    title: 'Attack on Titan Final Chapter Conspiracy: The Multi-Timeline Loop Theory',
    titleBn: 'অ্যাটাক অন টাইটান কনস্পিরেসি থিওরি: ইয়েরেনের টাইম লুপ ও মাল্টিভার্স রহস্য',
    hook: 'Does Eren Jaeger’s bird symbolism in the final episode hint that the entire 2,000-year curse repeats infinitely?',
    hookBn: 'শেষ দৃশ্যে ইয়েরেনের পাখি হয়ে উড়ে যাওয়ার প্রতীক কি ইঙ্গিত দেয় যে এই অভিশাপ অনন্তকাল ধরে চলতেই থাকবে?',
    summary:
      'Hardcore manga theorists argue that the boy entering the tree in the final panel discovers the exact same source of all living matter as Ymir—proving the titan cycle is a closed causal loop rather than a definitive end.',
    summaryBn:
      'তাত্ত্বিকদের মতে, শেষ প্যানেলে গাছের ভেতর প্রবেশ করা ছেলেটি ঠিক একই পরজীবীর মুখোমুখি হয়, যা ইঙ্গিত দেয় যে টাইটানের ইতিহাস শেষ হয়নি বরং নতুন চক্র শুরু হয়েছে।',
    deepAnalysis: 'Narrative Philosophy: Eternal recurrence themes deeply mirror Norse and Buddhist cyclical time philosophies.',
    deepAnalysisBn: 'দর্শনের দৃষ্টিভঙ্গি: এই চক্রাকার সমাপ্তি নর্স এবং বৌদ্ধ চক্রাকার সময়ের ধারণার সাথে মিলে যায়।',
    imageUrl: 'https://s4.anilist.co/file/anilistcdn/media/anime/banner/16498-8jpFCOcDmneX.jpg',
    sourceLabel: 'Titan Lore Lab',
    readMinutes: 5,
    tags: ['Attack on Titan', 'Conspiracy Theory', 'Lore Analysis'],
    linkedTitle: 'Attack on Titan',
    poll: {
      question: 'Do you believe the Titan cycle restarts in the tree ending?',
      questionBn: 'আপনার কি বিশ্বাস শেষ পর্যন্ত টাইটান চক্র আবার নতুন করে শুরু হয়েছে?',
      optionA: 'Yes, infinite loop',
      optionABn: 'হ্যাঁ, এটি অনন্ত লুপ',
      optionB: 'No, curse is broken forever',
      optionBBn: 'না, অভিশাপ চিরতরে শেষ',
      votesA: 3120,
      votesB: 1890,
    },
  },
  {
    category: 'events',
    title: 'Anime Expo 2026 Preview: What Major Studios Are Announcing in Tokyo & Los Angeles',
    titleBn: 'অ্যানিমে এক্সপো ২০২৬ প্রিভিউ: টোকিও ও লস অ্যাঞ্জেলেসে কোন বড় স্টুডিও কি ঘোষণা আসছে?',
    hook: 'MAPPA, ufotable, and WIT Studio prepare record-breaking teaser line-ups for upcoming fantasy adaptations.',
    hookBn: 'ম্যাপ্পা, ইউফোটেবল এবং উইট স্টুডিও তাদের আসন্ন ফ্যান্টাসি প্রজেক্টের গ্র্যান্ড টিজার নিয়ে প্রস্তুত।',
    summary:
      'Industry insiders report confidential pre-screenings for upcoming dark fantasy sequels and unannounced sci-fi trilogies that will dominate streaming charts through 2027.',
    summaryBn:
      'ইন্ডাস্ট্রি সূত্র জানিয়েছে, আসন্ন ডার্ক ফ্যান্টাসি সিক্যুয়েল এবং গোপন সাই-ফাই ট্রিলজির কনফিডেনশিয়াল প্রি-স্ক্রিনিং শুরু হতে যাচ্ছে।',
    deepAnalysis: 'Event Expectation: Over 150,00 العالمي attendees expected across global hybrid venues.',
    deepAnalysisBn: 'ইভেন্ট প্রত্যাশা: বিশ্বজুড়ে দেড় লক্ষাধিক অ্যানিমেপ্রেমী এই হাইব্রিড ইভেন্টে অংশ নেবেন।',
    imageUrl: 'https://s4.anilist.co/file/anilistcdn/media/anime/banner/113415-jQBSkxWAAk83.jpg',
    sourceLabel: 'Global Anime Events',
    readMinutes: 2,
    tags: ['Anime Expo 2026', 'Event News', 'Studio Reveal'],
  },
  {
    category: 'facts',
    title: 'The Real Inspiration Behind Jujutsu Kaisen’s Domain Expansion Concept',
    titleBn: 'জুজুতু কায়সেনের "ডোমেইন এক্সপানশন" ধারণার আসল উৎস কোথায়?',
    hook: 'Gege Akutami combined ancient Onmyodo mysticism with modern sci-fi territory battles.',
    hookBn: 'লেখক গেগে আকুতামি প্রাচীন ওমইয়োদো তন্ত্রসাধনা এবং আধুনিক সায়েন্স ফিকশনের মিশ্রণে এটি তৈরি করেছেন।',
    summary:
      'Domain expansion draws heavy inspiration from traditional Japanese barrier spells (Kekkai) and theatrical stage design, where a sorcerer imposes their inner innate domain onto physical reality.',
    summaryBn:
      'ডোমেইন এক্সপানশন মূলত জাপানি প্রাচীন ব্যারিয়ার মন্ত্র (কেক্কাই) এবং থিয়েটার স্টেজ ডিজাইনের ওপর ভিত্তি করে তৈরি, যেখানে জাদুকর তার মানসিক জগৎকে বাস্তব দুনিয়ায় রূপ দেন।',
    deepAnalysis: 'Combat Symbolism: Imposing subjective reality over objective physics creates supreme psychological tension.',
    deepAnalysisBn: 'যুদ্ধের প্রতীকী অর্থ: বাস্তব পদার্থবিদ্যার ওপর নিজের মানসিক জগৎ চাপিয়ে দেওয়া অত্যন্ত রোমাঞ্চকর।',
    imageUrl: 'https://s4.anilist.co/file/anilistcdn/media/anime/banner/113415-jQBSkxWAAk83.jpg',
    sourceLabel: 'Soraka Jujutsu Lab',
    readMinutes: 4,
    tags: ['Jujutsu Kaisen', 'Domain Expansion', 'Magic Fact'],
    linkedTitle: 'Jujutsu Kaisen',
  },
  {
    category: 'myths',
    title: 'Myth Busted: Did One Piece Creator Eiichiro Oda Ever Change the Ending Because Fans Guessed It?',
    titleBn: 'মিথ বনাম সত্য: ফ্যানেরা ধরে ফেললে কি ওয়ান পিসের রচয়িতা ওডা শেষ পরিণতি বদলে দেন?',
    hook: 'A persistent urban legend claims Oda rewrote the Grand Line treasure reveal after online sleuths cracked his notes.',
    hookBn: 'গুঞ্জন রয়েছে যে ফ্যানেরা শেষের রহস্য আন্দাজ করায় ওডা নাকি পুরো ক্লাইম্যাক্স পাল্টে ফেলেছেন।',
    summary:
      'Oda’s editors have repeatedly confirmed that the ending of One Piece has been locked in a vault since 1999. While individual character journeys evolve organically, the core revelation of the One Piece treasure remains unchanged.',
    summaryBn:
      'ওডার এডিটররা একাধিকবার নিশ্চিত করেছেন যে ১৯৯৯ সাল থেকেই ওডার কাছে মূল সমাপ্তি লক করা আছে। চরিত্রগুলোর বিকাশ বদলালেও মূল রহস্য অপরিবর্তিত রয়েছে।',
    deepAnalysis: 'Editor Verdict: Absolute narrative vision supersedes internet speculation.',
    deepAnalysisBn: 'এডিটরদের বক্তব্য: ইন্টারনেটের গুঞ্জনের কারণে মূল গল্পের প্লট কখনো বদলানো হয় না।',
    imageUrl: 'https://s4.anilist.co/file/anilistcdn/media/anime/banner/21-wf37VakJmZqs.jpg',
    sourceLabel: 'One Piece Vault',
    readMinutes: 3,
    tags: ['One Piece', 'Eiichiro Oda', 'Anime Myth'],
    linkedTitle: 'One Piece',
  },
];

export function buildAutomatedAnimeIntelligence(
  trendingMedia: MediaItem[] = [],
  now = new Date()
): AnimeNewsArticle[] {
  const daySeed = now.getUTCFullYear() * 1000 + Math.floor((now.getTime() / 86400000) % 366);
  const todayStr = now.toISOString().slice(0, 10);
  const liveImagePool = trendingMedia
    .map((m) => m.bannerUrl || m.coverUrl)
    .filter((u): u is string => Boolean(u && u.startsWith('http')));

  const offset = daySeed % CURATED_ANIME_INTELLIGENCE.length;
  const rotated = [
    ...CURATED_ANIME_INTELLIGENCE.slice(offset),
    ...CURATED_ANIME_INTELLIGENCE.slice(0, offset),
  ];

  const baseArticles: AnimeNewsArticle[] = rotated.map((bp, idx) => ({
    ...bp,
    imageUrl: liveImagePool.length > 0 ? liveImagePool[idx % liveImagePool.length] : bp.imageUrl,
    id: `intel-${daySeed}-${idx}`,
    publishedAt: todayStr,
  }));

  const liveTrendArticles: AnimeNewsArticle[] = trendingMedia.slice(0, 4).map((m, idx) => {
    const genre = m.genres?.[0] || 'Action';
    return {
      id: `live-trend-${m.id}-${daySeed}`,
      category: m.status === 'Upcoming' ? 'updates' : 'news',
      title: `Live Broadcast Pulse: What Makes "${m.title}" (#${idx + 1} Trending) a Masterpiece`,
      titleBn: `লাইভ ব্রডকাস্ট আপডেট: কেন "${m.title}" বর্তমান দর্শকদের কাছে অন্যতম সেরা`,
      hook: `${m.mediaType} Spotlight · ${m.genres.slice(0, 3).join(' · ')} · Score ${m.rating}/10.`,
      hookBn: `${m.mediaType} স্পটলাইট · ${m.genres.slice(0, 3).join(' · ')} · গ্লোবাল রেটিং ${m.rating}/10।`,
      summary: m.synopsis?.slice(0, 240) || `${m.title} combines high-stakes ${genre} storytelling with stellar production.`,
      summaryBn: m.synopsis?.slice(0, 240) || `${m.title} সিরিজটি চমৎকার ${genre} প্লট ও দুর্দান্ত অ্যানিমেশনের জন্য বিশ্বজুড়ে প্রশংসিত।`,
      deepAnalysis: `Why this series dominates: Superior pacing in Episode 1 establishes emotional stakes immediately.`,
      deepAnalysisBn: `বিশ্লেষণ: প্রথম পর্ব থেকেই চমৎকার পেসিং এবং আবেগের নিখুঁত প্রকাশ দর্শককে ধরে রাখে।`,
      imageUrl: m.bannerUrl || m.coverUrl,
      sourceLabel: 'Soraka Intelligence Wire',
      publishedAt: todayStr,
      readMinutes: 2,
      tags: [m.mediaType, genre, 'Trending'],
      linkedTitle: m.title,
    };
  });

  return [...baseArticles, ...liveTrendArticles];
}
