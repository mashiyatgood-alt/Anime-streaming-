import { useEffect, useState } from 'react';
import { BellRing, Send, Smartphone, Sparkles, Trash2 } from 'lucide-react';
import type { BroadcastNotificationRecord, SmartNotificationCategory } from '../utils/smartNotifications';

const HOOK_PRESETS = [
  {
    label: 'Live Ep Drop (BN)',
    category: 'live_release' as SmartNotificationCategory,
    targetLang: 'bn' as const,
    title: '🔥 নতুন এপিসোড এইমাত্র লাইভ!',
    body: 'স্পয়লারের আগেই দেখে নিন—নতুন ফুল-HD এপিসোড এখন soraka.tv-তে চলছে।',
    deepLink: '/',
  },
  {
    label: 'Trending #1 (EN)',
    category: 'trending_pick' as SmartNotificationCategory,
    targetLang: 'en' as const,
    title: '⚡ Everyone is watching this today',
    body: 'Our #1 trending release just spiked—tap to catch Episode 1 before spoilers hit.',
    deepLink: '/',
  },
  {
    label: 'Resume Hook (BN)',
    category: 'continue_watching' as SmartNotificationCategory,
    targetLang: 'bn' as const,
    title: '🎬 অসমাপ্ত পর্ব অপেক্ষা করছে!',
    body: 'যেখানে থেমেছিলেন সেখান থেকেই আবার শুরু করুন—পরের দৃশ্যেই বড় চমক।',
    deepLink: '/',
  },
];

export function NotificationBroadcastAdminPanel({
  getAuthHeader,
}: {
  getAuthHeader: () => Promise<Record<string, string>>;
}) {
  const [broadcasts, setBroadcasts] = useState<BroadcastNotificationRecord[]>([]);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [category, setCategory] = useState<SmartNotificationCategory>('broadcast');
  const [targetLang, setTargetLang] = useState<'all' | 'en' | 'bn'>('all');
  const [deepLink, setDeepLink] = useState('/');
  const [sending, setSending] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const loadBroadcasts = async () => {
    try {
      const res = await fetch('/api/notifications/feed');
      if (!res.ok) return;
      const data = (await res.json()) as { broadcasts?: BroadcastNotificationRecord[] };
      if (Array.isArray(data?.broadcasts)) setBroadcasts(data.broadcasts);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    void loadBroadcasts();
  }, []);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !body.trim() || sending) return;
    setSending(true);
    setFeedback(null);
    try {
      const headers = await getAuthHeader();
      const res = await fetch('/api/admin/notifications/broadcast', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({
          title: title.trim(),
          body: body.trim(),
          category,
          targetLang,
          deepLink: deepLink.trim() || '/',
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        error?: string;
        broadcasts?: BroadcastNotificationRecord[];
      };
      if (!res.ok) {
        setFeedback(data.error || 'Failed to send broadcast');
      } else {
        setBroadcasts(data.broadcasts || []);
        setTitle('');
        setBody('');
        setFeedback('Live push broadcast published to APK & Web users!');
      }
    } catch {
      setFeedback('Network error while publishing broadcast.');
    } finally {
      setSending(false);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      const headers = await getAuthHeader();
      const res = await fetch(`/api/admin/notifications/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers,
      });
      if (res.ok) {
        setBroadcasts((prev) => prev.filter((b) => b.id !== id));
      }
    } catch {
      // ignore
    }
  };

  return (
    <div className="rounded-2xl bg-[#100c1b] border border-[#a855f7]/30 p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-[#d946ef] to-[#7c3aed] flex items-center justify-center text-white">
            <BellRing className="w-4 h-4" aria-hidden="true" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-white">Smart Push Broadcasts (APK & Web)</h3>
            <p className="text-[11px] text-[#9BA1AE]">
              Delivered automatically via Android WorkManager & Browser Push (100% free, zero API keys).
            </p>
          </div>
        </div>
        <span className="text-[11px] font-mono text-[#c084fc]">
          {broadcasts.length} Active
        </span>
      </div>

      {/* Quick Engagement Hook Presets */}
      <div className="flex flex-wrap gap-1.5">
        {HOOK_PRESETS.map((preset) => (
          <button
            key={preset.label}
            type="button"
            onClick={() => {
              setTitle(preset.title);
              setBody(preset.body);
              setCategory(preset.category);
              setTargetLang(preset.targetLang);
              setDeepLink(preset.deepLink);
            }}
            className="px-2.5 py-1.5 rounded-lg bg-[#1a132c] hover:bg-[#261b40] border border-[#a855f7]/30 text-[11px] font-semibold text-[#e9d5ff] flex items-center gap-1 transition-colors"
          >
            <Sparkles className="w-3 h-3 text-[#d946ef]" aria-hidden="true" />
            <span>{preset.label}</span>
          </button>
        ))}
      </div>

      <form onSubmit={(e) => void handleSend(e)} className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="space-y-2.5">
          <input
            type="text"
            value={title}
            maxLength={90}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Hook title (e.g., 🔥 Solo Leveling Ep 6 is LIVE!)"
            className="w-full px-3 py-2 rounded-xl bg-[#07050c] border border-white/[0.1] focus:border-[#d946ef] focus:outline-none text-xs text-white placeholder-[#9BA1AE]"
          />
          <textarea
            value={body}
            maxLength={220}
            rows={2}
            onChange={(e) => setBody(e.target.value)}
            placeholder="Short curiosity/urgency message..."
            className="w-full px-3 py-2 rounded-xl bg-[#07050c] border border-white/[0.1] focus:border-[#d946ef] focus:outline-none text-xs text-white placeholder-[#9BA1AE] resize-none"
          />
          <div className="grid grid-cols-3 gap-2">
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as SmartNotificationCategory)}
              className="px-2.5 py-2 rounded-xl bg-[#07050c] border border-white/[0.1] text-[11px] text-white"
            >
              <option value="broadcast">Broadcast</option>
              <option value="live_release">Live Release</option>
              <option value="trending_pick">Trending</option>
              <option value="continue_watching">Resume</option>
            </select>
            <select
              value={targetLang}
              onChange={(e) => setTargetLang(e.target.value as 'all' | 'en' | 'bn')}
              className="px-2.5 py-2 rounded-xl bg-[#07050c] border border-white/[0.1] text-[11px] text-white"
            >
              <option value="all">All Langs</option>
              <option value="bn">Bengali</option>
              <option value="en">English</option>
            </select>
            <input
              type="text"
              value={deepLink}
              onChange={(e) => setDeepLink(e.target.value)}
              placeholder="/?media=..."
              className="px-2.5 py-2 rounded-xl bg-[#07050c] border border-white/[0.1] text-[11px] text-white placeholder-[#9BA1AE]"
            />
          </div>
          <button
            type="submit"
            disabled={sending || !title.trim() || !body.trim()}
            className="soraka-btn-primary w-full py-2.5 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 disabled:opacity-50"
          >
            <Send className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{sending ? 'Publishing...' : 'Send Live Notification'}</span>
          </button>
          {feedback && <p className="text-[11px] font-semibold text-emerald-300">{feedback}</p>}
        </div>

        {/* Android Lockscreen Live Preview */}
        <div className="rounded-2xl bg-[#07050c] border border-white/[0.08] p-3.5 flex flex-col justify-between space-y-3">
          <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-[#9BA1AE]">
            <Smartphone className="w-3.5 h-3.5 text-[#c084fc]" aria-hidden="true" />
            <span>Android / Web Lockscreen Preview</span>
          </div>
          <div className="rounded-2xl bg-[#181326] border border-[#a855f7]/35 p-3 flex items-start gap-3 shadow-lg">
            <img
              src="/pwa-192x192.png"
              alt="soraka.tv"
              className="w-9 h-9 rounded-xl shrink-0 object-cover"
            />
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2 text-[10px] text-[#c084fc]">
                <span className="font-bold">soraka.tv</span>
                <span>now</span>
              </div>
              <p className="text-xs font-bold text-white truncate mt-0.5">
                {title || 'Your notification title appears here'}
              </p>
              <p className="text-[11px] text-[#CBD0DA] line-clamp-2 mt-0.5">
                {body || 'Tap to jump directly back into the latest episode or chapter.'}
              </p>
            </div>
          </div>
          <p className="text-[10px] text-[#9BA1AE]">
            Deep link: <span className="font-mono text-[#e9d5ff]">{deepLink || '/'}</span> · Respects user Quiet Hours & Daily Caps automatically.
          </p>
        </div>
      </form>

      {/* Sent Broadcast History */}
      {broadcasts.length > 0 && (
        <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
          {broadcasts.map((b) => (
            <div
              key={b.id}
              className="flex items-center justify-between gap-3 px-3 py-2 rounded-xl bg-[#161124] border border-white/[0.06]"
            >
              <div className="min-w-0">
                <p className="text-xs font-bold text-white truncate">{b.title}</p>
                <p className="text-[11px] text-[#9BA1AE] truncate">
                  {b.body} · <span className="text-[#c084fc] uppercase">{b.targetLang}</span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => void handleDelete(b.id)}
                aria-label="Delete broadcast notification"
                className="p-1.5 rounded-lg text-[#9BA1AE] hover:text-rose-300 hover:bg-rose-500/15 transition-colors shrink-0"
              >
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
