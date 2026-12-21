import type { MediaItem } from '../types/media';

export interface FamilyProfile {
  id: string;
  name: string;
  avatarUrl: string;
  kidsSafe: boolean;
  pinHash?: string;
  isOwner?: boolean;
  createdAtMs: number;
}

const MATURE_GENRE_RE = /\b(horror|ecchi|gore|erotica|hentai)\b/i;

export function normalizeProfilePin(raw: string): string {
  return String(raw || '')
    .replace(/\D/g, '')
    .slice(0, 4);
}

export function hashProfilePin(pin: string): string {
  const clean = normalizeProfilePin(pin);
  if (clean.length !== 4) return '';
  // Deterministic salted FNV-1a mix so plaintext PIN is never stored
  const salted = `soraka-pin-v1:${clean}:obsidian`;
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < salted.length; i++) {
    const code = salted.charCodeAt(i);
    h1 ^= code;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= code + i;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
}

export function verifyProfilePin(profile: Pick<FamilyProfile, 'pinHash'>, candidatePin: string): boolean {
  if (!profile.pinHash) return true;
  const candidateHash = hashProfilePin(candidatePin);
  return candidateHash.length > 0 && candidateHash === profile.pinHash;
}

export function isItemAllowedForProfile(
  item: Pick<MediaItem, 'genres' | 'title'>,
  profile?: Pick<FamilyProfile, 'kidsSafe'> | null
): boolean {
  if (!profile || !profile.kidsSafe) return true;
  if (Array.isArray(item.genres) && item.genres.some((g) => MATURE_GENRE_RE.test(g))) {
    return false;
  }
  return true;
}

export function buildDefaultFamilyProfiles(ownerName: string, ownerAvatar: string): FamilyProfile[] {
  return [
    {
      id: 'owner-main',
      name: ownerName || 'Main Profile',
      avatarUrl: ownerAvatar || '/assets/aistudio/file_000000007f508208967038ed10d1d6d7_b7bb98b5.png',
      kidsSafe: false,
      isOwner: true,
      createdAtMs: 1700000000000,
    },
    {
      id: 'kids-mode',
      name: 'Kids Mode',
      avatarUrl: '/assets/aistudio/file_00000000bf4482088128e176b3d45a7b_ab5159db.png',
      kidsSafe: true,
      isOwner: false,
      createdAtMs: 1700000001000,
    },
  ];
}

export function createFamilyProfileEntry(params: {
  name: string;
  avatarUrl: string;
  kidsSafe: boolean;
  pin?: string;
}): FamilyProfile {
  const cleanName = params.name.trim().slice(0, 28) || 'Family Viewer';
  const cleanPin = normalizeProfilePin(params.pin || '');
  return {
    id: `fam-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    name: cleanName,
    avatarUrl: params.avatarUrl || '/assets/aistudio/file_00000000687082089bf9940954b8abef_6879c6e9.png',
    kidsSafe: Boolean(params.kidsSafe),
    pinHash: cleanPin.length === 4 ? hashProfilePin(cleanPin) : undefined,
    isOwner: false,
    createdAtMs: Date.now(),
  };
}
