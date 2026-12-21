import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Check,
  ImagePlus,
  Infinity as InfinityIcon,
  Link2,
  Loader2,
  Search,
  Sparkles,
  Wallpaper,
  X,
} from 'lucide-react';
import {
  PROFILE_AVATAR_OPTIONS,
  PROFILE_BANNER_OPTIONS,
} from '../data/profileCustomization';
import { useI18n } from '../context/I18nContext';
import { compressCanvasImageForCloud } from '../utils/profileMedia';

interface AnimeMediaItem {
  id: string;
  name: string;
  subtitle: string;
  imageUrl: string;
  accentColor?: string;
}

interface InfiniteAnimeMediaPickerProps {
  kind: 'avatar' | 'banner';
  activeUrl?: string;
  activeWallpaperUrl?: string;
  onSelect: (url: string, label?: string) => void;
  onSetAsSiteWallpaper?: (url: string, label?: string) => void;
  maxGridHeightClass?: string;
}

const AVATAR_QUICK_TAGS = [
  { label: 'Popular', query: '' },
  { label: 'Gojo', query: 'Gojo' },
  { label: 'Jinwoo', query: 'Sung Jinwoo' },
  { label: 'Luffy', query: 'Luffy' },
  { label: 'Zoro', query: 'Zoro' },
  { label: 'Naruto', query: 'Naruto' },
  { label: 'Itachi', query: 'Itachi' },
  { label: 'Levi', query: 'Levi' },
  { label: 'Mikasa', query: 'Mikasa' },
  { label: 'Makima', query: 'Makima' },
  { label: 'Frieren', query: 'Frieren' },
  { label: 'Zero Two', query: 'Zero Two' },
  { label: 'Killua', query: 'Killua' },
  { label: 'Tanjiro', query: 'Tanjiro' },
  { label: 'Goku', query: 'Goku' },
  { label: 'Rimuru', query: 'Rimuru' },
];

const BANNER_QUICK_GENRES = [
  { label: 'All Trending', genre: '' },
  { label: 'Action', genre: 'Action' },
  { label: 'Fantasy', genre: 'Fantasy' },
  { label: 'Sci-Fi', genre: 'Sci-Fi' },
  { label: 'Adventure', genre: 'Adventure' },
  { label: 'Romance', genre: 'Romance' },
  { label: 'Supernatural', genre: 'Supernatural' },
  { label: 'Mystery', genre: 'Mystery' },
  { label: 'Drama', genre: 'Drama' },
  { label: 'Slice of Life', genre: 'Slice of Life' },
];

export function InfiniteAnimeMediaPicker({
  kind,
  activeUrl = '',
  activeWallpaperUrl = '',
  onSelect,
  onSetAsSiteWallpaper,
  maxGridHeightClass = 'max-h-[420px]',
}: InfiniteAnimeMediaPickerProps) {
  const { locale } = useI18n();
  const [searchInput, setSearchInput] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [selectedGenre, setSelectedGenre] = useState('');
  const [items, setItems] = useState<AnimeMediaItem[]>([]);
  const [page, setPage] = useState(1);
  const [hasNextPage, setHasNextPage] = useState(true);
  const [totalCount, setTotalCount] = useState<number>(0);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [customUrlInput, setCustomUrlInput] = useState('');
  const [showUrlBar, setShowUrlBar] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const requestSeqRef = useRef(0);

  // Debounce search query for responsive typing
  useEffect(() => {
    const t = window.setTimeout(() => {
      setDebouncedQuery(searchInput.trim());
    }, 240);
    return () => window.clearTimeout(t);
  }, [searchInput]);

  // Reset search when switching kind
  useEffect(() => {
    setSearchInput('');
    setDebouncedQuery('');
    setSelectedGenre('');
    setErrorMsg(null);
  }, [kind]);

  const fetchMediaPage = useCallback(
    async (targetPage: number, append: boolean) => {
      const seq = ++requestSeqRef.current;
      if (append) {
        setLoadingMore(true);
      } else {
        setLoading(true);
      }
      setErrorMsg(null);

      try {
        const params = new URLSearchParams();
        params.set('page', String(targetPage));
        params.set('perPage', kind === 'avatar' ? '24' : '18');
        if (debouncedQuery) params.set('q', debouncedQuery);
        if (kind === 'banner' && selectedGenre) params.set('genre', selectedGenre);

        const endpoint =
          kind === 'avatar'
            ? `/api/media/anime-avatars?${params.toString()}`
            : `/api/media/anime-banners?${params.toString()}`;

        const res = await fetch(endpoint);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        if (seq !== requestSeqRef.current) return;

        const fetched: AnimeMediaItem[] = Array.isArray(data?.items)
          ? data.items
              .map((x: any) => {
                const resolvedImg =
                  (typeof x?.imageUrl === 'string' && x.imageUrl) ||
                  (typeof x?.bannerUrl === 'string' && x.bannerUrl) ||
                  (typeof x?.coverUrl === 'string' && x.coverUrl) ||
                  '';
                const resolvedName =
                  (typeof x?.name === 'string' && x.name) ||
                  (typeof x?.title === 'string' && x.title) ||
                  (kind === 'avatar' ? 'Anime Character' : 'Anime Banner');
                const resolvedSub =
                  (typeof x?.subtitle === 'string' && x.subtitle) ||
                  (typeof x?.animeTitle === 'string' && x.animeTitle) ||
                  (Array.isArray(x?.genres) && x.genres.length > 0
                    ? `${x.genres.slice(0, 2).join(' · ')}${x?.year ? ` · ${x.year}` : ''}`
                    : '');
                return {
                  id: String(x?.id || resolvedImg),
                  name: resolvedName,
                  subtitle: resolvedSub,
                  imageUrl: resolvedImg,
                  accentColor: typeof x?.accentColor === 'string' ? x.accentColor : undefined,
                };
              })
              .filter((item: AnimeMediaItem) => Boolean(item.imageUrl))
          : [];

        // On initial default view (page 1, no search/genre), prepend curated Soraka originals
        const curatedStarter: AnimeMediaItem[] =
          !append && !debouncedQuery && !selectedGenre
            ? kind === 'avatar'
              ? PROFILE_AVATAR_OPTIONS.slice(0, 6).map((opt) => ({
                  id: `curated-av-${opt.id}`,
                  name: opt.label,
                  subtitle: opt.category,
                  imageUrl: opt.url,
                }))
              : PROFILE_BANNER_OPTIONS.slice(0, 4).map((opt) => ({
                  id: `curated-bn-${opt.id}`,
                  name: opt.label,
                  subtitle: opt.subtitle,
                  imageUrl: opt.url,
                }))
            : [];

        setItems((prev) => {
          const base = append ? prev : curatedStarter;
          const seen = new Set(base.map((i) => i.imageUrl));
          const merged = [...base];
          for (const item of fetched) {
            if (!seen.has(item.imageUrl)) {
              seen.add(item.imageUrl);
              merged.push(item);
            }
          }
          return merged;
        });

        setPage(targetPage);
        setHasNextPage(Boolean(data?.hasNextPage));
        setTotalCount(Number(data?.total) || 0);
      } catch {
        if (seq !== requestSeqRef.current) return;
        // Graceful fallback to local curated options if network fails
        if (!append) {
          const fallbackItems: AnimeMediaItem[] =
            kind === 'avatar'
              ? PROFILE_AVATAR_OPTIONS.map((opt) => ({
                  id: `fallback-av-${opt.id}`,
                  name: opt.label,
                  subtitle: opt.category,
                  imageUrl: opt.url,
                }))
              : PROFILE_BANNER_OPTIONS.map((opt) => ({
                  id: `fallback-bn-${opt.id}`,
                  name: opt.label,
                  subtitle: opt.subtitle,
                  imageUrl: opt.url,
                }));
          setItems(fallbackItems);
          setHasNextPage(false);
        }
        setErrorMsg(
          locale === 'bn'
            ? 'লাইভ অ্যানিমে গ্যালারি লোড করতে সমস্যা হয়েছে, লোকাল কালেকশন দেখানো হচ্ছে।'
            : 'Live anime gallery temporarily unavailable — showing starter collection.'
        );
      } finally {
        if (seq === requestSeqRef.current) {
          setLoading(false);
          setLoadingMore(false);
        }
      }
    },
    [debouncedQuery, kind, locale, selectedGenre]
  );

  useEffect(() => {
    void fetchMediaPage(1, false);
  }, [fetchMediaPage]);

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);
    if (!file.type.startsWith('image/')) {
      setErrorMsg(locale === 'bn' ? 'দয়া করে একটি ছবি ফাইল সিলেক্ট করুন।' : 'Please select an image file.');
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const compressed = compressCanvasImageForCloud(img, kind);
        if (compressed) {
          onSelect(compressed, file.name);
          return;
        }
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        if (kind === 'avatar') {
          const size = 160;
          canvas.width = size;
          canvas.height = size;
          const minSide = Math.min(img.width, img.height);
          const sx = (img.width - minSide) / 2;
          const sy = (img.height - minSide) / 2;
          ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);
        } else {
          const targetW = Math.min(520, img.width);
          const targetH = Math.max(180, Math.min(340, Math.round((targetW / img.width) * img.height)));
          canvas.width = targetW;
          canvas.height = targetH;
          ctx.drawImage(img, 0, 0, targetW, targetH);
        }

        let quality = 0.65;
        const maxLen = kind === 'avatar' ? 9200 : 15000;
        let dataUrl = canvas.toDataURL('image/jpeg', quality);
        while (dataUrl.length > maxLen && quality > 0.25) {
          quality -= 0.1;
          dataUrl = canvas.toDataURL('image/jpeg', quality);
        }
        if (dataUrl.length > maxLen) {
          setErrorMsg(
            locale === 'bn'
              ? 'ছবিটি অনেক বড়। ছোট সাইজের ছবি বা HD অ্যানিমে লিংক ব্যবহার করুন।'
              : 'Image is too large for cloud sync. Please pick a smaller image or select from the gallery.'
          );
          return;
        }
        onSelect(dataUrl, file.name);
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleApplyCustomUrl = () => {
    const clean = customUrlInput.trim();
    if (!/^https?:\/\//i.test(clean)) {
      setErrorMsg(
        locale === 'bn'
          ? 'সঠিক https:// ইমেজ লিংক দিন।'
          : 'Please enter a valid https:// image URL.'
      );
      return;
    }
    setErrorMsg(null);
    onSelect(clean, 'Custom URL');
    setCustomUrlInput('');
    setShowUrlBar(false);
  };

  return (
    <div className="space-y-4">
      {/* Top Bar: Search + Upload + Paste URL */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#9BA1AE] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder={
              kind === 'avatar'
                ? locale === 'bn'
                  ? 'যেকোনো অ্যানিমে ক্যারেক্টার খুঁজুন (যেমন: Gojo, Luffy, Jinwoo, Mikasa)...'
                  : 'Search infinite anime characters (Gojo, Jinwoo, Luffy, Mikasa, Frieren)...'
                : locale === 'bn'
                  ? 'যেকোনো অ্যানিমে HD ব্যানার খুঁজুন (যেমন: Solo Leveling, One Piece, Cyberpunk)...'
                  : 'Search infinite HD anime banners (Solo Leveling, One Piece, JJK, Demon Slayer)...'
            }
            aria-label={kind === 'avatar' ? 'Search anime avatars' : 'Search anime banners'}
            className="w-full pl-10 pr-9 py-2.5 rounded-xl bg-black/45 border border-white/15 focus:border-[var(--soraka-accent)] text-xs sm:text-sm text-white placeholder:text-[#9BA1AE] outline-none transition-colors"
          />
          {searchInput && (
            <button
              type="button"
              onClick={() => setSearchInput('')}
              aria-label="Clear search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-lg text-[#9BA1AE] hover:text-white hover:bg-white/10"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={handleFileUpload}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="px-3.5 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-xs font-bold text-white flex items-center gap-1.5 transition-colors"
          >
            <ImagePlus className="w-3.5 h-3.5 text-[var(--soraka-accent-2)]" />
            <span>{locale === 'bn' ? 'ছবি আপলোড' : 'Upload'}</span>
          </button>

          <button
            type="button"
            onClick={() => setShowUrlBar((prev) => !prev)}
            className={`px-3 py-2.5 rounded-xl border text-xs font-bold flex items-center gap-1.5 transition-colors ${
              showUrlBar
                ? 'bg-[var(--soraka-accent)]/25 border-[var(--soraka-accent)] text-white'
                : 'bg-white/5 hover:bg-white/15 border-white/15 text-[#CBD0DA]'
            }`}
          >
            <Link2 className="w-3.5 h-3.5" />
            <span>{locale === 'bn' ? 'লিংক' : 'URL'}</span>
          </button>
        </div>
      </div>

      {/* Custom URL Input Drawer */}
      {showUrlBar && (
        <div className="flex items-center gap-2 p-2.5 rounded-xl bg-black/40 border border-white/15">
          <input
            type="url"
            value={customUrlInput}
            onChange={(e) => setCustomUrlInput(e.target.value)}
            placeholder="https://images.example.com/my-anime-image.jpg"
            className="flex-1 px-3 py-2 rounded-lg bg-black/60 border border-white/10 text-xs text-white placeholder:text-[#9BA1AE] outline-none"
          />
          <button
            type="button"
            onClick={handleApplyCustomUrl}
            className="px-3.5 py-2 rounded-lg soraka-btn-primary text-xs font-bold shrink-0"
          >
            {locale === 'bn' ? 'সেট করুন' : 'Apply'}
          </button>
        </div>
      )}

      {/* Quick Filter Chips */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
        {kind === 'avatar'
          ? AVATAR_QUICK_TAGS.map((tag) => {
              const active = searchInput.trim().toLowerCase() === tag.query.toLowerCase();
              return (
                <button
                  key={tag.label}
                  type="button"
                  onClick={() => setSearchInput(tag.query)}
                  className={`px-3 py-1.5 rounded-xl text-[11px] font-bold whitespace-nowrap transition-all ${
                    active
                      ? 'soraka-btn-primary text-white'
                      : 'bg-white/[0.06] hover:bg-white/[0.14] text-[#CBD0DA]'
                  }`}
                >
                  {tag.label}
                </button>
              );
            })
          : BANNER_QUICK_GENRES.map((g) => {
              const active = selectedGenre === g.genre;
              return (
                <button
                  key={g.label}
                  type="button"
                  onClick={() => setSelectedGenre(g.genre)}
                  className={`px-3 py-1.5 rounded-xl text-[11px] font-bold whitespace-nowrap transition-all ${
                    active
                      ? 'soraka-btn-primary text-white'
                      : 'bg-white/[0.06] hover:bg-white/[0.14] text-[#CBD0DA]'
                  }`}
                >
                  {g.label}
                </button>
              );
            })}
      </div>

      {/* Status Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#9BA1AE]">
        <span className="inline-flex items-center gap-1.5 font-semibold text-white/80">
          <InfinityIcon className="w-3.5 h-3.5 text-[var(--soraka-accent-2)]" />
          {locale === 'bn'
            ? `ফ্রি ইনফাইনাইট লাইব্রেরি • কোনো অ্যাড লাগবে না (${items.length}টি লোড হয়েছে${totalCount > items.length ? ` / ${totalCount.toLocaleString()}+` : ''})`
            : `100% Free Infinite Library · Zero Ads (${items.length} loaded${totalCount > items.length ? ` of ${totalCount.toLocaleString()}+` : ''})`}
        </span>
        {loading && (
          <span className="inline-flex items-center gap-1 text-[var(--soraka-accent-2)] font-semibold">
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
            <span>{locale === 'bn' ? 'লোড হচ্ছে...' : 'Loading live anime art...'}</span>
          </span>
        )}
      </div>

      {errorMsg && (
        <p className="text-xs text-amber-300 bg-amber-500/10 border border-amber-400/30 rounded-xl px-3 py-2">
          {errorMsg}
        </p>
      )}

      {/* Results Grid */}
      <div className={`${maxGridHeightClass} overflow-y-auto pr-1 space-y-4`}>
        {loading && items.length === 0 ? (
          <div
            className={
              kind === 'avatar'
                ? 'grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 gap-3'
                : 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3'
            }
          >
            {Array.from({ length: kind === 'avatar' ? 12 : 6 }).map((_, idx) => (
              <div
                key={idx}
                className={`soraka-skeleton rounded-2xl ${kind === 'avatar' ? 'h-28' : 'h-32'}`}
              />
            ))}
          </div>
        ) : items.length === 0 ? (
          <div className="py-12 text-center rounded-2xl bg-black/30 border border-white/10 space-y-2">
            <Sparkles className="w-6 h-6 mx-auto text-[var(--soraka-accent-2)]" />
            <p className="text-sm font-bold text-white">
              {locale === 'bn' ? 'কোনো ছবি পাওয়া যায়নি' : 'No matching anime art found'}
            </p>
            <p className="text-xs text-[#9BA1AE]">
              {locale === 'bn'
                ? 'অন্য ক্যারেক্টার বা অ্যানিমের নাম লিখে চেষ্টা করুন।'
                : 'Try searching another anime character or title (e.g., Gojo, Luffy, Solo Leveling).'}
            </p>
          </div>
        ) : kind === 'avatar' ? (
          <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 gap-2.5">
            {items.map((item) => {
              const selected = activeUrl === item.imageUrl;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelect(item.imageUrl, item.name)}
                  className={`group p-2 rounded-2xl border text-center space-y-1.5 transition-all ${
                    selected
                      ? 'bg-white/15 border-[var(--soraka-accent-2)] ring-2 ring-[var(--soraka-accent)]'
                      : 'bg-black/35 border-white/10 hover:border-[var(--soraka-accent)]/60 hover:bg-white/[0.08]'
                  }`}
                >
                  <div className="relative w-16 h-16 mx-auto rounded-full overflow-hidden bg-black/50 border border-white/15">
                    <img
                      src={item.imageUrl}
                      alt={item.name}
                      loading="lazy"
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                    />
                    {selected && (
                      <span className="absolute inset-0 bg-black/45 flex items-center justify-center">
                        <Check className="w-5 h-5 text-emerald-400" />
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] font-bold text-white truncate">{item.name}</p>
                  {item.subtitle && (
                    <p className="text-[9px] text-[#9BA1AE] truncate">{item.subtitle}</p>
                  )}
                </button>
              );
            })}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {items.map((item) => {
              const selected = activeUrl === item.imageUrl;
              const isWallpaper = Boolean(activeWallpaperUrl && activeWallpaperUrl === item.imageUrl);
              return (
                <div
                  key={item.id}
                  className={`group rounded-2xl overflow-hidden border transition-all flex flex-col ${
                    selected
                      ? 'border-[var(--soraka-accent-2)] ring-2 ring-[var(--soraka-accent)] bg-white/10'
                      : 'border-white/10 hover:border-[var(--soraka-accent)]/60 bg-black/40'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onSelect(item.imageUrl, item.name)}
                    className="relative h-28 w-full text-left overflow-hidden bg-black/60"
                  >
                    <img
                      src={item.imageUrl}
                      alt={item.name}
                      loading="lazy"
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                    />
                    <div
                      aria-hidden="true"
                      className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/20 to-transparent"
                    />
                    {selected && (
                      <span className="absolute top-2 right-2 px-2 py-0.5 rounded-md bg-emerald-500 text-black text-[10px] font-black flex items-center gap-1">
                        <Check className="w-3 h-3" /> Active Banner
                      </span>
                    )}
                    <div className="absolute bottom-2 left-2.5 right-2.5">
                      <p className="text-xs font-extrabold text-white truncate drop-shadow">
                        {item.name}
                      </p>
                      {item.subtitle && (
                        <p className="text-[10px] text-white/75 truncate">{item.subtitle}</p>
                      )}
                    </div>
                  </button>

                  {onSetAsSiteWallpaper && (
                    <div className="px-2.5 py-2 bg-black/50 border-t border-white/[0.08] flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => onSelect(item.imageUrl, item.name)}
                        className="flex-1 py-1.5 px-2 rounded-lg bg-white/10 hover:bg-white/20 text-[10px] font-bold text-white transition-colors"
                      >
                        {locale === 'bn' ? 'প্রোফাইল ব্যানার' : 'Profile Banner'}
                      </button>
                      <button
                        type="button"
                        onClick={() => onSetAsSiteWallpaper(item.imageUrl, item.name)}
                        className={`flex-1 py-1.5 px-2 rounded-lg text-[10px] font-bold flex items-center justify-center gap-1 transition-colors ${
                          isWallpaper
                            ? 'bg-emerald-500/25 border border-emerald-400/50 text-emerald-200'
                            : 'bg-[var(--soraka-accent)]/25 hover:bg-[var(--soraka-accent)]/40 text-white'
                        }`}
                      >
                        <Wallpaper className="w-3 h-3" />
                        <span>
                          {isWallpaper
                            ? locale === 'bn'
                              ? 'ওয়ালপেপার চালু'
                              : 'Active BG'
                            : locale === 'bn'
                              ? 'সাইট ওয়ালপেপার'
                              : 'Site BG'}
                        </span>
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* Load More Pagination Button */}
        {hasNextPage && items.length > 0 && (
          <div className="pt-1 pb-2 flex justify-center">
            <button
              type="button"
              disabled={loadingMore}
              onClick={() => void fetchMediaPage(page + 1, true)}
              className="px-5 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-xs font-bold text-white flex items-center gap-2 transition-all disabled:opacity-60"
            >
              {loadingMore ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>{locale === 'bn' ? 'আরও লোড হচ্ছে...' : 'Loading more anime art...'}</span>
                </>
              ) : (
                <>
                  <InfinityIcon className="w-4 h-4 text-[var(--soraka-accent-2)]" />
                  <span>
                    {kind === 'avatar'
                      ? locale === 'bn'
                        ? 'আরও অ্যানিমে প্রোফাইল পিকচার লোড করুন'
                        : 'Load More Anime Avatars'
                      : locale === 'bn'
                        ? 'আরও HD অ্যানিমে ব্যানার লোড করুন'
                        : 'Load More HD Anime Banners'}
                  </span>
                </>
              )}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
