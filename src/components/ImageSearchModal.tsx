import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Camera,
  Clock,
  ImagePlus,
  Link2,
  Loader2,
  Play,
  Search,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { MediaItem } from '../types/media';
import {
  MAX_IMAGE_UPLOAD_BYTES,
  buildMediaItemFromMatch,
  findCatalogMatchForScene,
  isAllowedImageMime,
  isSafeImageSearchUrl,
  type ImageSearchMatch,
} from '../utils/imageSearch';

interface ImageSearchModalProps {
  isOpen: boolean;
  onClose: () => void;
  catalog: MediaItem[];
  includeAdult?: boolean;
  isBn?: boolean;
  onSelectMedia: (item: MediaItem) => void;
  onSearchTitle: (title: string) => void;
}

export function ImageSearchModal({
  isOpen,
  onClose,
  catalog,
  includeAdult = false,
  isBn = false,
  onSelectMedia,
  onSearchTitle,
}: ImageSearchModalProps) {
  const [imageUrlInput, setImageUrlInput] = useState('');
  const [previewSrc, setPreviewSrc] = useState<string | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [matches, setMatches] = useState<ImageSearchMatch[]>([]);
  const [hasSearched, setHasSearched] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const resetState = useCallback(() => {
    setImageUrlInput('');
    setPreviewSrc(null);
    setDragActive(false);
    setLoading(false);
    setError(null);
    setMatches([]);
    setHasSearched(false);
  }, []);

  const runImageSearch = useCallback(
    async (payload: { imageBase64?: string; imageUrl?: string }) => {
      setLoading(true);
      setError(null);
      setMatches([]);
      setHasSearched(false);

      try {
        const res = await fetch('/api/image-search', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ...payload, includeAdult }),
        });
        const data = await res.json().catch(() => null);
        if (!res.ok) {
          throw new Error(
            data?.error ||
              (isBn
                ? 'ছবিটি ম্যাচ করা যায়নি। আরেকটি পরিষ্কার স্ক্রিনশট দিন।'
                : 'Unable to match this image right now. Try a clearer anime screenshot.')
          );
        }
        const list = Array.isArray(data?.matches) ? (data.matches as ImageSearchMatch[]) : [];
        setMatches(list);
        setHasSearched(true);
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : isBn
              ? 'ইমেজ সার্চ ব্যর্থ হয়েছে।'
              : 'Image search failed. Please try again.'
        );
      } finally {
        setLoading(false);
      }
    },
    [includeAdult, isBn]
  );

  const handleFileSelected = useCallback(
    (file: File | null | undefined) => {
      if (!file) return;
      if (!isAllowedImageMime(file.type)) {
        setError(
          isBn
            ? 'শুধুমাত্র JPG, PNG, WebP বা GIF ছবি সাপোর্ট করে।'
            : 'Please upload a JPG, PNG, WebP, or GIF image.'
        );
        return;
      }
      if (file.size > MAX_IMAGE_UPLOAD_BYTES) {
        setError(
          isBn
            ? 'ছবির সাইজ ৬ MB-এর কম হতে হবে।'
            : 'Image size must be under 6 MB.'
        );
        return;
      }

      const reader = new FileReader();
      reader.onload = () => {
        const result = typeof reader.result === 'string' ? reader.result : '';
        if (!result) return;
        setPreviewSrc(result);
        setImageUrlInput('');
        void runImageSearch({ imageBase64: result });
      };
      reader.onerror = () => {
        setError(
          isBn ? 'ফাইলটি পড়া যায়নি।' : 'Could not read the selected image file.'
        );
      };
      reader.readAsDataURL(file);
    },
    [isBn, runImageSearch]
  );

  const handleUrlSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = imageUrlInput.trim();
    if (!isSafeImageSearchUrl(cleaned)) {
      setError(
        isBn
          ? 'একটি সঠিক পাবলিক http/https ইমেজ লিংক দিন।'
          : 'Please enter a valid public http(s) image URL.'
      );
      return;
    }
    setPreviewSrc(cleaned);
    void runImageSearch({ imageUrl: cleaned });
  };

  // Close on Escape + support clipboard Ctrl+V image paste while modal is open
  useEffect(() => {
    if (!isOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    const onPaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of Array.from(items)) {
        if (item.type.startsWith('image/')) {
          const file = item.getAsFile();
          if (file) {
            e.preventDefault();
            handleFileSelected(file);
          }
          break;
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('paste', onPaste);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('paste', onPaste);
    };
  }, [handleFileSelected, isOpen, onClose]);

  if (!isOpen || typeof document === 'undefined') return null;

  const handleOpenMatch = (match: ImageSearchMatch) => {
    const existing = findCatalogMatchForScene(match, catalog);
    onClose();
    onSelectMedia(existing || buildMediaItemFromMatch(match));
  };

  const handleSearchMatchTitle = (title: string) => {
    onClose();
    onSearchTitle(title);
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[999997] flex items-center justify-center p-2.5 sm:p-6 bg-black/82 backdrop-blur-md animate-fade-in"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="image-search-modal-title"
        className="w-full max-w-3xl max-h-[92vh] sm:max-h-[90vh] flex flex-col rounded-2xl sm:rounded-3xl bg-[#0c0815] border border-[#a855f7]/35 shadow-[0_28px_90px_rgba(0,0,0,0.9)] overflow-hidden soraka-animate-pop"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-4 px-5 sm:px-6 py-4 sm:py-5 border-b border-white/[0.08] bg-gradient-to-r from-[#170f28] via-[#0e0b16] to-[#170f28]">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-[#d946ef] to-[#7c3aed] flex items-center justify-center text-white shrink-0 shadow-[0_0_20px_rgba(217,70,239,0.35)]">
              <Camera className="w-5 h-5" aria-hidden="true" />
            </div>
            <div className="space-y-0.5">
              <h2
                id="image-search-modal-title"
                className="font-display text-lg sm:text-xl font-bold text-white"
              >
                {isBn ? 'ইমেজ সার্চ (স্ক্রিনশট ফাইন্ডার)' : 'Image Search'}
              </h2>
              <p className="text-xs text-[#9BA1AE]">
                {isBn
                  ? 'যেকোনো অ্যানিমে স্ক্রিনশট আপলোড, পেস্ট (Ctrl+V) বা ইমেজ লিংক দিয়ে সিরিজ ও এপিসোড খুঁজে বের করুন।'
                  : 'Upload, drag & drop, paste (Ctrl+V), or enter an image URL to identify the anime, episode & exact timestamp.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={isBn ? 'ইমেজ সার্চ বন্ধ করুন' : 'Close image search'}
            className="p-2 rounded-xl text-[#9BA1AE] hover:text-white hover:bg-white/[0.08] transition-colors shrink-0"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-5">
          {/* Upload / Drag-Drop Zone */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragActive(false);
              const file = e.dataTransfer.files?.[0];
              handleFileSelected(file);
            }}
            className={`relative rounded-2xl border-2 border-dashed p-5 sm:p-6 transition-all ${
              dragActive
                ? 'border-[#d946ef] bg-[#a855f7]/15'
                : 'border-[#a855f7]/35 bg-[#120d1f]/70 hover:border-[#d946ef]/55'
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif"
              aria-label={isBn ? 'স্ক্রিনশট আপলোড করুন' : 'Upload anime screenshot'}
              onChange={(e) => {
                handleFileSelected(e.target.files?.[0]);
                e.target.value = '';
              }}
              className="hidden"
            />

            {previewSrc ? (
              <div className="flex flex-col sm:flex-row items-center gap-4">
                <div className="w-full sm:w-44 aspect-video rounded-xl overflow-hidden bg-black border border-white/10 shrink-0">
                  <img
                    src={previewSrc}
                    alt={isBn ? 'আপলোড করা স্ক্রিনশট প্রিভিউ' : 'Selected screenshot preview'}
                    className="w-full h-full object-contain"
                  />
                </div>
                <div className="flex-1 text-center sm:text-left space-y-2.5 min-w-0">
                  <p className="text-sm font-semibold text-[#F4F5F7]">
                    {loading
                      ? isBn
                        ? 'অ্যানিমে ফ্রেম স্ক্যান করা হচ্ছে...'
                        : 'Scanning anime frames...'
                      : hasSearched
                        ? isBn
                          ? `${matches.length}টি ম্যাচ পাওয়া গেছে`
                          : `Found ${matches.length} matching scene${matches.length === 1 ? '' : 's'}`
                        : isBn
                          ? 'স্ক্রিনশট প্রস্তুত'
                          : 'Screenshot ready'}
                  </p>
                  <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2">
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="px-3.5 py-2 rounded-xl bg-[#1a132c] hover:bg-[#251b3f] border border-[#a855f7]/35 text-xs font-semibold text-[#e9d5ff] inline-flex items-center gap-1.5"
                    >
                      <ImagePlus className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{isBn ? 'অন্য ছবি দিন' : 'Change Image'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={resetState}
                      className="px-3 py-2 rounded-xl bg-white/[0.04] hover:bg-rose-500/20 border border-white/[0.08] hover:border-rose-400/40 text-xs font-semibold text-[#CBD0DA] hover:text-rose-200 inline-flex items-center gap-1.5"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{isBn ? 'ক্লিয়ার' : 'Clear'}</span>
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <div className="text-center space-y-3 py-2">
                <div className="w-12 h-12 mx-auto rounded-2xl bg-[#a855f7]/15 border border-[#a855f7]/35 flex items-center justify-center text-[#d8b4fe]">
                  <Upload className="w-6 h-6" aria-hidden="true" />
                </div>
                <div className="space-y-1">
                  <p className="text-sm font-semibold text-[#F4F5F7]">
                    {isBn
                      ? 'এখানে স্ক্রিনশট ড্র্যাগ করুন অথবা ফাইল নির্বাচন করুন'
                      : 'Drop an anime screenshot here, or browse'}
                  </p>
                  <p className="text-xs text-[#9BA1AE]">
                    {isBn
                      ? 'JPG, PNG, WebP বা GIF (সর্বোচ্চ ৬ MB) · সরাসরি Ctrl+V করেও পেস্ট করতে পারবেন'
                      : 'Supports JPG, PNG, WebP, GIF (max 6 MB) · You can also paste directly with Ctrl+V'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="soraka-btn-primary px-5 py-2.5 rounded-xl text-xs sm:text-sm font-semibold inline-flex items-center gap-2 min-h-[42px]"
                >
                  <ImagePlus className="w-4 h-4" aria-hidden="true" />
                  <span>{isBn ? 'ছবি আপলোড করুন' : 'Choose Image'}</span>
                </button>
              </div>
            )}
          </div>

          {/* Image URL Search Bar */}
          <form onSubmit={handleUrlSubmit} className="flex flex-col sm:flex-row gap-2">
            <div className="relative flex-1 min-w-0">
              <Link2
                className="w-4 h-4 text-[#c084fc] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="url"
                value={imageUrlInput}
                onChange={(e) => setImageUrlInput(e.target.value)}
                aria-label={isBn ? 'ইমেজ URL পেস্ট করুন' : 'Paste image URL'}
                placeholder={
                  isBn
                    ? 'অথবা একটি পাবলিক ইমেজ URL পেস্ট করুন (https://...)'
                    : 'Or paste a public image URL (https://...)'
                }
                className="w-full pl-10 pr-4 py-2.5 bg-[#050508] border border-white/[0.1] focus:border-[#a855f7] rounded-xl text-xs sm:text-sm text-[#F4F5F7] placeholder-[#9BA1AE] focus:outline-none min-h-[42px]"
              />
            </div>
            <button
              type="submit"
              disabled={loading || !imageUrlInput.trim()}
              className="px-5 py-2.5 rounded-xl bg-[#191229] hover:bg-[#261a40] border border-[#a855f7]/40 hover:border-[#d946ef]/65 text-xs sm:text-sm font-semibold text-[#e9d5ff] inline-flex items-center justify-center gap-2 min-h-[42px] disabled:opacity-50 shrink-0 transition-colors"
            >
              <Search className="w-4 h-4 text-[#d946ef]" aria-hidden="true" />
              <span>{isBn ? 'URL সার্চ' : 'Search URL'}</span>
            </button>
          </form>

          {/* Loading State */}
          {loading && (
            <div className="py-8 flex flex-col items-center justify-center gap-3 text-center">
              <Loader2 className="w-7 h-7 animate-spin text-[#d946ef]" aria-hidden="true" />
              <p className="text-sm text-[#CBD0DA]">
                {isBn
                  ? 'বিশ্বব্যাপী অ্যানিমে ফ্রেম ডেটাবেসে খোঁজা হচ্ছে...'
                  : 'Matching your screenshot against worldwide anime frames...'}
              </p>
            </div>
          )}

          {/* Error Banner */}
          {error && !loading && (
            <div
              role="alert"
              className="rounded-2xl bg-rose-500/10 border border-rose-500/35 px-4 py-3 text-xs sm:text-sm text-rose-200"
            >
              {error}
            </div>
          )}

          {/* Empty State */}
          {hasSearched && !loading && !error && matches.length === 0 && (
            <div className="rounded-2xl bg-[#120d1f] border border-white/[0.08] p-6 text-center space-y-2">
              <Sparkles className="w-6 h-6 mx-auto text-[#c084fc]" aria-hidden="true" />
              <p className="text-sm font-semibold text-white">
                {isBn ? 'কোনো স্পষ্ট ম্যাচ পাওয়া যায়নি' : 'No matching anime scene found'}
              </p>
              <p className="text-xs text-[#9BA1AE]">
                {isBn
                  ? 'ক্রপ ছাড়া একটি পরিষ্কার ফুল-ফ্রেম অ্যানিমে স্ক্রিনশট দিয়ে আবার চেষ্টা করুন।'
                  : 'Try a clearer, uncropped anime screenshot without heavy text or watermarks.'}
              </p>
            </div>
          )}

          {/* Matches Grid */}
          {matches.length > 0 && !loading && (
            <div className="space-y-3">
              <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-[#c084fc]">
                <span>{isBn ? 'সম্ভাব্য ম্যাচসমূহ' : 'Top Visual Matches'}</span>
                <span className="normal-case tracking-normal text-[#9BA1AE]">trace.moe · AniList</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {matches.map((match) => {
                  const highConfidence = match.similarity >= 90;
                  const mediumConfidence = match.similarity >= 80 && match.similarity < 90;
                  const badgeClass = highConfidence
                    ? 'bg-emerald-500/20 border-emerald-400/45 text-emerald-200'
                    : mediumConfidence
                      ? 'bg-amber-500/20 border-amber-400/45 text-amber-200'
                      : 'bg-[#a855f7]/20 border-[#a855f7]/45 text-[#e9d5ff]';

                  return (
                    <div
                      key={match.id}
                      className="rounded-2xl bg-[#110c1e] border border-white/[0.08] hover:border-[#a855f7]/50 overflow-hidden flex flex-col transition-colors"
                    >
                      <div className="relative aspect-video bg-black overflow-hidden">
                        {match.imageUrl ? (
                          <img
                            src={match.imageUrl}
                            alt={`${match.title} matched frame`}
                            loading="lazy"
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-[#9BA1AE]">
                            <Camera className="w-6 h-6" aria-hidden="true" />
                          </div>
                        )}
                        <span
                          className={`absolute top-2.5 right-2.5 px-2.5 py-1 rounded-lg border text-[11px] font-bold backdrop-blur-md ${badgeClass}`}
                        >
                          {match.similarity.toFixed(1)}%
                        </span>
                      </div>

                      <div className="p-3.5 flex-1 flex flex-col gap-2.5">
                        <div className="space-y-0.5 min-w-0">
                          <h3 className="text-sm font-bold text-[#F4F5F7] line-clamp-1">
                            {match.title}
                          </h3>
                          {match.nativeTitle && match.nativeTitle !== match.title && (
                            <p className="text-[11px] text-[#9BA1AE] line-clamp-1">
                              {match.nativeTitle}
                            </p>
                          )}
                          <p className="text-xs text-[#c084fc] inline-flex items-center gap-1.5 pt-0.5">
                            <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                            <span>
                              {match.episode
                                ? `${isBn ? 'এপিসোড' : 'Ep'} ${match.episode} · ${match.formattedTime}`
                                : match.formattedTime}
                            </span>
                          </p>
                        </div>

                        <div className="mt-auto flex items-center gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => handleOpenMatch(match)}
                            className="flex-1 px-3 py-2 rounded-xl bg-gradient-to-r from-[#d946ef] to-[#7c3aed] hover:opacity-95 text-xs font-semibold text-white inline-flex items-center justify-center gap-1.5 min-h-[36px]"
                          >
                            <Play className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                            <span>{isBn ? 'সিরিজ খুলুন' : 'Open Series'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleSearchMatchTitle(match.title)}
                            aria-label={`${isBn ? 'সার্চ করুন' : 'Search'} ${match.title}`}
                            className="px-3 py-2 rounded-xl bg-[#191229] hover:bg-[#251b3d] border border-white/[0.1] text-xs font-semibold text-[#e9d5ff] inline-flex items-center justify-center gap-1 min-h-[36px]"
                          >
                            <Search className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
