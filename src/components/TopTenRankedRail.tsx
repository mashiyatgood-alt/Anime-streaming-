import { memo, useRef } from 'react';
import { ChevronLeft, ChevronRight, Play, Star } from 'lucide-react';
import type { MediaItem } from '../types/media';
import { MediaPoster } from './MediaPoster';

interface TopTenRankedRailProps {
  items: MediaItem[];
  locale: 'en' | 'bn';
  onSelect: (item: MediaItem) => void;
  onWatch: (item: MediaItem) => void;
}

/**
 * Editorial Top 10 Ranked Showcase featuring uniform poster heights paired
 * with crisp oversized outlined tabular display numerals aligned cleanly along
 * a single baseline.
 */
export const TopTenRankedRail = memo(function TopTenRankedRail({
  items,
  locale,
  onSelect,
  onWatch,
}: TopTenRankedRailProps) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const topTen = items.slice(0, 10);
  const isBn = locale === 'bn';

  if (topTen.length < 3) return null;

  return (
    <section
      aria-label={isBn ? 'আজকের টপ ১০ র‍্যাংকিং' : 'Top 10 Ranked Showcase'}
      className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-5"
    >
      <div className="flex items-end justify-between gap-4 border-b border-white/[0.07] pb-3.5">
        <div className="flex items-center gap-3">
          <span className="soraka-section-bar" aria-hidden="true" />
          <div>
            <p className="text-[11px] font-mono-nums font-bold uppercase tracking-[0.18em] text-[var(--soraka-accent-2)]">
              {isBn ? 'সোরাকা চার্ট · গ্লোবাল' : 'SORAKA CHARTS · GLOBAL'}
            </p>
            <h2 className="font-display text-xl sm:text-2xl font-extrabold text-[#F4F5F7] tracking-tight">
              {isBn ? 'আজকের টপ ১০ ট্রেন্ডিং' : 'Top 10 Right Now'}
            </h2>
          </div>
        </div>

        <div className="hidden sm:flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => scrollRef.current?.scrollBy({ left: -560, behavior: 'smooth' })}
            aria-label={isBn ? 'টপ ১০ বামে স্ক্রল করুন' : 'Scroll Top 10 left'}
            className="w-9 h-9 rounded-full soraka-btn-glass flex items-center justify-center"
          >
            <ChevronLeft className="w-4 h-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => scrollRef.current?.scrollBy({ left: 560, behavior: 'smooth' })}
            aria-label={isBn ? 'টপ ১০ ডানে স্ক্রল করুন' : 'Scroll Top 10 right'}
            className="w-9 h-9 rounded-full soraka-btn-glass flex items-center justify-center"
          >
            <ChevronRight className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      <div
        ref={scrollRef}
        className="flex items-end gap-5 sm:gap-7 overflow-x-auto pb-5 pt-2 snap-x snap-mandatory no-scrollbar"
      >
        {topTen.map((item, idx) => {
          const rank = idx + 1;
          return (
            <article
              key={`top10-${item.id}`}
              className="group relative snap-start shrink-0 flex items-end"
            >
              {/* Fixed-width container so every poster keeps the exact same height */}
              <span
                aria-hidden="true"
                className="soraka-rank-numeral select-none pointer-events-none shrink-0 font-display font-black leading-[0.82] text-right -mr-3.5 sm:-mr-4 pb-1 z-0 transition-transform duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:-translate-y-1.5 group-hover:scale-105"
                style={{
                  width: rank === 10 ? '4.8rem' : '3.8rem',
                  fontSize: rank === 10 ? '4.4rem' : '5.6rem',
                }}
              >
                {rank}
              </span>

              <div className="relative z-10 w-[162px] sm:w-[186px] shrink-0">
                <button
                  type="button"
                  onClick={() => onSelect(item)}
                  className="block w-full text-left focus-visible:outline-2 focus-visible:outline-[var(--soraka-accent-2)] rounded-2xl"
                >
                  <div className="soraka-poster-frame relative aspect-[3/4] w-full overflow-hidden rounded-2xl">
                    <MediaPoster
                      src={item.coverUrl}
                      fallbackSrc={item.bannerUrl}
                      alt={`${item.title} cover`}
                      title={item.title}
                      origin={item.origin}
                      mediaType={item.mediaType}
                      className="w-full h-full object-cover transition-transform duration-700 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:scale-[1.08]"
                    />
                    <div
                      aria-hidden="true"
                      className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/14 to-transparent"
                    />
                    <div aria-hidden="true" className="soraka-card-glare pointer-events-none" />
                    <div aria-hidden="true" className="soraka-card-sheen pointer-events-none" />

                    <div className="absolute top-2.5 right-2.5 flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-black/55 backdrop-blur-sm text-[11px] font-mono-nums font-bold text-white">
                      <Star className="w-3 h-3 text-[var(--soraka-accent-2)] fill-[var(--soraka-accent-2)]" aria-hidden="true" />
                      <span>{item.rating.toFixed(1)}</span>
                    </div>

                    <div className="absolute bottom-0 left-0 right-0 p-3 space-y-0.5">
                      <h3 className="text-xs sm:text-[13px] font-extrabold text-white line-clamp-1 group-hover:text-[var(--soraka-accent-2)] transition-colors">
                        {item.title}
                      </h3>
                      <p className="text-[10px] text-[#CBD0DA]/85 truncate font-medium">
                        {item.origin} · {item.year}
                      </p>
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => onWatch(item)}
                  aria-label={isBn ? `${item.title} প্লে করুন` : `Watch ${item.title}`}
                  className="absolute bottom-3 right-3 z-20 w-8 h-8 rounded-full soraka-btn-primary text-white flex items-center justify-center opacity-0 translate-y-1 group-hover:opacity-100 group-hover:translate-y-0 transition-all duration-300 shadow-lg"
                >
                  <Play className="w-3.5 h-3.5 fill-current ml-0.5" aria-hidden="true" />
                </button>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
});
