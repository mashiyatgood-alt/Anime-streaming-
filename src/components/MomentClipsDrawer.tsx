import { useState } from 'react';
import { BookmarkPlus, Check, Copy, Play, Trash2, X } from 'lucide-react';
import {
  formatClipTimestamp,
  formatMomentShareText,
  type MomentClip,
} from '../utils/playerEnhancements';

interface MomentClipsDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  containerMode?: 'fixed' | 'absolute';
  mediaTitle: string;
  currentEpisodeNumber: number;
  currentTime: number;
  clips: MomentClip[];
  onSaveMoment: (note: string) => void;
  onJumpToMoment: (clip: MomentClip) => void;
  onDeleteMoment: (clipId: string) => void;
}

export function MomentClipsDrawer({
  isOpen,
  onClose,
  containerMode = 'fixed',
  mediaTitle,
  currentEpisodeNumber,
  currentTime,
  clips,
  onSaveMoment,
  onJumpToMoment,
  onDeleteMoment,
}: MomentClipsDrawerProps) {
  const [note, setNote] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    onSaveMoment(note.trim());
    setNote('');
  };

  const handleCopy = async (clip: MomentClip) => {
    const text = formatMomentShareText(clip);
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(clip.id);
      window.setTimeout(() => setCopiedId((prev) => (prev === clip.id ? null : prev)), 1600);
    } catch {
      // clipboard unavailable
    }
  };

  const wrapperClass =
    containerMode === 'absolute'
      ? 'absolute inset-0 z-50 flex justify-end bg-black/60'
      : 'fixed inset-0 z-[120] flex justify-end bg-black/65';

  return (
    <div
      data-testid="moment-clips-drawer"
      className={wrapperClass}
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Saved Moment Clips"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-sm h-full bg-[#0e0b16] border-l border-[#a855f7]/35 shadow-2xl flex flex-col text-[#F4F5F7]"
      >
        <div className="px-4 py-3.5 border-b border-white/[0.08] flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h3 className="text-sm font-bold flex items-center gap-1.5">
              <BookmarkPlus className="w-4 h-4 text-[#d946ef]" aria-hidden="true" />
              <span>Moment Clips</span>
              <span className="text-[11px] font-mono text-[#c084fc]">({clips.length})</span>
            </h3>
            <p className="text-[11px] text-[#9BA1AE] truncate">{mediaTitle}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close moment clips drawer"
            className="p-1.5 rounded-lg hover:bg-white/10 text-[#9BA1AE] hover:text-white transition-colors"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Quick Save Form */}
        <form
          onSubmit={handleSave}
          className="p-4 border-b border-white/[0.08] space-y-2.5 bg-[#120d21]"
        >
          <div className="flex items-center justify-between text-[11px] text-[#e9d5ff]">
            <span className="font-semibold">Save current scene</span>
            <span className="font-mono font-bold text-[#f0abfc]">
              Ep {currentEpisodeNumber} · {formatClipTimestamp(currentTime)}
            </span>
          </div>
          <input
            type="text"
            value={note}
            maxLength={120}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Optional note (e.g., Epic transformation)"
            aria-label="Moment clip note"
            className="w-full px-3 py-2 rounded-xl bg-[#090710] border border-white/[0.1] focus:border-[#d946ef] focus:outline-none text-xs text-white placeholder-[#9BA1AE]"
          />
          <button
            type="submit"
            data-testid="save-moment-clip-btn"
            className="soraka-btn-primary w-full py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5"
          >
            <BookmarkPlus className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Bookmark {formatClipTimestamp(currentTime)}</span>
          </button>
        </form>

        {/* Saved Clips List */}
        <div className="flex-1 overflow-y-auto p-3 space-y-2">
          {clips.length === 0 ? (
            <div className="py-12 px-4 text-center space-y-2">
              <BookmarkPlus className="w-7 h-7 mx-auto text-[#a855f7]/60" aria-hidden="true" />
              <p className="text-xs font-semibold text-[#e9d5ff]">No saved moments yet</p>
              <p className="text-[11px] text-[#9BA1AE]">
                Save favorite fights, quotes, or funny timestamps to jump right back anytime.
              </p>
            </div>
          ) : (
            clips.map((clip) => (
              <div
                key={clip.id}
                className="p-3 rounded-xl bg-[#161124] border border-white/[0.08] hover:border-[#a855f7]/45 transition-colors space-y-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 text-[11px] font-mono font-bold text-[#f0abfc]">
                      <span>Ep {clip.episodeNumber}</span>
                      <span className="text-white/30">·</span>
                      <span>{formatClipTimestamp(clip.timestampSeconds)}</span>
                    </div>
                    <p className="text-xs font-medium text-white/95 break-words mt-0.5">
                      {clip.note}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => onJumpToMoment(clip)}
                    className="flex-1 px-2.5 py-1.5 rounded-lg bg-[#a855f7]/25 hover:bg-[#a855f7]/45 border border-[#a855f7]/40 text-[11px] font-bold text-[#f5d0fe] flex items-center justify-center gap-1 transition-colors"
                  >
                    <Play className="w-3 h-3 fill-current" aria-hidden="true" />
                    <span>Jump</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleCopy(clip)}
                    aria-label="Copy moment timestamp"
                    title="Copy timestamp note"
                    className="px-2.5 py-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.08] text-[11px] text-[#CBD0DA] hover:text-white transition-colors"
                  >
                    {copiedId === clip.id ? (
                      <Check className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteMoment(clip.id)}
                    aria-label="Delete moment clip"
                    title="Delete moment"
                    className="px-2.5 py-1.5 rounded-lg bg-white/[0.06] hover:bg-rose-500/20 border border-white/[0.08] hover:border-rose-500/40 text-[11px] text-[#9BA1AE] hover:text-rose-300 transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
