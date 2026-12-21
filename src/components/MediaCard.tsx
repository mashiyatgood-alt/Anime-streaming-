import { memo, useRef } from 'react';
import { Play, X } from 'lucide-react';
import type { MediaItem, ProgressEntry } from '../types/media';
import { formatProgressLabel } from '../utils/progress';
import { MediaPoster } from './MediaPoster';

interface MediaCardProps {
  item: MediaItem;
  progress?: ProgressEntry;
  reason?: string;
  index?: number;
  onSelect: (item: MediaItem) => void;
  onRemove?: (item: MediaItem) => void;
  removeLabel?: string;
}

export const MediaCard = memo(function MediaCard({
  item,
  progress,
  reason,
  index = 0,
  onSelect,
  onRemove,
  removeLabel,
}: MediaCardProps) {
  const frameRef = useRef<HTMLDivElement | null>(null);
  const rectRef = useRef<DOMRect | null>(null);
  const rafRef = useRef<number>(0);
  const shouldStagger = index < 12;
  const staggerDelayMs = shouldStagger ? index * 26 : 0;

  const handlePointerEnter = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== 'mouse') return;
    if (document.documentElement.getAttribute('data-soraka-media-open') === 'true') return;
    const frame = frameRef.current;
    if (frame) {
      rectRef.current = frame.getBoundingClientRect();
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== 'mouse') return;
    if (document.documentElement.getAttribute('data-soraka-media-open') === 'true') return;
    const frame = frameRef.current;
    if (!frame) return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    if (document.documentElement.getAttribute('data-soraka-reduced-motion') === 'true') return;

    const clientX = e.clientX;
    const clientY = e.clientY;
    if (rafRef.current) return;
    rafRef.current = window.requestAnimationFrame(() => {
      rafRef.current = 0;
      const rect = rectRef.current || frame.getBoundingClientRect();
      rectRef.current = rect;
      if (rect.width <= 0 || rect.height <= 0) return;
      const px = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
      const py = Math.max(0, Math.min(1, (clientY - rect.top) / rect.height));
      const rotY = (px - 0.5) * 8;
      const rotX = (0.5 - py) * 8;
      frame.style.transform = `perspective(820px) translate3d(0, -5px, 0) rotateX(${rotX.toFixed(2)}deg) rotateY(${rotY.toFixed(2)}deg)`;
    });
  };

  const handlePointerLeave = () => {
    if (rafRef.current) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
    }
    rectRef.current = null;
    const frame = frameRef.current;
    if (frame) {
      frame.style.transform = '';
    }
  };

  return (
    <div
      className="relative group flex flex-col w-full soraka-card-item"
      onPointerEnter={handlePointerEnter}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
    >
      {onRemove && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onRemove(item);
          }}
          aria-label={removeLabel || `Remove ${item.title} from Continue Watching`}
          title={removeLabel || `Remove ${item.title}`}
          className="absolute top-2.5 left-2.5 z-20 w-7 h-7 rounded-full bg-[#090710]/90 hover:bg-rose-600 text-[#CBD0DA] hover:text-white border border-white/20 flex items-center justify-center shadow-lg transition-opacity duration-200 opacity-90 sm:opacity-0 sm:group-hover:opacity-100 focus-visible:opacity-100"
        >
          <X className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      )}

      <button
        type="button"
        onClick={() => onSelect(item)}
        style={staggerDelayMs > 0 ? { animationDelay: `${staggerDelayMs}ms` } : undefined}
        className={`text-left flex flex-col w-full focus-visible:outline-2 focus-visible:outline-[var(--soraka-accent)] rounded-2xl transition-transform duration-200 active:scale-[0.97] ${
          shouldStagger ? 'animate-stagger-in' : ''
        }`}
      >
        <div
          ref={frameRef}
          className="soraka-poster-frame soraka-tilt-frame relative aspect-[3/4] w-full overflow-hidden"
        >
          <MediaPoster
            src={item.coverUrl}
            fallbackSrc={item.bannerUrl && item.bannerUrl !== item.coverUrl ? item.bannerUrl : undefined}
            alt={`${item.title} cover artwork`}
            title={item.title}
            origin={item.origin}
            mediaType={item.mediaType}
            className="w-full h-full object-cover transition-transform duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:scale-[1.06]"
          />

          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-t from-black/88 via-black/14 to-black/22 opacity-75 group-hover:opacity-55 transition-opacity duration-300"
          />
          <div
            aria-hidden="true"
            className="soraka-card-glare pointer-events-none"
          />
          <div
            aria-hidden="true"
            className="soraka-card-sheen pointer-events-none"
          />

          {item.isAdult && !onRemove && (
            <span className="absolute top-2.5 left-2.5 px-1.5 py-0.5 rounded bg-rose-600/90 text-[10px] font-black tracking-wider text-white shadow-sm">
              18+
            </span>
          )}

          <div
            aria-hidden="true"
            className="pointer-events-none absolute top-0 right-0 w-24 h-16 bg-[radial-gradient(ellipse_at_top_right,rgba(0,0,0,0.78)_0%,rgba(0,0,0,0.34)_48%,transparent_78%)]"
          />

          <div className="absolute top-2.5 right-3 flex items-center gap-1 text-[11px] font-mono-nums font-bold text-white drop-shadow-[0_1px_4px_rgba(0,0,0,0.95)]">
            <span className="text-[var(--soraka-accent-2)]">★</span>
            <span>{item.rating.toFixed(1)}</span>
          </div>

          <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity duration-300 bg-black/22">
            <div className="soraka-play-halo w-12 h-12 rounded-full bg-black/50 ring-1 ring-white/40 text-white flex items-center justify-center shadow-[0_12px_30px_rgba(0,0,0,0.5)] transform scale-75 group-hover:scale-100 transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)]">
              <Play className="w-5 h-5 fill-current ml-0.5" aria-hidden="true" />
            </div>
          </div>

          {progress && progress.percentComplete > 0 ? (
            <div className="absolute bottom-0 left-0 right-0">
              <div className="px-3 pb-2 pt-4 bg-gradient-to-t from-black/90 to-transparent">
                <span className="block text-[10px] font-mono-nums font-semibold text-white/95 truncate">
                  {formatProgressLabel(progress)}
                </span>
              </div>
              <div className="h-[3px] w-full bg-white/20">
                <div
                  className="h-full transition-[width] duration-500"
                  style={{
                    width: `${Math.min(100, Math.max(4, progress.percentComplete))}%`,
                    background: 'linear-gradient(90deg, var(--soraka-accent), var(--soraka-accent-2))',
                    boxShadow: '0 0 10px rgba(var(--soraka-accent-2-rgb), 0.75)',
                  }}
                />
              </div>
            </div>
          ) : (
            <div className="absolute bottom-0 left-0 right-0 px-3 pb-2.5 pt-6 bg-gradient-to-t from-black/82 to-transparent opacity-0 translate-y-1.5 group-hover:opacity-100 group-hover:translate-y-0 transition-all duration-300">
              <span className="block text-[10px] font-semibold tracking-wide text-white/90 truncate">
                {item.sourceLabel || item.mediaType}
              </span>
            </div>
          )}
        </div>

        <div className="mt-2.5 space-y-0.5 px-0.5">
          <h3 className="text-[13px] sm:text-sm font-bold text-[#F4F5F7] group-hover:text-[var(--soraka-accent-2)] line-clamp-1 leading-snug transition-colors duration-200">
            {item.title}
          </h3>
          <div className="flex items-center gap-1.5 text-[11px] text-[#9BA1AE] truncate">
            <span className="text-[#CBD0DA] font-medium">{item.origin}</span>
            <span aria-hidden="true" className="text-white/25">·</span>
            <span>{item.mediaType}</span>
            <span aria-hidden="true" className="text-white/25">·</span>
            <span className="font-mono-nums">{item.year}</span>
          </div>
          {reason && (
            <p className="text-[11px] text-[var(--soraka-accent)] font-medium line-clamp-1 pt-0.5">{reason}</p>
          )}
        </div>
      </button>
    </div>
  );
});
