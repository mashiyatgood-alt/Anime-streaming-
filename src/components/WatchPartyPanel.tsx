import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Crown,
  Link2,
  Loader2,
  LogOut,
  Play,
  Radio,
  Search,
  Send,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import { useI18n } from '../context/I18nContext';
import { usePlatform } from '../context/PlatformContext';
import type { MediaItem } from '../types/media';
import { isReadableMediaType } from '../utils/progress';
import {
  appendPartyMessage,
  buildWatchPartyFallbackMediaItem,
  buildWatchPartyShareUrl,
  formatPartyCodeDisplay,
  normalizePartyCode,
  WATCH_PARTY_REACTIONS,
  type WatchPartyMember,
  type WatchPartyMessage,
  type WatchPartyRoomState,
} from '../utils/watchParty';
import { MediaPoster } from './MediaPoster';

export interface FloatingPartyReaction {
  id: string;
  emoji: string;
  senderName: string;
  leftPct: number;
}

interface WatchPartyPanelProps {
  item: MediaItem;
  episodeNumber: number;
  episodeTitle: string;
  streamUrl?: string;
  streamKind: 'video' | 'iframe' | 'youtube' | 'cinema';
  youtubeVideoId?: string;
  isPlaying: boolean;
  currentTime: number;
  playbackRate: number;
  playbackSignal?: { seq: number; kind: 'play' | 'pause' | 'seek' };
  partyCode: string | null;
  onPartyCodeChange: (code: string | null) => void;
  onRemoteSync: (sync: {
    isPlaying?: boolean;
    currentTime?: number;
    playbackRate?: number;
    episodeNumber?: number;
    streamUrl?: string;
    streamKind?: 'video' | 'iframe' | 'youtube' | 'cinema';
    youtubeVideoId?: string;
  }) => void;
  onFloatingReaction: (reaction: FloatingPartyReaction) => void;
  onClosePanel?: () => void;
  autoCreateOnMount?: boolean;
}

function getClientIdentity(): string {
  const deviceKey = 'soraka_party_device_id_v2';
  const tabKey = 'soraka_party_tab_id_v2';
  try {
    let deviceId = localStorage.getItem(deviceKey);
    if (!deviceId) {
      deviceId = Math.random().toString(36).slice(2, 7);
      localStorage.setItem(deviceKey, deviceId);
    }
    let tabId = sessionStorage.getItem(tabKey);
    if (!tabId) {
      tabId = `${Date.now().toString(36).slice(-4)}${Math.random().toString(36).slice(2, 6)}`;
      sessionStorage.setItem(tabKey, tabId);
    }
    return `peer-${deviceId}-${tabId}`;
  } catch {
    return `peer-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  }
}

export function WatchPartyPanel({
  item,
  episodeNumber,
  episodeTitle,
  streamUrl,
  streamKind,
  youtubeVideoId,
  isPlaying,
  currentTime,
  playbackRate,
  playbackSignal,
  partyCode,
  onPartyCodeChange,
  onRemoteSync,
  onFloatingReaction,
  onClosePanel,
  autoCreateOnMount = false,
}: WatchPartyPanelProps) {
  const { locale } = useI18n();
  const { user, profile, activeFamilyProfile } = usePlatform();

  const [joinCodeInput, setJoinCodeInput] = useState('');
  const [creating, setCreating] = useState(false);
  const [connectionState, setConnectionState] = useState<'idle' | 'connecting' | 'connected' | 'error'>('idle');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [members, setMembers] = useState<WatchPartyMember[]>([]);
  const [messages, setMessages] = useState<WatchPartyMessage[]>([]);
  const [hostClientId, setHostClientId] = useState<string>('');
  const [chatText, setChatText] = useState('');
  const [copiedLink, setCopiedLink] = useState(false);

  const wsRef = useRef<WebSocket | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const autoCreatedRef = useRef(false);
  const onRemoteSyncRef = useRef(onRemoteSync);
  onRemoteSyncRef.current = onRemoteSync;
  const onFloatingReactionRef = useRef(onFloatingReaction);
  onFloatingReactionRef.current = onFloatingReaction;

  const myClientId = useMemo(() => getClientIdentity(), []);
  const myDisplayName =
    activeFamilyProfile && !activeFamilyProfile.isOwner
      ? activeFamilyProfile.name
      : user?.displayName || profile.displayName || 'Otaku Viewer';
  const myAvatar =
    activeFamilyProfile?.avatarUrl || profile.photoUrl || user?.photoURL || '';

  const livePlaybackRef = useRef({
    isPlaying,
    currentTime,
    playbackRate,
    episodeNumber,
    episodeTitle,
    streamUrl,
    streamKind,
    youtubeVideoId,
  });
  livePlaybackRef.current = {
    isPlaying,
    currentTime,
    playbackRate,
    episodeNumber,
    episodeTitle,
    streamUrl,
    streamKind,
    youtubeVideoId,
  };

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  const sendSyncPayload = (overrideSync?: Record<string, unknown>) => {
    if (!partyCode) return;
    const snap = livePlaybackRef.current;
    const syncPayload = overrideSync || {
      isPlaying: snap.isPlaying,
      currentTime: snap.currentTime,
      playbackRate: snap.playbackRate,
      episodeNumber: snap.episodeNumber,
      episodeTitle: snap.episodeTitle,
      streamUrl: snap.streamUrl,
      streamKind: snap.streamKind,
      youtubeVideoId: snap.youtubeVideoId,
    };
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'party:sync', sync: syncPayload }));
      return;
    }
    void fetch(`/api/watch-party/${encodeURIComponent(partyCode)}/sync`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        clientId: myClientId,
        name: myDisplayName,
        sync: syncPayload,
      }),
    }).catch(() => {});
  };

  useEffect(() => {
    if (!partyCode) {
      setConnectionState('idle');
      setMembers([]);
      setMessages([]);
      setHostClientId('');
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
      return;
    }

    let cancelled = false;
    let reconnectTimer: number | null = null;
    let pingTimer: number | null = null;
    let pollTimer: number | null = null;
    let attempt = 0;

    const applyRoomSnapshot = (room: WatchPartyRoomState, isInitialSync: boolean) => {
      setHostClientId(room.hostClientId);
      if (Array.isArray(room.members)) setMembers(room.members);
      if (Array.isArray(room.messages)) {
        setMessages((prev) => {
          let next = prev;
          for (const m of room.messages) {
            next = appendPartyMessage(next, m);
          }
          return next;
        });
      }
      if (room.hostClientId !== myClientId) {
        onRemoteSyncRef.current({
          isPlaying: room.isPlaying,
          currentTime: room.currentTime,
          playbackRate: room.playbackRate,
          episodeNumber: room.episodeNumber,
          streamUrl: isInitialSync ? room.streamUrl : undefined,
          streamKind: isInitialSync ? room.streamKind : undefined,
          youtubeVideoId: isInitialSync ? room.youtubeVideoId : undefined,
        });
      }
    };

    const startPollingFallback = () => {
      if (pollTimer !== null) return;
      pollTimer = window.setInterval(async () => {
        if (cancelled) return;
        if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) return;
        try {
          const res = await fetch(`/api/watch-party/${encodeURIComponent(partyCode)}`);
          if (!res.ok) return;
          const data = await res.json();
          if (!cancelled && data?.room) {
            applyRoomSnapshot(data.room as WatchPartyRoomState, true);
          }
        } catch {
          // Ignore transient polling error
        }
      }, 2500);
    };

    const connectSocket = () => {
      if (cancelled) return;
      setConnectionState('connecting');
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const wsUrl = `${protocol}//${window.location.host}/ws/watch-party?${new URLSearchParams({
        code: partyCode,
        clientId: myClientId,
        name: myDisplayName,
        avatar: myAvatar,
      }).toString()}`;

      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onopen = () => {
        if (cancelled) return;
        attempt = 0;
        setConnectionState('connected');
        setErrorMsg(null);
        if (pingTimer !== null) window.clearInterval(pingTimer);
        pingTimer = window.setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: 'party:ping' }));
          }
        }, 20000);
      };

      ws.onmessage = (event) => {
        if (cancelled) return;
        try {
          const msg = JSON.parse(String(event.data));
          if (msg.type === 'party:pong') return;
          if (msg.type === 'party:error') {
            setErrorMsg(String(msg.error || 'Watch Party room unavailable'));
            setConnectionState('error');
            return;
          }
          if (msg.type === 'party:state' && msg.room) {
            applyRoomSnapshot(msg.room as WatchPartyRoomState, true);
            return;
          }
          if (msg.type === 'party:presence' && Array.isArray(msg.members)) {
            setMembers(msg.members);
            return;
          }
          if (msg.type === 'party:message' && msg.message) {
            setMessages((prev) => appendPartyMessage(prev, msg.message as WatchPartyMessage));
            return;
          }
          if (msg.type === 'party:reaction' && msg.reaction) {
            onFloatingReactionRef.current({
              id: String(msg.reaction.id || Date.now()),
              emoji: String(msg.reaction.emoji || '🔥'),
              senderName: String(msg.reaction.senderName || 'Friend'),
              leftPct: 12 + Math.floor(Math.random() * 76),
            });
            return;
          }
          if (msg.type === 'party:sync' && msg.sync) {
            onRemoteSyncRef.current({
              isPlaying: typeof msg.sync.isPlaying === 'boolean' ? msg.sync.isPlaying : undefined,
              currentTime: typeof msg.sync.currentTime === 'number' ? msg.sync.currentTime : undefined,
              playbackRate:
                typeof msg.sync.playbackRate === 'number' ? msg.sync.playbackRate : undefined,
              episodeNumber:
                typeof msg.sync.episodeNumber === 'number' ? msg.sync.episodeNumber : undefined,
              streamUrl: typeof msg.sync.streamUrl === 'string' ? msg.sync.streamUrl : undefined,
              streamKind:
                msg.sync.streamKind === 'video' ||
                msg.sync.streamKind === 'iframe' ||
                msg.sync.streamKind === 'youtube' ||
                msg.sync.streamKind === 'cinema'
                  ? msg.sync.streamKind
                  : undefined,
              youtubeVideoId:
                typeof msg.sync.youtubeVideoId === 'string' ? msg.sync.youtubeVideoId : undefined,
            });
          }
        } catch {
          // Ignore malformed ws event
        }
      };

      ws.onerror = () => {
        if (!cancelled) {
          startPollingFallback();
        }
      };

      ws.onclose = () => {
        if (pingTimer !== null) {
          window.clearInterval(pingTimer);
          pingTimer = null;
        }
        if (wsRef.current === ws) {
          wsRef.current = null;
        }
        if (cancelled) return;
        startPollingFallback();
        setConnectionState('connecting');
        const delayMs = Math.min(10000, 1500 * Math.pow(2, attempt));
        attempt = Math.min(attempt + 1, 4);
        reconnectTimer = window.setTimeout(connectSocket, delayMs);
      };
    };

    connectSocket();

    return () => {
      cancelled = true;
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      if (pingTimer !== null) window.clearInterval(pingTimer);
      if (pollTimer !== null) window.clearInterval(pollTimer);
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, [partyCode, myClientId, myDisplayName, myAvatar]);

  // Host broadcasts playback state updates when episode/play/speed/stream changes
  useEffect(() => {
    if (!partyCode || hostClientId !== myClientId) return;
    sendSyncPayload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    partyCode,
    hostClientId,
    myClientId,
    isPlaying,
    playbackRate,
    episodeNumber,
    episodeTitle,
    streamUrl,
    streamKind,
    youtubeVideoId,
    playbackSignal?.seq,
  ]);

  // Host sends periodic timestamp heartbeat every 4s while playing to prevent drift
  useEffect(() => {
    if (!partyCode || hostClientId !== myClientId || !isPlaying) return;
    const heartbeat = window.setInterval(() => {
      sendSyncPayload();
    }, 4000);
    return () => window.clearInterval(heartbeat);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [partyCode, hostClientId, myClientId, isPlaying]);

  const handleHostParty = async () => {
    setCreating(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/watch-party/create', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          hostClientId: myClientId,
          hostName: myDisplayName,
          hostAvatar: myAvatar,
          mediaId: item.id,
          title: item.title,
          mediaType: item.mediaType,
          coverUrl: item.coverUrl,
          bannerUrl: item.bannerUrl,
          episodeNumber,
          episodeTitle,
          streamUrl,
          streamKind,
          youtubeVideoId,
          isPlaying,
          currentTime,
          playbackRate,
        }),
      });
      if (!res.ok) {
        setErrorMsg('Unable to start Watch Party room.');
        return;
      }
      const data = await res.json();
      if (data?.room?.code) {
        onPartyCodeChange(data.room.code);
      }
    } catch {
      setErrorMsg('Network error creating Watch Party.');
    } finally {
      setCreating(false);
    }
  };

  useEffect(() => {
    if (!autoCreateOnMount || partyCode || autoCreatedRef.current) return;
    autoCreatedRef.current = true;
    void handleHostParty();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoCreateOnMount, partyCode]);

  const handleJoinByCode = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = normalizePartyCode(joinCodeInput);
    if (clean.length < 4) {
      setErrorMsg(locale === 'bn' ? 'সঠিক রুম কোড দিন।' : 'Enter a valid room code.');
      return;
    }
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/watch-party/${encodeURIComponent(clean)}`);
      if (!res.ok) {
        setErrorMsg('Watch Party room not found or expired.');
        return;
      }
      onPartyCodeChange(clean);
      setJoinCodeInput('');
    } catch {
      setErrorMsg('Failed to reach Watch Party server.');
    }
  };

  const handleSendChat = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = chatText.trim();
    if (!text || !partyCode) return;
    const msgId = `msg-${myClientId}-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
    setChatText('');
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'party:chat', id: msgId, text }));
      return;
    }
    try {
      const res = await fetch(`/api/watch-party/${encodeURIComponent(partyCode)}/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: msgId,
          clientId: myClientId,
          name: myDisplayName,
          avatar: myAvatar,
          text,
        }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data?.message) {
          setMessages((prev) => appendPartyMessage(prev, data.message as WatchPartyMessage));
        }
      }
    } catch {
      // ignore fallback error
    }
  };

  const handleSendReaction = async (emoji: string) => {
    if (!partyCode) return;
    const reactId = `react-${myClientId}-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'party:react', id: reactId, emoji }));
      return;
    }
    try {
      const res = await fetch(`/api/watch-party/${encodeURIComponent(partyCode)}/react`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: reactId,
          clientId: myClientId,
          name: myDisplayName,
          emoji,
        }),
      });
      if (res.ok) {
        onFloatingReactionRef.current({
          id: reactId,
          emoji,
          senderName: myDisplayName,
          leftPct: 12 + Math.floor(Math.random() * 76),
        });
      }
    } catch {
      // ignore fallback error
    }
  };

  const handleBroadcastManualSync = () => {
    sendSyncPayload();
  };

  const handleCopyInvite = async () => {
    if (!partyCode) return;
    const url = buildWatchPartyShareUrl(window.location.origin, window.location.pathname, partyCode);
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      // Clipboard blocked in sandboxed iframe — copy state still shown
    }
    setCopiedLink(true);
    window.setTimeout(() => setCopiedLink(false), 2000);
  };

  return (
    <aside
      aria-label="Watch Party Co-Watching Room"
      className="w-full lg:w-[340px] shrink-0 rounded-2xl bg-[#0e0b16] border border-[#a855f7]/35 flex flex-col overflow-hidden shadow-[0_12px_40px_rgba(0,0,0,0.65)] max-h-[620px]"
    >
      {/* Header */}
      <div className="px-4 py-3 border-b border-[#a855f7]/25 bg-[#150f24] flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className="w-2.5 h-2.5 rounded-full bg-[#d946ef] animate-pulse shrink-0" />
          <div className="min-w-0">
            <h3 className="text-xs sm:text-sm font-extrabold text-white flex items-center gap-1.5 truncate">
              <Users className="w-3.5 h-3.5 text-[#d946ef] shrink-0" />
              <span>{locale === 'bn' ? 'ওয়াচ পার্টি রুম' : 'Watch Party Room'}</span>
            </h3>
            <p className="text-[10px] text-[#c084fc] font-mono-nums truncate">
              {partyCode
                ? `Room ${formatPartyCodeDisplay(partyCode)} · ${members.length} ${
                    members.length === 1 ? 'viewer' : 'viewers'
                  }`
                : locale === 'bn'
                  ? 'বন্ধুদের সাথে একসাথে দেখুন ও চ্যাট করুন'
                  : 'Sync playback & live reactions with friends'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {partyCode && (
            <button
              type="button"
              onClick={() => onPartyCodeChange(null)}
              title="Leave Watch Party"
              aria-label="Leave Watch Party"
              className="p-1.5 rounded-lg bg-white/5 hover:bg-white/15 text-[#CBD0DA] hover:text-white"
            >
              <LogOut className="w-3.5 h-3.5" />
            </button>
          )}
          {onClosePanel && (
            <button
              type="button"
              onClick={onClosePanel}
              aria-label="Close Watch Party panel"
              className="p-1.5 rounded-lg bg-white/5 hover:bg-white/15 text-[#9BA1AE] hover:text-white"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {!partyCode ? (
        <div className="p-4 space-y-4">
          <div className="rounded-xl bg-[#141022] border border-[#a855f7]/25 p-3.5 space-y-2.5">
            <p className="text-xs font-bold text-white flex items-center gap-1.5">
              <Radio className="w-3.5 h-3.5 text-[#d946ef]" />
              <span>
                {locale === 'bn'
                  ? `Ep. ${episodeNumber} লাইভ পার্টি শুরু করুন`
                  : `Host Ep. ${episodeNumber} Watch Party`}
              </span>
            </p>
            <p className="text-[11px] text-[#9BA1AE] leading-relaxed">
              {locale === 'bn'
                ? 'একটি ইনভাইট লিংক তৈরি হবে — বন্ধুরা জয়েন করলেই একই সময়ে এপিসোড, চ্যাট ও ইমোজি রিঅ্যাকশন চলবে।'
                : 'Generate an instant invite code so friends can watch at the same timestamp with live chat & reactions.'}
            </p>
            <button
              type="button"
              disabled={creating}
              onClick={() => void handleHostParty()}
              className="soraka-btn-primary w-full py-2.5 text-xs font-bold rounded-xl text-white flex items-center justify-center gap-1.5 min-h-[40px]"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>{creating ? 'Creating Room...' : 'Start Watch Party'}</span>
            </button>
          </div>

          <form onSubmit={handleJoinByCode} className="space-y-2">
            <label
              htmlFor="player-join-party-code"
              className="block text-[11px] font-semibold text-[#d8b4fe]"
            >
              {locale === 'bn' ? 'অথবা বন্ধুর রুম কোড লিখুন' : 'Or Join with Friend’s Room Code'}
            </label>
            <div className="flex gap-2">
              <input
                id="player-join-party-code"
                type="text"
                value={joinCodeInput}
                onChange={(e) => setJoinCodeInput(e.target.value.toUpperCase())}
                placeholder="e.g. X7K-9PQ"
                className="flex-1 min-w-0 px-3 py-2 rounded-xl bg-[#050508] border border-white/15 focus:border-[#a855f7] text-xs font-mono-nums uppercase text-white placeholder-[#9BA1AE] focus:outline-none min-h-[38px]"
              />
              <button
                type="submit"
                className="px-3.5 py-2 rounded-xl bg-[#1b122c] hover:bg-[#271940] text-xs font-bold text-[#f0abfc] border border-[#a855f7]/40 shrink-0 min-h-[38px]"
              >
                Join
              </button>
            </div>
          </form>

          {errorMsg && (
            <p role="alert" className="text-xs text-[#f0abfc]">
              {errorMsg}
            </p>
          )}
        </div>
      ) : (
        <>
          {/* Invite + Live Sync Bar */}
          <div className="px-3.5 py-2.5 bg-[#110c1d] border-b border-white/[0.06] space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#a855f7]/20 border border-[#a855f7]/40 text-[11px] font-mono-nums font-bold text-[#f0abfc]">
                {formatPartyCodeDisplay(partyCode)}
              </span>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleBroadcastManualSync}
                  title="Sync everyone to my current time"
                  className="px-2.5 py-1 rounded-lg bg-[#191229] hover:bg-[#241a3b] border border-white/10 text-[11px] font-semibold text-[#d8b4fe]"
                >
                  Sync All
                </button>
                <button
                  type="button"
                  onClick={() => void handleCopyInvite()}
                  className="px-2.5 py-1 rounded-lg bg-[#7c3aed] hover:bg-[#9333ea] text-[11px] font-bold text-white flex items-center gap-1"
                >
                  {copiedLink ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                  <span>{copiedLink ? 'Copied!' : 'Invite'}</span>
                </button>
              </div>
            </div>

            {/* Active Members */}
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pt-0.5">
              {members.map((m) => (
                <div
                  key={m.clientId}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[#191229] border border-white/[0.08] text-[10px] text-[#e9d5ff] shrink-0"
                >
                  {m.role === 'host' && <Crown className="w-2.5 h-2.5 text-[#d946ef]" />}
                  <span className="truncate max-w-[80px]">{m.name}</span>
                </div>
              ))}
            </div>
            {connectionState === 'error' && errorMsg && (
              <p className="text-[11px] text-[#f0abfc]">{errorMsg}</p>
            )}
          </div>

          {/* Live Chat Messages */}
          <div className="flex-1 min-h-[200px] max-h-[290px] overflow-y-auto p-3 space-y-2.5 bg-[#08060f]">
            {messages.map((msg) =>
              msg.kind === 'system' ? (
                <p
                  key={msg.id}
                  className="text-[10px] text-center text-[#9BA1AE] py-0.5 px-2 rounded-lg bg-white/[0.03]"
                >
                  {msg.text}
                </p>
              ) : (
                <div key={msg.id} className="flex items-start gap-2">
                  <div className="w-6 h-6 rounded-full bg-[#a855f7]/25 border border-[#a855f7]/40 flex items-center justify-center text-[10px] font-bold text-[#f0abfc] shrink-0 overflow-hidden">
                    {msg.senderAvatar ? (
                      <img src={msg.senderAvatar} alt="" className="w-full h-full object-cover" />
                    ) : (
                      msg.senderName.charAt(0).toUpperCase()
                    )}
                  </div>
                  <div className="min-w-0 flex-1 rounded-xl bg-[#141022] border border-white/[0.06] px-2.5 py-1.5">
                    <p className="text-[10px] font-bold text-[#c084fc] truncate">
                      {msg.senderName}
                    </p>
                    <p className="text-xs text-[#F4F5F7] break-words leading-snug">{msg.text}</p>
                  </div>
                </div>
              )
            )}
            <div ref={chatEndRef} />
          </div>

          {/* Reaction Strip */}
          <div className="px-3 py-2 border-t border-white/[0.07] bg-[#110c1d] flex items-center justify-between gap-1">
            {WATCH_PARTY_REACTIONS.map((emoji) => (
              <button
                key={emoji}
                type="button"
                onClick={() => handleSendReaction(emoji)}
                aria-label={`React ${emoji}`}
                className="flex-1 py-1.5 rounded-lg bg-[#191229] hover:bg-[#2a1d44] border border-white/[0.07] text-sm transition-transform active:scale-125"
              >
                {emoji}
              </button>
            ))}
          </div>

          {/* Chat Input */}
          <form
            onSubmit={handleSendChat}
            className="p-2.5 border-t border-[#a855f7]/20 bg-[#0e0b16] flex items-center gap-2"
          >
            <input
              type="text"
              value={chatText}
              onChange={(e) => setChatText(e.target.value)}
              placeholder={locale === 'bn' ? 'চ্যাটে মেসেজ লিখুন...' : 'Send a live message...'}
              maxLength={280}
              className="flex-1 min-w-0 px-3 py-2 rounded-xl bg-[#050508] border border-white/10 focus:border-[#a855f7] text-xs text-white placeholder-[#9BA1AE] focus:outline-none min-h-[38px]"
            />
            <button
              type="submit"
              aria-label="Send Watch Party message"
              className="soraka-btn-primary p-2 rounded-xl text-white min-w-[38px] min-h-[38px] flex items-center justify-center shrink-0"
            >
              <Send className="w-3.5 h-3.5" />
            </button>
          </form>
        </>
      )}
    </aside>
  );
}

interface WatchPartyLauncherModalProps {
  isOpen: boolean;
  onClose: () => void;
  availableAnime: MediaItem[];
  onEnterPartyPlayer: (item: MediaItem, episodeNumber: number, partyCode: string) => void;
}

export function WatchPartyLauncherModal({
  isOpen,
  onClose,
  availableAnime,
  onEnterPartyPlayer,
}: WatchPartyLauncherModalProps) {
  const { locale } = useI18n();
  const {
    user,
    profile,
    activeFamilyProfile,
    activeWatchPartyCode,
    setActiveWatchPartyCode,
    registerMediaItems,
  } = usePlatform();
  const [joinInput, setJoinInput] = useState(activeWatchPartyCode || '');
  const [searchQuery, setSearchQuery] = useState('');
  const [remoteAnime, setRemoteAnime] = useState<MediaItem[]>([]);
  const [searchingAnime, setSearchingAnime] = useState(false);
  const [selectedAnimeId, setSelectedAnimeId] = useState(availableAnime[0]?.id || '');
  const [episodeInput, setEpisodeInput] = useState(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const trimmed = searchQuery.trim();
    if (trimmed.length < 2) {
      setRemoteAnime([]);
      setSearchingAnime(false);
      return;
    }

    let cancelled = false;
    setSearchingAnime(true);
    const timer = window.setTimeout(async () => {
      try {
        const res = await fetch(
          `/api/search?${new URLSearchParams({
            q: trimmed,
            mode: 'normal',
          }).toString()}`
        );
        if (!res.ok) {
          if (!cancelled) setRemoteAnime([]);
          return;
        }
        const data = await res.json();
        const items: MediaItem[] = Array.isArray(data?.items)
          ? (data.items as MediaItem[]).filter((m) => !isReadableMediaType(m.mediaType))
          : [];
        if (!cancelled) {
          setRemoteAnime(items);
          if (items.length > 0) {
            registerMediaItems(items);
            setSelectedAnimeId(items[0].id);
            setEpisodeInput(1);
          }
        }
      } catch {
        if (!cancelled) setRemoteAnime([]);
      } finally {
        if (!cancelled) setSearchingAnime(false);
      }
    }, 280);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [isOpen, searchQuery, registerMediaItems]);

  const combinedAnime = useMemo(() => {
    const map = new Map<string, MediaItem>();
    for (const item of remoteAnime) {
      if (!isReadableMediaType(item.mediaType)) map.set(item.id, item);
    }
    for (const item of availableAnime) {
      if (!isReadableMediaType(item.mediaType) && !map.has(item.id)) {
        map.set(item.id, item);
      }
    }
    return Array.from(map.values());
  }, [availableAnime, remoteAnime]);

  const visibleAnime = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return availableAnime;
    return combinedAnime.filter(
      (m) =>
        m.title.toLowerCase().includes(q) ||
        (m.nativeTitle || '').toLowerCase().includes(q) ||
        (m.aliases || []).some((a) => a.toLowerCase().includes(q)) ||
        m.genres.some((g) => g.toLowerCase().includes(q))
    );
  }, [availableAnime, combinedAnime, searchQuery]);

  const selectedAnime = useMemo(() => {
    return (
      combinedAnime.find((m) => m.id === selectedAnimeId) ||
      visibleAnime[0] ||
      availableAnime[0] ||
      null
    );
  }, [availableAnime, combinedAnime, selectedAnimeId, visibleAnime]);

  useEffect(() => {
    if (!selectedAnimeId && availableAnime.length > 0) {
      setSelectedAnimeId(availableAnime[0].id);
    }
  }, [availableAnime, selectedAnimeId]);

  if (!isOpen) return null;

  const clientId = getClientIdentity();
  const displayName =
    activeFamilyProfile && !activeFamilyProfile.isOwner
      ? activeFamilyProfile.name
      : user?.displayName || profile.displayName || 'Soraka Host';

  const handleJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = normalizePartyCode(joinInput);
    if (clean.length < 4) {
      setError('Enter a 6-character Watch Party room code.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/watch-party/${encodeURIComponent(clean)}`);
      if (!res.ok) {
        setError('Watch Party room not found or expired.');
        return;
      }
      const data = await res.json();
      const room = data.room as WatchPartyRoomState;
      const found =
        combinedAnime.find((m) => m.id === room.mediaId) ||
        buildWatchPartyFallbackMediaItem(room);
      registerMediaItems([found]);
      setActiveWatchPartyCode(room.code);
      onClose();
      onEnterPartyPlayer(found, room.episodeNumber || 1, room.code);
    } catch {
      setError('Could not connect to Watch Party server.');
    } finally {
      setLoading(false);
    }
  };

  const handleHostQuickRoom = async () => {
    const target = selectedAnime;
    if (!target) {
      setError('Search and select any anime first.');
      return;
    }
    const maxEp = Math.max(1, target.episodeCount || 2000);
    const chosenEp = Math.max(1, Math.min(maxEp, Math.floor(Number(episodeInput) || 1)));
    setLoading(true);
    setError(null);
    try {
      registerMediaItems([target]);
      const res = await fetch('/api/watch-party/create', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          hostClientId: clientId,
          hostName: displayName,
          hostAvatar: activeFamilyProfile?.avatarUrl || profile.photoUrl || user?.photoURL || '',
          mediaId: target.id,
          title: target.title,
          mediaType: target.mediaType,
          coverUrl: target.coverUrl,
          bannerUrl: target.bannerUrl,
          episodeNumber: chosenEp,
          episodeTitle: `${target.title} — Episode ${chosenEp}`,
          streamKind: 'iframe',
        }),
      });
      if (!res.ok) {
        setError('Failed to create Watch Party room.');
        return;
      }
      const data = await res.json();
      const code = data?.room?.code;
      if (code) {
        setActiveWatchPartyCode(code);
        onClose();
        onEnterPartyPlayer(target, chosenEp, code);
      }
    } catch {
      setError('Network error creating Watch Party.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Watch Party Co-Watching Rooms"
      className="fixed inset-0 z-50 bg-[#050508]/88 backdrop-blur-xl flex items-start sm:items-center justify-center p-4 animate-fade-in overflow-y-auto"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl rounded-3xl bg-[#0e0b16] border border-[#a855f7]/45 p-5 sm:p-6 shadow-[0_25px_85px_rgba(0,0,0,0.9)] space-y-5 my-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg bg-[#a855f7]/20 text-[#f0abfc] text-[10px] font-bold uppercase tracking-wider border border-[#a855f7]/35">
              <Users className="w-3 h-3" />
              <span>Real-Time Co-Watching</span>
            </span>
            <h2 className="font-display text-xl font-black text-white">
              {locale === 'bn' ? 'লাইভ ওয়াচ পার্টি — যেকোনো অ্যানিমে একসাথে দেখুন' : 'Live Watch Party — Any Anime Worldwide'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Watch Party launcher"
            className="p-2 rounded-xl bg-white/5 hover:bg-white/15 text-[#9BA1AE] hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Join Existing Room */}
        <form
          onSubmit={handleJoin}
          className="rounded-2xl bg-[#141022] border border-white/[0.08] p-4 space-y-3"
        >
          <p className="text-xs font-bold text-[#e9d5ff] flex items-center gap-1.5">
            <Link2 className="w-3.5 h-3.5 text-[#d946ef]" />
            <span>{locale === 'bn' ? 'রুম কোড দিয়ে জয়েন করুন' : 'Join a Friend’s Watch Party'}</span>
          </p>
          <div className="flex gap-2">
            <input
              type="text"
              value={joinInput}
              onChange={(e) => setJoinInput(e.target.value.toUpperCase())}
              placeholder="Enter 6-char code (e.g. AB3XYZ)"
              className="flex-1 min-w-0 px-3.5 py-2.5 rounded-xl bg-[#050508] border border-white/15 focus:border-[#a855f7] text-sm font-mono-nums uppercase text-white placeholder-[#9BA1AE] focus:outline-none min-h-[42px]"
            />
            <button
              type="submit"
              disabled={loading}
              className="soraka-btn-primary px-4 py-2.5 text-xs font-bold rounded-xl text-white shrink-0 min-h-[42px]"
            >
              Join Room
            </button>
          </div>
        </form>

        {/* Host a New Room — Search ANY Anime Worldwide */}
        <div className="rounded-2xl bg-[#141022] border border-[#a855f7]/25 p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-bold text-[#e9d5ff] flex items-center gap-1.5">
              <Play className="w-3.5 h-3.5 text-[#d946ef]" />
              <span>{locale === 'bn' ? 'যেকোনো অ্যানিমে দিয়ে লাইভ পার্টি শুরু করুন' : 'Pick Any Anime to Start Watch Party'}</span>
            </p>
            <span className="text-[10px] font-mono-nums text-[#c084fc]">
              {visibleAnime.length} {locale === 'bn' ? 'টি অ্যানিমে' : 'titles'}
            </span>
          </div>

          <div className="relative">
            <Search className="w-4 h-4 text-[#9BA1AE] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              aria-label="Search any anime for Watch Party"
              placeholder={
                locale === 'bn'
                  ? 'যেকোনো অ্যানিমে বা ডংহুয়া খুঁজুন (যেমন: Naruto, One Piece, Bleach)...'
                  : 'Search any anime or donghua worldwide...'
              }
              className="w-full pl-10 pr-9 py-2.5 rounded-xl bg-[#050508] border border-white/15 focus:border-[#a855f7] text-xs sm:text-sm text-white placeholder-[#9BA1AE] focus:outline-none min-h-[42px]"
            />
            {searchingAnime && (
              <Loader2 className="w-4 h-4 text-[#d946ef] animate-spin absolute right-3 top-1/2 -translate-y-1/2" />
            )}
          </div>

          <div
            role="listbox"
            aria-label="Anime catalog for Watch Party"
            className="max-h-52 overflow-y-auto space-y-1.5 pr-1"
          >
            {visibleAnime.length === 0 ? (
              <div className="p-4 rounded-xl bg-[#0b0814] border border-white/[0.06] text-center text-xs text-[#9BA1AE]">
                {searchingAnime
                  ? locale === 'bn'
                    ? 'বিশ্বজুড়ে অ্যানিমে খোঁজা হচ্ছে...'
                    : 'Searching worldwide anime catalog...'
                  : locale === 'bn'
                    ? 'কোনো অ্যানিমে পাওয়া যায়নি। অন্য নাম লিখে খুঁজুন।'
                    : 'No matching anime found. Try another title.'}
              </div>
            ) : (
              visibleAnime.slice(0, 60).map((anime) => {
                const isSelected = selectedAnime?.id === anime.id;
                return (
                  <button
                    key={anime.id}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    onClick={() => {
                      setSelectedAnimeId(anime.id);
                      setEpisodeInput(1);
                    }}
                    className={`w-full text-left p-2 rounded-xl border flex items-center gap-3 transition-all ${
                      isSelected
                        ? 'bg-[#22163b] border-[#d946ef] shadow-[0_0_16px_rgba(217,70,239,0.22)]'
                        : 'bg-[#0b0814] border-white/[0.06] hover:border-[#a855f7]/45 hover:bg-[#171127]'
                    }`}
                  >
                    <div className="w-10 h-14 rounded-lg overflow-hidden shrink-0 border border-white/10 bg-[#141022]">
                      <MediaPoster
                        src={anime.coverUrl}
                        alt={anime.title}
                        title={anime.title}
                        origin={anime.origin}
                        mediaType={anime.mediaType}
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-xs sm:text-sm font-bold text-white truncate">
                        {anime.title}
                      </p>
                      <p className="text-[11px] text-[#9BA1AE] truncate mt-0.5">
                        {anime.mediaType} · {anime.origin} · {anime.episodeCount ? `${anime.episodeCount} Ep` : anime.status}
                      </p>
                    </div>
                    {isSelected && (
                      <Check className="w-4 h-4 text-[#d946ef] shrink-0 mr-1" />
                    )}
                  </button>
                );
              })
            )}
          </div>

          {selectedAnime && (
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1 px-1">
              <div className="min-w-0 flex-1">
                <p className="text-[11px] text-[#c084fc] font-semibold truncate">
                  {locale === 'bn' ? 'নির্বাচিত:' : 'Selected:'}{' '}
                  <span className="text-white">{selectedAnime.title}</span>
                </p>
              </div>
              <label className="flex items-center gap-2 text-xs text-[#e9d5ff] font-semibold shrink-0">
                <span>{locale === 'bn' ? 'পর্ব:' : 'Episode:'}</span>
                <input
                  type="number"
                  min={1}
                  max={Math.max(1, selectedAnime.episodeCount || 2000)}
                  value={episodeInput}
                  onChange={(e) => setEpisodeInput(Math.max(1, Number(e.target.value) || 1))}
                  className="w-20 px-2.5 py-1.5 rounded-lg bg-[#050508] border border-white/15 focus:border-[#a855f7] text-xs font-mono-nums text-white text-center focus:outline-none"
                />
              </label>
            </div>
          )}

          <button
            type="button"
            disabled={loading || !selectedAnime}
            onClick={() => void handleHostQuickRoom()}
            className="soraka-btn-primary w-full py-3 rounded-xl text-xs sm:text-sm font-bold text-white flex items-center justify-center gap-2 min-h-[44px] disabled:opacity-50"
          >
            <Users className="w-4 h-4" />
            <span>
              {loading
                ? 'Opening Live Watch Party...'
                : locale === 'bn'
                  ? `Ep. ${episodeInput} লাইভ ওয়াচ পার্টি শুরু করুন`
                  : `Start Live Watch Party (Ep. ${episodeInput})`}
            </span>
          </button>
        </div>

        {error && (
          <p role="alert" className="text-xs font-medium text-[#f0abfc]">
            {error}
          </p>
        )}
      </div>
    </div>
  );
}
