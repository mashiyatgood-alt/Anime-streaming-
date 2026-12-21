import { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronLeft, ChevronRight, Images, Maximize2, X, ZoomIn, ZoomOut } from 'lucide-react';
import { useI18n } from '../context/I18nContext';
import type { MediaItem } from '../types/media';
import { isReadableMediaType } from '../utils/progress';
import {
  isPreviewAllowedForMedia,
  resolveNextPreviewIndex,
  type MediaPreviewStill,
} from '../utils/scenePreviews';

interface ScenePreviewGalleryProps {
  item: MediaItem;
  isMatureContext?: boolean;
  firstChapterId?: string;
  firstChapterNumber?: number;
  loadingChapters?: boolean;
}

export function ScenePreviewGallery({
  item,
  isMatureContext = false,
  firstChapterId,
  firstChapterNumber = 1,
  loadingChapters = false,
}: ScenePreviewGalleryProps) {
  const { locale } = useI18n();
  const isBn = locale === 'bn';
  const readable = isReadableMediaType(item.mediaType);

  const [previews, setPreviews] = useState<MediaPreviewStill[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [brokenIds, setBrokenIds] = useState<Set<string>>(() => new Set());
  const [lightboxIdx, setLightboxIdx] = useState<number | null>(null);
  const [zoomed, setZoomed] = useState<boolean>(false);

  const allowed = useMemo(
    () => isPreviewAllowedForMedia(item.title, item.genres || [], item.contentRating),
    [item.contentRating, item.genres, item.title]
  );

  useEffect(() => {
    setPreviews([]);
    setBrokenIds(new Set());
    setLightboxIdx(null);
    setZoomed(false);

    if (!allowed) {
      setLoading(false);
      return;
    }

    // For Manga/Manhwa/Comics, wait briefly until chapter metadata arrives if MediaDetailView is resolving it
    if (readable && loadingChapters && !firstChapterId) {
      setLoading(true);
      return;
    }

    let active = true;
    setLoading(true);

    const params = new URLSearchParams({
      id: item.id,
      title: item.title,
      nativeTitle: item.nativeTitle || '',
      aliases: (item.aliases || []).join('|'),
      mediaType: item.mediaType,
      genres: (item.genres || []).join('|'),
      isMature: isMatureContext || item.isAdult ? '1' : '0',
      coverUrl: item.coverUrl || '',
      bannerUrl: item.bannerUrl || '',
    });
    if (item.malId) params.set('malId', String(item.malId));
    if (firstChapterId) {
      params.set('chapterId', firstChapterId);
      params.set('chapterNumber', String(firstChapterNumber || 1));
    }

    fetch(`/api/media/previews?${params.toString()}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active) return;
        const list: MediaPreviewStill[] = Array.isArray(data?.previews) ? data.previews : [];
        setPreviews(list);
      })
      .catch(() => {
        if (active) setPreviews([]);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [
    allowed,
    firstChapterId,
    firstChapterNumber,
    isMatureContext,
    item.aliases,
    item.bannerUrl,
    item.coverUrl,
    item.genres,
    item.id,
    item.isAdult,
    item.malId,
    item.mediaType,
    item.nativeTitle,
    item.title,
    loadingChapters,
    readable,
  ]);

  const visibleStills = useMemo(
    () => previews.filter((p) => !brokenIds.has(p.id)),
    [brokenIds, previews]
  );

  const handleImageError = useCallback((id: string) => {
    setBrokenIds((prev) => {
      const next = new Set(prev);
      next.add(id);
      return next;
    });
  }, []);

  const stepLightbox = useCallback(
    (delta: number) => {
      setLightboxIdx((prev) => {
        if (prev === null || visibleStills.length === 0) return null;
        return resolveNextPreviewIndex(prev, visibleStills.length, delta);
      });
      setZoomed(false);
    },
    [visibleStills.length]
  );

  useEffect(() => {
    if (lightboxIdx === null) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setLightboxIdx(null);
        setZoomed(false);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        stepLightbox(1);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        stepLightbox(-1);
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [lightboxIdx, stepLightbox]);

  if (!allowed) return null;
  if (!loading && visibleStills.length === 0) return null;

  const headingLabel = readable
    ? isBn
      ? 'সেরা প্যানেল প্রিভিউ'
      : 'Best Panel Previews'
    : isBn
      ? 'দৃশ্যের প্রিভিউ স্ক্রিনশট'
      : 'Scene Previews';

  const activeStill =
    lightboxIdx !== null && visibleStills[lightboxIdx] ? visibleStills[lightboxIdx] : null;

  return (
    <section
      aria-label={headingLabel}
      data-testid="scene-preview-gallery"
      className="space-y-3 pt-1"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs sm:text-sm text-[#CBD0DA]">
          <Images className="w-4 h-4 text-[#d946ef] shrink-0" aria-hidden="true" />
          <h2 className="font-semibold text-white tracking-tight">{headingLabel}</h2>
          <span aria-hidden="true" className="text-[#9BA1AE]">·</span>
          <span className="text-xs text-[#9BA1AE] tabular-nums">
            {loading
              ? isBn
                ? 'লোড হচ্ছে...'
                : 'Loading frames...'
              : isBn
                ? `${visibleStills.length}টি স্ক্রিনশট · ক্লিক করে দেখুন`
                : `${visibleStills.length} Frames · Click to inspect`}
          </span>
        </div>
      </div>

      {loading ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 sm:gap-3 w-full min-w-0">
          {Array.from({ length: 6 }).map((_, i) => (
            <div
              key={`preview-skel-${i}`}
              className={`w-full min-w-0 rounded-xl bg-[#120d20] border border-white/[0.06] animate-pulse ${
                readable ? 'aspect-[3/4]' : 'aspect-video'
              }`}
            />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 sm:gap-3 w-full min-w-0">
          {visibleStills.map((still, idx) => (
            <button
              key={still.id}
              type="button"
              onClick={() => {
                setLightboxIdx(idx);
                setZoomed(false);
              }}
              aria-label={`Open preview ${idx + 1} of ${visibleStills.length}: ${still.caption}`}
              className={`group relative w-full min-w-0 rounded-xl overflow-hidden bg-[#0e0b16] border border-white/[0.1] hover:border-[#d946ef]/70 hover:-translate-y-0.5 focus-visible:outline-2 focus-visible:outline-[#a855f7] transition-all duration-200 text-left ${
                readable ? 'aspect-[3/4]' : 'aspect-video'
              }`}
            >
              <img
                src={still.imageUrl}
                alt={still.caption}
                referrerPolicy="no-referrer"
                loading="lazy"
                onError={() => handleImageError(still.id)}
                className="absolute inset-0 w-full h-full object-cover transition-transform duration-300 ease-out group-hover:scale-105"
              />
              <div
                aria-hidden="true"
                className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/15 to-transparent"
              />
              <div className="absolute top-1.5 right-1.5 w-6 h-6 rounded-lg bg-black/65 text-[#e9d5ff] flex items-center justify-center opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 transition-opacity">
                <Maximize2 className="w-3 h-3" aria-hidden="true" />
              </div>
              <div className="absolute inset-x-0 bottom-0 p-2 flex items-center justify-between gap-1.5 min-w-0">
                <span className="text-[11px] font-medium text-[#F4F5F7] truncate">
                  {still.caption}
                </span>
                <span className="text-[10px] font-mono tabular-nums text-[#c084fc] shrink-0">
                  {idx + 1}/{visibleStills.length}
                </span>
              </div>
            </button>
          ))}
        </div>
      )}

      {activeStill &&
        lightboxIdx !== null &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Scene Preview Viewer"
            className="fixed inset-0 z-[9999] bg-black/92 backdrop-blur-md flex flex-col justify-between p-4 sm:p-6"
            onClick={() => {
              setLightboxIdx(null);
              setZoomed(false);
            }}
          >
          {/* Lightbox Header */}
          <div
            className="flex items-center justify-between gap-4 max-w-6xl w-full mx-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="min-w-0">
              <p className="text-sm sm:text-base font-semibold text-white truncate">
                {item.title} — {activeStill.caption}
              </p>
              <p className="text-xs text-[#9BA1AE] tabular-nums">
                {activeStill.sourceLabel} · {lightboxIdx + 1} / {visibleStills.length}
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setZoomed((z) => !z)}
                aria-label={zoomed ? 'Fit preview to screen' : 'Zoom in preview'}
                className="px-3.5 py-2 rounded-xl bg-[#161026] hover:bg-[#23193b] text-[#e9d5ff] border border-white/15 text-xs font-semibold flex items-center gap-1.5 min-h-[44px] whitespace-nowrap transition-colors"
              >
                {zoomed ? (
                  <>
                    <ZoomOut className="w-4 h-4" aria-hidden="true" />
                    <span className="hidden sm:inline">{isBn ? 'ফিট ভিউ' : 'Fit View'}</span>
                  </>
                ) : (
                  <>
                    <ZoomIn className="w-4 h-4" aria-hidden="true" />
                    <span className="hidden sm:inline">{isBn ? 'জুম' : 'Zoom'}</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => {
                  setLightboxIdx(null);
                  setZoomed(false);
                }}
                aria-label="Close preview viewer"
                className="w-11 h-11 rounded-xl bg-[#161026] hover:bg-rose-600/80 text-white border border-white/15 flex items-center justify-center transition-colors"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* Main Image Stage */}
          <div
            className="relative flex-1 flex items-center justify-center max-w-6xl w-full mx-auto my-3 overflow-auto"
            onClick={(e) => e.stopPropagation()}
          >
            {visibleStills.length > 1 && (
              <button
                type="button"
                onClick={() => stepLightbox(-1)}
                aria-label="Previous preview screenshot"
                className="absolute left-2 sm:left-4 z-10 w-11 h-11 rounded-full bg-black/75 hover:bg-[#7c3aed] text-white border border-white/20 flex items-center justify-center transition-colors shadow-xl"
              >
                <ChevronLeft className="w-5 h-5" aria-hidden="true" />
              </button>
            )}

            <img
              src={activeStill.imageUrl}
              alt={`${item.title} ${activeStill.caption}`}
              referrerPolicy="no-referrer"
              onClick={() => setZoomed((z) => !z)}
              className={`rounded-xl select-none transition-transform duration-200 cursor-zoom-in ${
                zoomed
                  ? 'max-w-none w-auto max-h-none scale-125 cursor-zoom-out'
                  : 'max-h-[70vh] max-w-full object-contain'
              }`}
            />

            {visibleStills.length > 1 && (
              <button
                type="button"
                onClick={() => stepLightbox(1)}
                aria-label="Next preview screenshot"
                className="absolute right-2 sm:right-4 z-10 w-11 h-11 rounded-full bg-black/75 hover:bg-[#7c3aed] text-white border border-white/20 flex items-center justify-center transition-colors shadow-xl"
              >
                <ChevronRight className="w-5 h-5" aria-hidden="true" />
              </button>
            )}
          </div>

          {/* Bottom Thumbnail Strip */}
          {visibleStills.length > 1 && (
            <div
              className="flex items-center justify-center gap-2 overflow-x-auto pb-1 max-w-4xl w-full mx-auto"
              onClick={(e) => e.stopPropagation()}
            >
              {visibleStills.map((thumb, idx) => (
                <button
                  key={`lb-thumb-${thumb.id}`}
                  type="button"
                  onClick={() => {
                    setLightboxIdx(idx);
                    setZoomed(false);
                  }}
                  aria-label={`Jump to preview ${idx + 1}: ${thumb.caption}`}
                  className={`relative shrink-0 w-16 sm:w-20 aspect-video rounded-lg overflow-hidden border-2 transition-all ${
                    idx === lightboxIdx
                      ? 'border-[#d946ef] scale-105 opacity-100'
                      : 'border-white/15 opacity-60 hover:opacity-95'
                  }`}
                >
                  <img
                    src={thumb.imageUrl}
                    alt=""
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </button>
              ))}
            </div>
          )}
        </div>,
          document.body
        )}
    </section>
  );
}
