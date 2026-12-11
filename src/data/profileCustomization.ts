export interface ProfileAvatarOption {
  id: string;
  label: string;
  category: 'Soraka Mascots' | 'Anime Heroes' | 'Dark Legends';
  url: string;
}

export interface ProfileBannerOption {
  id: string;
  label: string;
  subtitle: string;
  url: string;
}

export interface VisualGenreCard {
  genre: string;
  titleBn: string;
  tagline: string;
  coverUrl: string;
  accentFrom: string;
  accentTo: string;
}

export const PROFILE_AVATAR_OPTIONS: ProfileAvatarOption[] = [
  {
    id: 'mascot-sitting',
    label: 'Soraka Chibi Peace',
    category: 'Soraka Mascots',
    url: '/assets/aistudio/file_00000000bf4482088128e176b3d45a7b_ab5159db.png',
  },
  {
    id: 'mascot-star',
    label: 'Soraka Star Guardian',
    category: 'Soraka Mascots',
    url: '/assets/aistudio/file_000000007f508208967038ed10d1d6d7_b7bb98b5.png',
  },
  {
    id: 'mascot-cat',
    label: 'Soraka Neko Buddy',
    category: 'Soraka Mascots',
    url: '/assets/aistudio/file_00000000687082089bf9940954b8abef_6879c6e9.png',
  },
  {
    id: 'hero-jinwoo',
    label: 'Shadow Monarch',
    category: 'Anime Heroes',
    url: 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx151807-it355ZgzquUd.png',
  },
  {
    id: 'hero-luffy',
    label: 'Straw Hat Captain',
    category: 'Anime Heroes',
    url: 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx21-ELSYx3yMPcKM.jpg',
  },
  {
    id: 'hero-tanjiro',
    label: 'Demon Slayer',
    category: 'Anime Heroes',
    url: 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx101922-WBsBl0ClmgYL.jpg',
  },
  {
    id: 'villain-sukuna',
    label: 'Shibuya Curse',
    category: 'Dark Legends',
    url: 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx113415-LHBAeoZDIsnF.jpg',
  },
  {
    id: 'villain-eren',
    label: 'Obsidian Titan',
    category: 'Dark Legends',
    url: 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx16498-buvcRTBx4NSm.jpg',
  },
  {
    id: 'villain-chainsaw',
    label: 'Crimson Devil',
    category: 'Dark Legends',
    url: 'https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx105778-euxXZEIfDY2u.png',
  },
];

export const PROFILE_BANNER_OPTIONS: ProfileBannerOption[] = [
  {
    id: 'banner-solo',
    label: 'Arise Shadow Gate',
    subtitle: 'Solo Leveling Obsidian Aura',
    url: 'https://s4.anilist.co/file/anilistcdn/media/anime/banner/151807-37yfQA3ym8PA.jpg',
  },
  {
    id: 'banner-jjk',
    label: 'Infinite Void Violet',
    subtitle: 'Jujutsu Kaisen Shibuya Arc',
    url: 'https://s4.anilist.co/file/anilistcdn/media/anime/banner/113415-jQBSkxWAAk83.jpg',
  },
  {
    id: 'banner-onepiece',
    label: 'Grand Line Horizon',
    subtitle: 'One Piece Wano / Egghead',
    url: 'https://s4.anilist.co/file/anilistcdn/media/anime/banner/21-wf37VakJmZqs.jpg',
  },
  {
    id: 'banner-aot',
    label: 'Crimson Wall Eclipse',
    subtitle: 'Attack on Titan Final',
    url: 'https://s4.anilist.co/file/anilistcdn/media/anime/banner/16498-8jpFCOcDmneX.jpg',
  },
  {
    id: 'banner-demon',
    label: 'Infinity Castle Dawn',
    subtitle: 'Demon Slayer Hashira',
    url: 'https://s4.anilist.co/file/anilistcdn/media/anime/banner/101922-33MtJGsUSxga.jpg',
  },
  {
    id: 'banner-orv',
    label: 'Constellation Library',
    subtitle: "Omniscient Reader's Skyline",
    url: 'https://s4.anilist.co/file/anilistcdn/media/manga/banner/119257-RtxJMRCunHXc.jpg',
  },
];

export const ALL_VISUAL_GENRES: VisualGenreCard[] = [
  {
    genre: 'Action',
    titleBn: 'অ্যাকশন ও ব্যাটল',
    tagline: 'High-octane duels & sakuga fights',
    coverUrl: 'https://s4.anilist.co/file/anilistcdn/media/anime/banner/151807-37yfQA3ym8PA.jpg',
    accentFrom: '#a855f7',
    accentTo: '#6d28d9',
  },
  {
    genre: 'Adventure',
    titleBn: 'অ্যাডভেঞ্চার ও কোয়েস্ট',
    tagline: 'Grand voyages & uncharted worlds',
    coverUrl: 'https://s4.anilist.co/file/anilistcdn/media/anime/banner/21-wf37VakJmZqs.jpg',
    accentFrom: '#c084fc',
    accentTo: '#7c3aed',
  },
  {
    genre: 'Dark Fantasy',
    titleBn: 'ডার্ক ফ্যান্টাসি',
    tagline: 'Cursed realms, demons & hunters',
    coverUrl: 'https://s4.anilist.co/file/anilistcdn/media/anime/banner/113415-jQBSkxWAAk83.jpg',
    accentFrom: '#d946ef',
    accentTo: '#4c1d95',
  },
  {
    genre: 'Supernatural',
    titleBn: 'সুপারন্যাচারাল',
    tagline: 'Spirits, yokai & occult powers',
    coverUrl: 'https://s4.anilist.co/file/anilistcdn/media/anime/banner/101922-33MtJGsUSxga.jpg',
    accentFrom: '#9333ea',
    accentTo: '#3b0764',
  },
  {
    genre: 'Drama',
    titleBn: 'ড্রামা ও ইমোশন',
    tagline: 'Deep character arcs & tension',
    coverUrl: 'https://s4.anilist.co/file/anilistcdn/media/anime/banner/16498-8jpFCOcDmneX.jpg',
    accentFrom: '#a855f7',
    accentTo: '#312e81',
  },
  {
    genre: 'Fantasy',
    titleBn: 'ফ্যান্টাসি ও ম্যাজিক',
    tagline: 'Arcane guilds & ancient empires',
    coverUrl: 'https://s4.anilist.co/file/anilistcdn/media/manga/banner/119257-RtxJMRCunHXc.jpg',
    accentFrom: '#e879f9',
    accentTo: '#6d28d9',
  },
  {
    genre: 'Sci-Fi',
    titleBn: 'সাই-ফাই ও সাইবারপাঙ্ক',
    tagline: 'Futuristic mecha & neon cities',
    coverUrl: 'https://s4.anilist.co/file/anilistcdn/media/manga/banner/105778-ppHaMwown6c9.jpg',
    accentFrom: '#8b5cf6',
    accentTo: '#1e1b4b',
  },
  {
    genre: 'Mystery',
    titleBn: 'মিস্ট্রি ও থ্রিলার',
    tagline: 'Twists, conspiracies & puzzles',
    coverUrl: 'https://s4.anilist.co/file/anilistcdn/media/manga/banner/105398-4UrEhdqZukrg.jpg',
    accentFrom: '#c026d3',
    accentTo: '#4c1d95',
  },
];
