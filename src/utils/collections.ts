import type { MediaItem } from '../types/media';

export interface CustomCollection {
  id: string;
  name: string;
  description: string;
  items: MediaItem[];
  updatedAtMs: number;
}

export function createCustomCollection(
  collections: CustomCollection[],
  name: string,
  description = ''
): CustomCollection[] {
  const cleanName = name.trim().slice(0, 48);
  if (!cleanName) return collections;
  const entry: CustomCollection = {
    id: `col-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name: cleanName,
    description: description.trim().slice(0, 140),
    items: [],
    updatedAtMs: Date.now(),
  };
  return [entry, ...collections];
}

export function toggleItemInCollection(
  collections: CustomCollection[],
  collectionId: string,
  item: MediaItem
): CustomCollection[] {
  return collections.map((col) => {
    if (col.id !== collectionId) return col;
    const exists = col.items.some((i) => i.id === item.id);
    return {
      ...col,
      items: exists ? col.items.filter((i) => i.id !== item.id) : [item, ...col.items],
      updatedAtMs: Date.now(),
    };
  });
}

export function removeCollectionById(
  collections: CustomCollection[],
  collectionId: string
): CustomCollection[] {
  return collections.filter((c) => c.id !== collectionId);
}

export function formatCollectionShareText(col: CustomCollection): string {
  const titles = col.items.map((i, idx) => `${idx + 1}. ${i.title} (${i.mediaType})`).join('\n');
  return `${col.name} — curated on soraka.tv\n${col.description ? `${col.description}\n` : ''}${titles || 'Empty list'}`;
}

export function makeOfflineChapterKey(mediaId: string, chapterNumber: number): string {
  return `${mediaId}::ch-${chapterNumber}`;
}
