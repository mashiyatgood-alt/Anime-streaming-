import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Ban,
  BookOpen,
  CheckCircle2,
  Eye,
  EyeOff,
  Flame,
  Globe,
  Loader2,
  Play,
  Plus,
  Radio,
  Search,
  ShieldAlert,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type { MediaItem, MediaOrigin, MediaType } from '../types/media';
import {
  buildMediaItemFromOverride,
  isReadableMediaType,
  type AdminCatalogOverride,
  type AdminContentPolicy,
} from '../utils/adminCatalog';
import { MediaPoster } from './MediaPoster';

interface AdminContentControlPanelProps {
  buildAdminHeaders: (withJson?: boolean) => Promise<Record<string, string> | null>;
  onToast: (message: string) => void;
  canEdit: boolean;
  onSelectMedia?: (item: MediaItem) => void;
  onWatch?: (item: MediaItem, epNum?: number) => void;
  onRead?: (item: MediaItem, chNum?: number) => void;
  liveConnected?: boolean;
  liveCatalogVersion?: number;
}

const POLICY_OPTIONS: Array<{
  id: AdminContentPolicy;
  label: string;
  activeClass: string;
  icon: typeof Globe;
}> = [
  { id: 'public', label: 'Public', activeClass: 'bg-emerald-500/20 border-emerald-400/60 text-emerald-200', icon: Globe },
  { id: 'mature_only', label: '18+ Hub', activeClass: 'bg-fuchsia-500/20 border-fuchsia-400/60 text-fuchsia-200', icon: Flame },
  { id: 'featured', label: 'Featured', activeClass: 'bg-amber-500/20 border-amber-400/60 text-amber-200', icon: Sparkles },
  { id: 'hidden', label: 'Hide', activeClass: 'bg-slate-500/25 border-slate-400/60 text-slate-200', icon: EyeOff },
  { id: 'blocked', label: 'Block', activeClass: 'bg-rose-500/25 border-rose-400/60 text-rose-200', icon: Ban },
];

export function AdminContentControlPanel({
  buildAdminHeaders,
  onToast,
  canEdit,
  onSelectMedia,
  onWatch,
  onRead,
  liveConnected = false,
  liveCatalogVersion = 0,
}: AdminContentControlPanelProps) {
  const [query, setQuery] = useState('');
  const [kind, setKind] = useState<'all' | 'anime' | 'manga'>('all');
  const [includeAdult, setIncludeAdult] = useState(true);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [results, setResults] = useState<MediaItem[]>([]);
  const [overrides, setOverrides] = useState<Record<string, AdminCatalogOverride>>({});
  const [loadingOverrides, setLoadingOverrides] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [policyFilter, setPolicyFilter] = useState<'all' | AdminContentPolicy>('all');
  const [showManualForm, setShowManualForm] = useState(false);

  // Manual entry fields
  const [mTitle, setMTitle] = useState('');
  const [mType, setMType] = useState<MediaType>('Anime');
  const [mOrigin, setMOrigin] = useState<MediaOrigin>('Japanese');
  const [mYear, setMYear] = useState(String(new Date().getFullYear()));
  const [mGenres, setMGenres] = useState('Ecchi, Comedy');
  const [mSynopsis, setMSynopsis] = useState('');
  const [mCoverUrl, setMCoverUrl] = useState('');
  const [mCustomStreamUrl, setMCustomStreamUrl] = useState('');
  const [mPolicy, setMPolicy] = useState<AdminContentPolicy>('mature_only');
  const [mIsAdult, setMIsAdult] = useState(false);

  const loadOverrides = useCallback(async () => {
    setLoadingOverrides(true);
    try {
      const headers = await buildAdminHeaders(false);
      if (!headers) return;
      const res = await fetch('/api/admin/catalog/overrides', { headers });
      if (!res.ok) return;
      const data = await res.json();
      if (data?.overrides && typeof data.overrides === 'object') {
        setOverrides(data.overrides);
      }
    } finally {
      setLoadingOverrides(false);
    }
  }, [buildAdminHeaders]);

  useEffect(() => {
    void loadOverrides();
  }, [loadOverrides, liveCatalogVersion]);

  const runSearch = useCallback(
    async (e?: React.FormEvent) => {
      if (e) e.preventDefault();
      const trimmed = query.trim();
      if (!trimmed) {
        setResults([]);
        setSearchError(null);
        return;
      }
      setSearching(true);
      setSearchError(null);
      try {
        const headers = await buildAdminHeaders(false);
        if (!headers) {
          setSearchError('Admin session unavailable.');
          return;
        }
        const params = new URLSearchParams({
          q: trimmed,
          kind,
          includeAdult: includeAdult ? '1' : '0',
        });
        const res = await fetch(`/api/admin/catalog/search?${params.toString()}`, { headers });
        if (!res.ok) {
          setSearchError(`Search failed (${res.status}).`);
          return;
        }
        const data = await res.json();
        setResults(Array.isArray(data?.items) ? data.items : []);
        if (data?.overrides && typeof data.overrides === 'object') {
          setOverrides(data.overrides);
        }
      } catch {
        setSearchError('Network error while searching catalog.');
      } finally {
        setSearching(false);
      }
    },
    [buildAdminHeaders, includeAdult, kind, query]
  );

  const savePolicy = useCallback(
    async (item: MediaItem | AdminCatalogOverride, policy: AdminContentPolicy) => {
      if (!canEdit) return;
      const isExistingOverride = 'mediaId' in item;
      const id = isExistingOverride ? item.mediaId : item.id;
      setBusyId(id);
      try {
        const headers = await buildAdminHeaders(true);
        if (!headers) return;
        const payload = isExistingOverride
          ? { ...item, policy }
          : {
              mediaId: item.id,
              title: item.title,
              mediaType: item.mediaType,
              origin: item.origin,
              year: item.year,
              genres: item.genres,
              synopsis: item.synopsis,
              coverUrl: item.coverUrl,
              bannerUrl: item.bannerUrl,
              isAdult: item.isAdult,
              contentRating: item.contentRating,
              policy,
            };
        const res = await fetch('/api/admin/catalog/override', {
          method: 'PUT',
          headers,
          body: JSON.stringify({ override: payload }),
        });
        if (!res.ok) {
          onToast('Failed to save visibility policy.');
          return;
        }
        const data = await res.json();
        if (data?.overrides) setOverrides(data.overrides);
        const liveCount = typeof data?.liveClients === 'number' ? data.liveClients : null;
        onToast(
          liveCount !== null
            ? `Live now: "${item.title}" → ${policy.replace('_', ' ')} (${liveCount} active screen${liveCount === 1 ? '' : 's'})`
            : `Live now: "${item.title}" → ${policy.replace('_', ' ')}`
        );
      } finally {
        setBusyId(null);
      }
    },
    [buildAdminHeaders, canEdit, onToast]
  );

  const removeOverride = useCallback(
    async (mediaId: string, title: string) => {
      if (!canEdit) return;
      setBusyId(mediaId);
      try {
        const headers = await buildAdminHeaders(false);
        if (!headers) return;
        const res = await fetch(`/api/admin/catalog/override/${encodeURIComponent(mediaId)}`, {
          method: 'DELETE',
          headers,
        });
        if (!res.ok) return;
        const data = await res.json();
        if (data?.overrides) setOverrides(data.overrides);
        onToast(`Removed rule for "${title}"`);
      } finally {
        setBusyId(null);
      }
    },
    [buildAdminHeaders, canEdit, onToast]
  );

  const submitManualEntry = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      if (!canEdit || !mTitle.trim()) return;
      setBusyId('manual-create');
      try {
        const headers = await buildAdminHeaders(true);
        if (!headers) return;
        const isReadable = ['Manga', 'Manhwa', 'Manhua', 'Comic'].includes(mType);
        const res = await fetch('/api/admin/catalog/override', {
          method: 'PUT',
          headers,
          body: JSON.stringify({
            override: {
              title: mTitle.trim(),
              mediaType: mType,
              origin: mOrigin,
              year: Number(mYear) || new Date().getFullYear(),
              genres: mGenres
                .split(',')
                .map((g) => g.trim())
                .filter(Boolean),
              synopsis: mSynopsis.trim() || undefined,
              coverUrl: mCoverUrl.trim() || undefined,
              ...(isReadable
                ? { customChapterUrl: mCustomStreamUrl.trim() || undefined }
                : { customStreamUrl: mCustomStreamUrl.trim() || undefined }),
              policy: mPolicy,
              isAdult: mIsAdult,
              isManual: true,
            },
          }),
        });
        if (!res.ok) {
          onToast('Could not save manual entry. Check URLs and title.');
          return;
        }
        const data = await res.json();
        if (data?.overrides) setOverrides(data.overrides);
        onToast(`Added "${mTitle.trim()}"`);
        setMTitle('');
        setMSynopsis('');
        setMCoverUrl('');
        setMCustomStreamUrl('');
        setShowManualForm(false);
      } finally {
        setBusyId(null);
      }
    },
    [buildAdminHeaders, canEdit, mCoverUrl, mCustomStreamUrl, mGenres, mIsAdult, mOrigin, mPolicy, mSynopsis, mTitle, mType, mYear, onToast]
  );

  const savedList = useMemo(() => {
    const arr = Object.values(overrides).sort((a, b) => b.updatedAtMs - a.updatedAtMs);
    if (policyFilter === 'all') return arr;
    return arr.filter((o) => o.policy === policyFilter);
  }, [overrides, policyFilter]);

  return (
    <div className="space-y-6">
      {/* Honest Scope Banner */}
      <div className="rounded-2xl bg-[#140e24] border border-fuchsia-500/35 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-fuchsia-300 text-xs font-extrabold uppercase tracking-wider">
            <ShieldAlert className="w-4 h-4 shrink-0" />
            <span>Unrestricted Admin Catalog Control</span>
            <span
              className={`inline-flex items-center gap-1.5 text-[10px] font-bold tracking-normal normal-case ${
                liveConnected ? 'text-emerald-300' : 'text-amber-300'
              }`}
            >
              <Radio className={`w-3 h-3 ${liveConnected ? 'animate-pulse' : ''}`} aria-hidden="true" />
              <span>{liveConnected ? 'Real-Time Sync Live' : 'Reconnecting Sync…'}</span>
            </span>
          </div>
          <p className="text-xs sm:text-sm text-[#CBD0DA] leading-relaxed">
            Search all Anime, Manga, Manhwa &amp; Manhua metadata with age filters bypassed for Admin review (including 18+ / R18 / Ecchi tags). Select any title to preview/watch/read directly or publish live instantly across the entire site.
            <span className="text-[#9BA1AE]"> Explicit pornographic video piracy sites are not integrated.</span>
          </p>
        </div>
        {canEdit && (
          <button
            type="button"
            onClick={() => setShowManualForm((v) => !v)}
            className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#d946ef] to-[#7c3aed] text-white text-xs font-bold flex items-center gap-2 shrink-0 hover:brightness-110 transition-all"
          >
            {showManualForm ? <X className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
            <span>{showManualForm ? 'Close Form' : 'Add Manual Title'}</span>
          </button>
        )}
      </div>

      {/* Manual Title Creation Form */}
      {showManualForm && canEdit && (
        <form
          onSubmit={submitManualEntry}
          className="rounded-2xl bg-[#0e0b16] border border-[#a855f7]/35 p-5 space-y-4"
        >
          <h3 className="text-sm font-bold text-white">Add Custom / Manual Title</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <input
              type="text"
              required
              value={mTitle}
              onChange={(e) => setMTitle(e.target.value)}
              placeholder="Title (e.g. Seitokai ni mo Ana wa Aru!)"
              className="px-3.5 py-2.5 rounded-xl bg-[#161026] border border-white/10 text-xs text-white focus:border-[#d946ef] outline-none sm:col-span-2"
            />
            <select
              value={mType}
              onChange={(e) => setMType(e.target.value as MediaType)}
              className="px-3.5 py-2.5 rounded-xl bg-[#161026] border border-white/10 text-xs text-white focus:border-[#d946ef] outline-none"
            >
              {(['Anime', 'Donghua', 'Movie', 'Manga', 'Manhwa', 'Manhua', 'Comic'] as MediaType[]).map((t) => (
                <option key={t} value={t}>{t}</option>
              ))}
            </select>
            <select
              value={mOrigin}
              onChange={(e) => setMOrigin(e.target.value as MediaOrigin)}
              className="px-3.5 py-2.5 rounded-xl bg-[#161026] border border-white/10 text-xs text-white focus:border-[#d946ef] outline-none"
            >
              {(['Japanese', 'Korean', 'Chinese', 'English', 'Global'] as MediaOrigin[]).map((o) => (
                <option key={o} value={o}>{o}</option>
              ))}
            </select>
            <input
              type="number"
              value={mYear}
              onChange={(e) => setMYear(e.target.value)}
              placeholder="Year"
              className="px-3.5 py-2.5 rounded-xl bg-[#161026] border border-white/10 text-xs text-white focus:border-[#d946ef] outline-none"
            />
            <input
              type="text"
              value={mGenres}
              onChange={(e) => setMGenres(e.target.value)}
              placeholder="Genres (comma separated)"
              className="px-3.5 py-2.5 rounded-xl bg-[#161026] border border-white/10 text-xs text-white focus:border-[#d946ef] outline-none"
            />
            <select
              value={mPolicy}
              onChange={(e) => setMPolicy(e.target.value as AdminContentPolicy)}
              className="px-3.5 py-2.5 rounded-xl bg-[#161026] border border-white/10 text-xs text-white focus:border-[#d946ef] outline-none"
            >
              {POLICY_OPTIONS.map((p) => (
                <option key={p.id} value={p.id}>Visibility: {p.label}</option>
              ))}
            </select>
            <label className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-[#161026] border border-white/10 text-xs text-[#CBD0DA] cursor-pointer">
              <input
                type="checkbox"
                checked={mIsAdult}
                onChange={(e) => setMIsAdult(e.target.checked)}
                className="accent-[#d946ef]"
              />
              <span>Mark 18+ Adult</span>
            </label>
            <input
              type="url"
              value={mCoverUrl}
              onChange={(e) => setMCoverUrl(e.target.value)}
              placeholder="Cover Image URL (https://...)"
              className="px-3.5 py-2.5 rounded-xl bg-[#161026] border border-white/10 text-xs text-white focus:border-[#d946ef] outline-none sm:col-span-2"
            />
            <input
              type="url"
              value={mCustomStreamUrl}
              onChange={(e) => setMCustomStreamUrl(e.target.value)}
              placeholder="Approved Stream / Chapter URL (optional https://...)"
              className="px-3.5 py-2.5 rounded-xl bg-[#161026] border border-white/10 text-xs text-white focus:border-[#d946ef] outline-none sm:col-span-2"
            />
          </div>
          <textarea
            value={mSynopsis}
            onChange={(e) => setMSynopsis(e.target.value)}
            placeholder="Short synopsis (optional)"
            rows={2}
            className="w-full px-3.5 py-2.5 rounded-xl bg-[#161026] border border-white/10 text-xs text-white focus:border-[#d946ef] outline-none"
          />
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={busyId === 'manual-create'}
              className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-2 disabled:opacity-60"
            >
              {busyId === 'manual-create' ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
              <span>Save Entry</span>
            </button>
          </div>
        </form>
      )}

      {/* Unrestricted Search Controls */}
      <form
        onSubmit={runSearch}
        className="rounded-2xl bg-[#0e0b16] border border-[#a855f7]/30 p-4 sm:p-5 space-y-3"
      >
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1 min-w-0">
            <Search className="w-4 h-4 text-[#9BA1AE] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search ANY Anime, Hentai/18+ metadata, Manga, Manhwa, Manhua..."
              className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-[#161026] border border-white/10 text-sm text-white placeholder-[#7c7f92] focus:border-[#d946ef] outline-none"
            />
          </div>
          <select
            value={kind}
            onChange={(e) => setKind(e.target.value as 'all' | 'anime' | 'manga')}
            className="px-3.5 py-2.5 rounded-xl bg-[#161026] border border-white/10 text-xs font-bold text-white focus:border-[#d946ef] outline-none"
          >
            <option value="all">All Formats</option>
            <option value="anime">Anime &amp; Donghua</option>
            <option value="manga">Manga, Manhwa &amp; Manhua</option>
          </select>
          <button
            type="submit"
            disabled={searching}
            className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#d946ef] to-[#7c3aed] text-white text-xs font-bold flex items-center justify-center gap-2 shrink-0 disabled:opacity-60"
          >
            {searching ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
            <span>Search</span>
          </button>
        </div>

        <label className="inline-flex items-center gap-2 text-xs text-[#e9d5ff] cursor-pointer">
          <input
            type="checkbox"
            checked={includeAdult}
            onChange={(e) => setIncludeAdult(e.target.checked)}
            className="accent-[#d946ef]"
          />
          <span>Bypass Age Filter for Admin Search (Include 18+ / R18 / Adult metadata)</span>
        </label>
        {searchError && <p className="text-xs text-rose-400">{searchError}</p>}
      </form>

      {/* Search Results */}
      {results.length > 0 && (
        <div className="space-y-3">
          <h3 className="text-sm font-bold text-white">
            Search Results ({results.length})
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {results.map((item) => {
              const existingOv = overrides[item.id];
              const activePolicy = existingOv?.policy || 'default';
              return (
                <div
                  key={item.id}
                  className="rounded-2xl bg-[#0e0b16] border border-white/[0.08] p-3.5 flex gap-3.5 min-w-0"
                >
                  <div className="w-16 sm:w-20 aspect-[3/4] rounded-xl overflow-hidden bg-[#161026] shrink-0">
                    <MediaPoster
                      src={item.coverUrl}
                      alt={item.title}
                      title={item.title}
                      origin={item.origin}
                      mediaType={item.mediaType}
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="flex-1 min-w-0 flex flex-col justify-between gap-2">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="px-2 py-0.5 rounded-md bg-white/[0.08] text-[10px] font-bold text-[#e9d5ff]">
                          {item.mediaType}
                        </span>
                        <span className="text-[10px] text-[#9BA1AE]">
                          {item.origin} · {item.year}
                        </span>
                        {item.isAdult || item.contentRating === 'adult' ? (
                          <span className="px-2 py-0.5 rounded-md bg-rose-500/20 border border-rose-400/40 text-[10px] font-bold text-rose-200">
                            18+ / R18
                          </span>
                        ) : item.contentRating === 'suggestive' ? (
                          <span className="px-2 py-0.5 rounded-md bg-fuchsia-500/20 border border-fuchsia-400/40 text-[10px] font-bold text-fuchsia-200">
                            Ecchi / Mature
                          </span>
                        ) : null}
                      </div>
                      <p className="text-xs sm:text-sm font-bold text-white line-clamp-2">
                        {item.title}
                      </p>
                      <p className="text-[11px] text-[#9BA1AE] truncate">
                        {(item.genres || []).slice(0, 4).join(' · ') || item.sourceLabel}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {(onSelectMedia || onWatch || onRead) && (() => {
                        const readable = isReadableMediaType(item.mediaType);
                        return (
                          <>
                            {onSelectMedia && (
                              <button
                                type="button"
                                onClick={() => onSelectMedia(item)}
                                className="px-2.5 py-1 rounded-lg bg-white/[0.08] hover:bg-white/[0.16] text-[10px] font-bold text-white flex items-center gap-1 transition-colors"
                              >
                                <Eye className="w-3 h-3" aria-hidden="true" />
                                <span>Preview</span>
                              </button>
                            )}
                            {readable && onRead ? (
                              <button
                                type="button"
                                onClick={() => onRead(item, 1)}
                                className="px-2.5 py-1 rounded-lg bg-fuchsia-500/25 hover:bg-fuchsia-500/40 border border-fuchsia-400/40 text-[10px] font-bold text-fuchsia-100 flex items-center gap-1 transition-colors"
                              >
                                <BookOpen className="w-3 h-3" aria-hidden="true" />
                                <span>Read Ch 1</span>
                              </button>
                            ) : !readable && onWatch ? (
                              <button
                                type="button"
                                onClick={() => onWatch(item, 1)}
                                className="px-2.5 py-1 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/35 border border-emerald-400/40 text-[10px] font-bold text-emerald-100 flex items-center gap-1 transition-colors"
                              >
                                <Play className="w-3 h-3 fill-current" aria-hidden="true" />
                                <span>Watch Ep 1</span>
                              </button>
                            ) : null}
                          </>
                        );
                      })()}
                      {canEdit &&
                        POLICY_OPTIONS.map((opt) => {
                          const isSelected = activePolicy === opt.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              disabled={busyId === item.id}
                              onClick={() => void savePolicy(item, opt.id)}
                              className={`px-2 py-1 rounded-lg border text-[10px] font-bold transition-all disabled:opacity-50 ${
                                isSelected
                                  ? opt.activeClass
                                  : 'bg-white/[0.04] border-white/[0.08] text-[#9BA1AE] hover:text-white hover:border-white/25'
                              }`}
                            >
                              {opt.label}
                            </button>
                          );
                        })}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Saved Overrides & Manual Entries */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-white">
            Saved Visibility Rules &amp; Manual Titles ({savedList.length})
          </h3>
          <div className="flex flex-wrap gap-1.5">
            {(['all', 'public', 'mature_only', 'featured', 'hidden', 'blocked'] as const).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setPolicyFilter(f)}
                className={`px-2.5 py-1 rounded-lg text-[10px] font-bold border transition-all ${
                  policyFilter === f
                    ? 'bg-[#7c3aed]/35 border-[#a855f7] text-white'
                    : 'bg-[#0e0b16] border-white/[0.08] text-[#9BA1AE] hover:text-white'
                }`}
              >
                {f === 'all' ? 'All' : f.replace('_', ' ')}
              </button>
            ))}
          </div>
        </div>

        {loadingOverrides ? (
          <div className="rounded-2xl bg-[#0e0b16] border border-white/[0.06] p-6 text-center text-xs text-[#9BA1AE]">
            Loading saved rules...
          </div>
        ) : savedList.length === 0 ? (
          <div className="rounded-2xl bg-[#0e0b16] border border-white/[0.06] p-6 text-center text-xs text-[#9BA1AE]">
            No custom rules yet. Search any title above and click Public, 18+ Hub, Featured, Hide, or Block.
          </div>
        ) : (
          <div className="space-y-2.5">
            {savedList.map((ov) => (
              <div
                key={ov.mediaId}
                className="rounded-xl bg-[#0e0b16] border border-white/[0.08] p-3.5 flex flex-wrap items-center justify-between gap-3"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-xs sm:text-sm font-bold text-white truncate">
                      {ov.title}
                    </span>
                    <span className="px-2 py-0.5 rounded-md bg-white/[0.08] text-[10px] font-bold text-[#CBD0DA]">
                      {ov.mediaType}
                    </span>
                    {ov.isManual && (
                      <span className="px-2 py-0.5 rounded-md bg-sky-500/20 border border-sky-400/40 text-[10px] font-bold text-sky-200">
                        Manual
                      </span>
                    )}
                    {ov.customStreamUrl && (
                      <span className="px-2 py-0.5 rounded-md bg-emerald-500/20 border border-emerald-400/40 text-[10px] font-bold text-emerald-200">
                        Custom Stream
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-[#9BA1AE] mt-0.5">
                    Policy: <strong className="text-white">{ov.policy.replace('_', ' ')}</strong> · Updated by {ov.updatedBy}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  {(onSelectMedia || onWatch || onRead) && (() => {
                    const previewItem = buildMediaItemFromOverride(ov);
                    const readable = isReadableMediaType(ov.mediaType);
                    return (
                      <>
                        {onSelectMedia && (
                          <button
                            type="button"
                            onClick={() => onSelectMedia(previewItem)}
                            className="px-2.5 py-1 rounded-lg bg-white/[0.08] hover:bg-white/[0.16] text-[10px] font-bold text-white flex items-center gap-1 transition-colors"
                          >
                            <Eye className="w-3 h-3" aria-hidden="true" />
                            <span>Preview</span>
                          </button>
                        )}
                        {readable && onRead ? (
                          <button
                            type="button"
                            onClick={() => onRead(previewItem, 1)}
                            className="px-2.5 py-1 rounded-lg bg-fuchsia-500/25 hover:bg-fuchsia-500/40 border border-fuchsia-400/40 text-[10px] font-bold text-fuchsia-100 flex items-center gap-1 transition-colors"
                          >
                            <BookOpen className="w-3 h-3" aria-hidden="true" />
                            <span>Read</span>
                          </button>
                        ) : !readable && onWatch ? (
                          <button
                            type="button"
                            onClick={() => onWatch(previewItem, 1)}
                            className="px-2.5 py-1 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/35 border border-emerald-400/40 text-[10px] font-bold text-emerald-100 flex items-center gap-1 transition-colors"
                          >
                            <Play className="w-3 h-3 fill-current" aria-hidden="true" />
                            <span>Watch</span>
                          </button>
                        ) : null}
                      </>
                    );
                  })()}
                  {canEdit && (
                    <>
                      {POLICY_OPTIONS.map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          disabled={busyId === ov.mediaId}
                          onClick={() => void savePolicy(ov, opt.id)}
                          className={`px-2 py-1 rounded-lg border text-[10px] font-bold ${
                            ov.policy === opt.id
                              ? opt.activeClass
                              : 'bg-white/[0.04] border-white/[0.08] text-[#9BA1AE] hover:text-white'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                      <button
                        type="button"
                        disabled={busyId === ov.mediaId}
                        onClick={() => void removeOverride(ov.mediaId, ov.title)}
                        aria-label={`Remove rule for ${ov.title}`}
                        className="p-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/30 border border-rose-400/30 text-rose-200"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
