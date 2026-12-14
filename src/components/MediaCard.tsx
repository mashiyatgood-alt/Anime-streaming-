import { Play } from 'lucide-react';
import type { MediaItem, ProgressEntry } from '../types/media';
import { formatProgressLabel } from '../utils/progress';
import { MediaPoster } from './MediaPoster';

interface MediaCardProps {
  item: MediaItem;
  progress?: ProgressEntry;
  reason?: string;
  index?: number;
  onSelect: (item: MediaItem) => void;
}

export function MediaCard({ item, progress, reason, index = 0, onSelect }: MediaCardProps) {
  const staggerDelayMs = Math.min(index, 8) * 35;

  return (
    <button
      type="button"
      onClick={() => onSelect(item)}
      style={staggerDelayMs > 0 ? { animationDelay: `${staggerDelayMs}ms` } : undefined}
      className="group text-left flex flex-col w-full focus-visible:outline-2 focus-visible:outline-[#a855f7] rounded-xl transition-transform duration-300 active:scale-[0.98] animate-stagger-in"
    >
      <div className="relative aspect-[3/4] w-full rounded-2xl overflow-hidden bg-[#0e0b16] border border-white/[0.08] shadow-lg transition-all duration-300 group-hover:-translate-y-1.5 group-hover:border-[#a855f7]/60 group-hover:shadow-[0_14px_36px_rgba(168,85,247,0.34)]">
        <MediaPoster
          src={item.coverUrl}
          fallbackSrc={item.bannerUrl && item.bannerUrl !== item.coverUrl ? item.bannerUrl : undefined}
          alt={`${item.title} cover artwork`}
          title={item.title}
          origin={item.origin}
          mediaType={item.mediaType}
          className="w-full h-full object-cover transition-transform duration-500 ease-out group-hover:scale-105"
        />

        {/* Subtle Top-Edge Highlight & Gradient Overlay */}
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-t from-[#050508] via-black/25 to-transparent opacity-85 group-hover:opacity-70 transition-opacity duration-300"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-0 group-hover:opacity-100 transition-opacity duration-300 bg-gradient-to-tr from-transparent via-[#a855f7]/10 to-[#d946ef]/15"
        />

        {/* 18+ Adult Badge (only shown in verified search results) */}
        {item.isAdult && (
          <div className="absolute top-3 left-3 px-2 py-0.5 rounded-md bg-rose-600/90 backdrop-blur-md border border-rose-300/40 text-[10px] font-black tracking-wider text-white shadow">
            18+
          </div>
        )}

        {/* Floating Rating Badge */}
        <div className="absolute top-3 right-3 px-2.5 py-1 rounded-lg bg-black/70 backdrop-blur-md border border-[#a855f7]/35 flex items-center gap-1 text-xs font-mono-nums font-bold text-white shadow">
          <span className="text-[#d946ef]">★</span>
          <span>{item.rating.toFixed(1)}</span>
        </div>

        {/* Hover Play Button Overlay */}
        <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity duration-200 bg-black/35 backdrop-blur-[2px]">
          <div className="w-12 h-12 rounded-full bg-gradient-to-br from-[#d946ef] to-[#7c3aed] text-white flex items-center justify-center shadow-[0_0_24px_rgba(168,85,247,0.7)] transform scale-75 group-hover:scale-100 transition-transform duration-300">
            <Play className="w-5 h-5 fill-current ml-0.5" />
          </div>
        </div>

        {/* Progress bar or Bottom Tag */}
        {progress && progress.percentComplete > 0 ? (
          <div className="absolute bottom-0 left-0 right-0 p-3 space-y-1.5 bg-gradient-to-t from-black/95 via-black/80 to-transparent">
            <span className="block text-[11px] font-mono-nums text-[#F4F5F7] truncate">
              {formatProgressLabel(progress)}
            </span>
            <div className="h-1.5 w-full bg-white/20 rounded-full overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-[#d946ef] to-[#a855f7]"
                style={{ width: `${Math.min(100, Math.max(4, progress.percentComplete))}%` }}
              />
            </div>
          </div>
        ) : (
          <div className="absolute bottom-0 left-0 right-0 p-3 bg-gradient-to-t from-black/90 to-transparent">
            <span className="inline-block px-2 py-0.5 rounded text-[10px] font-semibold bg-white/10 text-[#CBD0DA] backdrop-blur-sm">
              {item.sourceLabel || item.mediaType}
            </span>
          </div>
        )}
      </div>

      <div className="mt-3 space-y-1 px-0.5">
        <h3 className="text-sm font-bold text-[#F4F5F7] group-hover:text-[#c084fc] line-clamp-1 leading-snug transition-colors">
          {item.title}
        </h3>
        <div className="flex items-center gap-1.5 text-xs text-[#9BA1AE] truncate">
          <span className="text-[#CBD0DA] font-medium">{item.origin}</span>
          <span aria-hidden="true" className="text-white/30">·</span>
          <span>{item.mediaType}</span>
          <span aria-hidden="true" className="text-white/30">·</span>
          <span>{item.year}</span>
        </div>
        {reason && (
          <p className="text-[11px] text-[#a855f7]/90 font-medium line-clamp-1 pt-0.5">{reason}</p>
        )}
      </div>
    </button>
  );
}
