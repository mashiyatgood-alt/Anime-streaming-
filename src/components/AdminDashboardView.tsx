import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Ban,
  BarChart3,
  CheckCircle,
  CreditCard,
  Crown,
  Lock,
  Radio,
  RefreshCw,
  Save,
  Search,
  Server,
  Shield,
  ShieldCheck,
  UserCheck,
  UserPlus,
  UserX,
  Users,
  XCircle,
} from 'lucide-react';
import {
  DEFAULT_AD_CONFIG,
  type AdNetworkConfig,
  type AdStatsSummary,
} from '../data/customizationTemplates';
import { computeAdRevenueEstimateUsd } from '../utils/customization';
import { usePlatform, type AccountStatus } from '../context/PlatformContext';
import { useI18n } from '../context/I18nContext';
import { isSuperAdminEmail } from '../data/subscriptions';
import {
  ALL_USER_ROLES,
  ROLE_DEFINITIONS,
  canAssignRole,
  canChangeUserStatus,
  canChangeUserTier,
  canManageAds,
  canReviewPayments,
  getAssignableRolesForCaller,
  normalizeUserRole,
} from '../utils/rbac';
import type { SubscriptionTier, UserRole } from '../types/media';

interface AdminDashboardViewProps {
  onExitAdmin: () => void;
}

export interface AdminManagedUser {
  email: string;
  displayName: string;
  tier: SubscriptionTier;
  status: AccountStatus;
  role: UserRole;
  lastSeenMs: number;
  isOnline?: boolean;
  note?: string;
}

interface AdminPaymentRecord {
  id: string;
  email: string;
  displayName: string;
  requestedTier: 'vip' | 'ultimate';
  billingCycle: 'monthly' | 'yearly';
  paymentMethod: 'bKash' | 'Nagad' | 'Card' | 'GooglePay';
  amountBdt: number;
  senderNumber: string;
  transactionId: string;
  status: 'pending' | 'approved' | 'rejected';
  createdAtMs: number;
  reviewedAtMs?: number;
  reviewNote?: string;
}

export function AdminDashboardView({ onExitAdmin }: AdminDashboardViewProps) {
  const { locale } = useI18n();
  const {
    user,
    isSuperAdmin,
    userRole,
    canAccessAdminConsole,
    getFirebaseIdToken,
    extraCatalogItems,
    refreshUserStatus,
    refreshAdConfig,
  } = usePlatform();
  const [activeTab, setActiveTab] = useState<'overview' | 'users' | 'payments' | 'ads' | 'system'>('overview');
  const [callerRole, setCallerRole] = useState<UserRole>(isSuperAdmin ? 'super_admin' : userRole);
  const [managedUsers, setManagedUsers] = useState<AdminManagedUser[]>([]);
  const [payments, setPayments] = useState<AdminPaymentRecord[]>([]);
  const [onlineCount, setOnlineCount] = useState(0);
  const [activeParties, setActiveParties] = useState(0);
  const [activeCastSessions, setActiveCastSessions] = useState(0);
  const [adConfigDraft, setAdConfigDraft] = useState<AdNetworkConfig>(DEFAULT_AD_CONFIG);
  const [adStats, setAdStats] = useState<AdStatsSummary>({
    totalImpressions: 0,
    totalCompletedViews: 0,
    totalUnlocks: 0,
    lastUpdatedMs: 0,
  });
  const [loadingState, setLoadingState] = useState(true);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [userSearch, setUserSearch] = useState('');
  const [newUserEmail, setNewUserEmail] = useState('');
  const [newUserRole, setNewUserRole] = useState<UserRole>('member');
  const [newUserTier, setNewUserTier] = useState<SubscriptionTier>('vip');
  const [newUserStatus, setNewUserStatus] = useState<AccountStatus>('whitelisted');

  const effectiveRole: UserRole = isSuperAdmin ? 'super_admin' : callerRole || userRole;
  const assignableRoles = useMemo(() => getAssignableRolesForCaller(effectiveRole), [effectiveRole]);
  const callerCanReviewPayments = canReviewPayments(effectiveRole);
  const callerCanManageAds = canManageAds(effectiveRole);

  // Silent redirect rule: never display a 403 page to unauthorized users
  useEffect(() => {
    if (!canAccessAdminConsole) {
      onExitAdmin();
    }
  }, [canAccessAdminConsole, onExitAdmin]);

  const buildAdminHeaders = useCallback(
    async (withJson = false): Promise<Record<string, string> | null> => {
      let token = await getFirebaseIdToken();
      if (!token && user?.email && isSuperAdminEmail(user.email)) {
        token = `local-admin:${encodeURIComponent(user.email.trim().toLowerCase())}`;
      }
      if (!token) return null;
      return withJson
        ? {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          }
        : {
            Authorization: `Bearer ${token}`,
          };
    },
    [getFirebaseIdToken, user]
  );

  const fetchAdminState = useCallback(async (silent = false) => {
    if (!canAccessAdminConsole) return;
    if (!silent) setLoadingState(true);
    try {
      const headers = await buildAdminHeaders(false);
      if (!headers) {
        onExitAdmin();
        return;
      }
      const res = await fetch('/api/admin/state', { headers });
      if (res.status === 401 || res.status === 403) {
        onExitAdmin();
        return;
      }
      if (!res.ok) return;
      const data = await res.json();
      if (data?.callerRole) setCallerRole(normalizeUserRole(data.callerRole));
      if (Array.isArray(data?.users)) setManagedUsers(data.users);
      if (typeof data?.onlineCount === 'number') setOnlineCount(data.onlineCount);
      if (Array.isArray(data?.payments)) setPayments(data.payments);
      if (typeof data?.activeParties === 'number') setActiveParties(data.activeParties);
      if (typeof data?.activeCastSessions === 'number') setActiveCastSessions(data.activeCastSessions);
      if (data?.adConfig) setAdConfigDraft(data.adConfig);
      if (data?.adStats) setAdStats(data.adStats);
    } finally {
      if (!silent) setLoadingState(false);
    }
  }, [canAccessAdminConsole, buildAdminHeaders, onExitAdmin]);

  // Real-time live polling loop (every 3.5s)
  useEffect(() => {
    if (!canAccessAdminConsole) return;
    void fetchAdminState(false);
    const interval = setInterval(() => {
      void fetchAdminState(true);
    }, 3500);
    return () => clearInterval(interval);
  }, [canAccessAdminConsole, fetchAdminState]);

  const totalCatalogCount = useMemo(() => {
    return 1450 + Object.keys(extraCatalogItems).length;
  }, [extraCatalogItems]);

  const pendingPayments = useMemo(
    () => payments.filter((p) => p.status === 'pending'),
    [payments]
  );

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    if (!q) return managedUsers;
    return managedUsers.filter(
      (u) =>
        u.email.toLowerCase().includes(q) ||
        u.displayName.toLowerCase().includes(q) ||
        u.status.toLowerCase().includes(q) ||
        u.tier.toLowerCase().includes(q) ||
        (u.role || 'member').toLowerCase().includes(q)
    );
  }, [managedUsers, userSearch]);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => {
      setToastMsg((prev) => (prev === msg ? null : prev));
    }, 3200);
  };

  const handleModerateUser = async (
    email: string,
    patch: { status?: AccountStatus; tier?: SubscriptionTier; role?: UserRole; note?: string }
  ) => {
    setBusyKey(`user:${email}`);
    try {
      const headers = await buildAdminHeaders(true);
      if (!headers) return;
      const res = await fetch('/api/admin/user-moderation', {
        method: 'POST',
        headers,
        body: JSON.stringify({ email, ...patch }),
      });
      if (!res.ok) return;
      const data = await res.json();
      if (data?.user) {
        setManagedUsers((prev) => {
          const exists = prev.some((u) => u.email === data.user.email);
          return exists
            ? prev.map((u) => (u.email === data.user.email ? { ...u, ...data.user } : u))
            : [data.user, ...prev];
        });
        showToast(
          `Updated ${email}: Role ${(data.user.role || 'member').toUpperCase()} · Status ${data.user.status.toUpperCase()} · Tier ${data.user.tier.toUpperCase()}`
        );
        void refreshUserStatus();
      }
    } finally {
      setBusyKey(null);
    }
  };

  const handleReviewPayment = async (
    paymentId: string,
    decision: 'approved' | 'rejected'
  ) => {
    setBusyKey(`pay:${paymentId}`);
    try {
      const headers = await buildAdminHeaders(true);
      if (!headers) return;
      const res = await fetch('/api/admin/payment-review', {
        method: 'POST',
        headers,
        body: JSON.stringify({ paymentId, decision }),
      });
      if (!res.ok) return;
      const data = await res.json();
      if (data?.payment) {
        setPayments((prev) => prev.map((p) => (p.id === paymentId ? data.payment : p)));
      }
      if (data?.user) {
        setManagedUsers((prev) => {
          const exists = prev.some((u) => u.email === data.user.email);
          return exists
            ? prev.map((u) => (u.email === data.user.email ? { ...u, ...data.user } : u))
            : [data.user, ...prev];
        });
      }
      showToast(
        decision === 'approved'
          ? `Payment approved & tier unlocked for ${data?.payment?.email}`
          : `Payment rejected for ${data?.payment?.email}`
      );
      void refreshUserStatus();
    } finally {
      setBusyKey(null);
    }
  };

  const handleAddOrUpdateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    const email = newUserEmail.trim().toLowerCase();
    if (!email || !email.includes('@')) return;
    await handleModerateUser(email, {
      role: newUserRole,
      status: newUserStatus,
      tier: newUserTier,
      note: 'Configured by Super Admin',
    });
    setNewUserEmail('');
  };

  const handleReindexCatalog = async () => {
    setBusyKey('reindex');
    try {
      await Promise.allSettled([
        fetch('/api/home-feed?refresh=1'),
        fetch('/api/manga-feed?refresh=1'),
      ]);
      showToast('Live Anime & Manga catalog caches refreshed.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleSaveAdConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusyKey('ad-config');
    try {
      const headers = await buildAdminHeaders(true);
      if (!headers) return;
      const res = await fetch('/api/admin/ad-config', {
        method: 'POST',
        headers,
        body: JSON.stringify({ adConfig: adConfigDraft }),
      });
      if (!res.ok) return;
      const data = await res.json();
      if (data?.adConfig) setAdConfigDraft(data.adConfig);
      if (data?.adStats) setAdStats(data.adStats);
      await refreshAdConfig();
      showToast('Ad Network & Monetization settings saved live.');
    } finally {
      setBusyKey(null);
    }
  };

  if (!canAccessAdminConsole) {
    return null;
  }

  const callerRoleInfo = ROLE_DEFINITIONS[effectiveRole];

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-8 py-8 space-y-8 animate-fade-in text-[#F4F5F7]">
      {/* Bespoke Admin Header Banner */}
      <div className="relative overflow-hidden flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-3xl border border-[#a855f7]/45 p-6 sm:p-8 shadow-2xl">
        <img
          src="/src/assets/images/soraka_vip_vault_1796372589184.jpg"
          alt=""
          aria-hidden="true"
          className="absolute inset-0 w-full h-full object-cover opacity-30"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-r from-[#0e0b16]/95 via-[#18102b]/85 to-[#0e0b16]/95"
        />

        <div className="relative z-10 space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className={`px-3 py-1 rounded-lg text-[10px] font-black uppercase tracking-widest ${callerRoleInfo.badgeClass}`}>
              {callerRoleInfo.label} Console
            </span>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-300 text-[11px] font-bold border border-emerald-500/35">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping"></span>
              <span>LIVE REAL-TIME SYNC</span>
            </span>
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-black text-white">
            soraka.tv Moderation & RBAC Control
          </h1>
          <p className="text-xs sm:text-sm text-[#c084fc]">
            {callerRoleInfo.label}: <span className="font-mono text-white">{user?.email}</span>
            <span className="mx-2 text-white/30">·</span>
            <span className="text-[#9BA1AE]">Live directory updating automatically every 3.5s</span>
          </p>
        </div>

        <div className="relative z-10 flex items-center gap-2.5 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => void fetchAdminState(false)}
            className="px-4 py-3 rounded-xl bg-[#161026] hover:bg-[#221938] text-xs font-bold text-[#e9d5ff] border border-[#a855f7]/35 flex items-center gap-1.5 transition-all shadow-[0_0_12px_rgba(168,85,247,0.2)]"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingState ? 'animate-spin' : ''}`} />
            <span>Sync Now</span>
          </button>
          <button
            type="button"
            onClick={onExitAdmin}
            className="px-5 py-3 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold text-white transition-all border border-white/20"
          >
            Exit Console
          </button>
        </div>
      </div>

      {toastMsg && (
        <div className="p-3.5 rounded-2xl bg-emerald-950/75 border border-emerald-500/50 text-emerald-200 text-xs sm:text-sm font-semibold flex items-center gap-2 animate-fade-in shadow-[0_0_24px_rgba(16,185,129,0.3)]">
          <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{toastMsg}</span>
        </div>
      )}

      {/* Admin Navigation Tabs */}
      <div className="flex items-center gap-2 border-b border-[#a855f7]/25 pb-4 overflow-x-auto no-scrollbar">
        {[
          { id: 'overview', label: 'Overview & Live KPIs', icon: Activity },
          { id: 'users', label: `Users (${managedUsers.length} total · ${onlineCount} online)`, icon: Users },
          { id: 'payments', label: `Payments (${pendingPayments.length} Pending)`, icon: CreditCard },
          ...(callerCanManageAds ? [{ id: 'ads', label: 'Ad Revenue & Tags', icon: BarChart3 }] : []),
          { id: 'system', label: 'Catalog & Live Rooms', icon: Server },
        ].map((tab) => {
          const isActive = activeTab === tab.id;
          const Icon = tab.icon;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id as any)}
              className={`px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold flex items-center gap-2 whitespace-nowrap transition-all ${
                isActive
                  ? 'bg-gradient-to-r from-[#d946ef] to-[#7c3aed] text-white shadow-[0_0_20px_rgba(168,85,247,0.4)]'
                  : 'bg-[#0e0b16] hover:bg-[#161026] text-[#9BA1AE] hover:text-white border border-white/[0.08]'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Overview Tab */}
      {activeTab === 'overview' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-2xl bg-[#0e0b16] border border-emerald-500/35 p-5 space-y-3 shadow-[0_0_20px_rgba(16,185,129,0.12)]">
              <div className="flex items-center justify-between text-[#9BA1AE]">
                <span className="text-xs font-bold text-emerald-300 flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping"></span>
                  Active / Online Now
                </span>
                <Radio className="w-4 h-4 text-emerald-400" />
              </div>
              <p className="text-2xl sm:text-3xl font-black text-white font-mono-nums">
                {onlineCount}
              </p>
              <p className="text-[11px] text-emerald-300 font-medium">
                Active in the last 5 minutes across Web & APK
              </p>
            </div>

            <div className="rounded-2xl bg-[#0e0b16] border border-[#a855f7]/25 p-5 space-y-3">
              <div className="flex items-center justify-between text-[#9BA1AE]">
                <span className="text-xs font-semibold">Tracked Accounts</span>
                <Users className="w-4 h-4 text-[#d946ef]" />
              </div>
              <p className="text-2xl sm:text-3xl font-black text-white font-mono-nums">
                {managedUsers.length}
              </p>
              <p className="text-[11px] text-[#c084fc] font-medium">
                {managedUsers.filter((u) => u.tier !== 'free').length} VIP/Legend ·{' '}
                {managedUsers.filter((u) => u.role && u.role !== 'member').length} Staff/Admins
              </p>
            </div>

            <div className="rounded-2xl bg-[#0e0b16] border border-[#a855f7]/25 p-5 space-y-3">
              <div className="flex items-center justify-between text-[#9BA1AE]">
                <span className="text-xs font-semibold">Pending Payments</span>
                <CreditCard className="w-4 h-4 text-amber-400" />
              </div>
              <p className="text-2xl sm:text-3xl font-black text-white font-mono-nums">
                {pendingPayments.length}
              </p>
              <p className="text-[11px] text-amber-300 font-medium">
                Awaiting TrxID approval before unlocking
              </p>
            </div>

            <div className="rounded-2xl bg-[#0e0b16] border border-[#a855f7]/25 p-5 space-y-3">
              <div className="flex items-center justify-between text-[#9BA1AE]">
                <span className="text-xs font-semibold">Live Streams & Cast</span>
                <Activity className="w-4 h-4 text-cyan-400" />
              </div>
              <p className="text-2xl sm:text-3xl font-black text-white font-mono-nums">
                {activeParties + activeCastSessions}
              </p>
              <p className="text-[11px] text-cyan-300 font-medium">
                {activeParties} Watch Parties · {activeCastSessions} Smart TV Cast
              </p>
            </div>
          </div>

          {pendingPayments.length > 0 && (
            <div className="rounded-2xl bg-[#0e0b16] border border-amber-500/35 p-5 sm:p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-base sm:text-lg font-bold text-white flex items-center gap-2">
                  <Crown className="w-4 h-4 text-amber-400" />
                  <span>Pending Payment Approvals</span>
                </h2>
                <button
                  type="button"
                  onClick={() => setActiveTab('payments')}
                  className="text-xs font-semibold text-[#c084fc] hover:text-white"
                >
                  View All History
                </button>
              </div>
              <div className="space-y-3">
                {pendingPayments.slice(0, 5).map((p) => (
                  <div
                    key={p.id}
                    className="p-4 rounded-xl bg-[#141022] border border-white/[0.08] flex flex-col md:flex-row md:items-center justify-between gap-3"
                  >
                    <div className="space-y-1 text-xs">
                      <p className="font-bold text-white">
                        {p.displayName} <span className="font-mono text-[#c084fc]">({p.email})</span>
                      </p>
                      <p className="text-[#CBD0DA]">
                        Requested:{' '}
                        <strong className="text-[#f0abfc]">
                          {p.requestedTier === 'ultimate' ? 'Otaku Legend' : 'Soraka VIP'}
                        </strong>{' '}
                        ({p.billingCycle}) · ৳{p.amountBdt} via {p.paymentMethod}
                      </p>
                      <p className="font-mono text-amber-300">
                        Sender: {p.senderNumber} · TrxID: {p.transactionId}
                      </p>
                    </div>
                    {callerCanReviewPayments && (
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          disabled={busyKey === `pay:${p.id}`}
                          onClick={() => void handleReviewPayment(p.id, 'approved')}
                          className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-bold text-white flex items-center gap-1.5"
                        >
                          <CheckCircle className="w-3.5 h-3.5" />
                          <span>Approve & Unlock</span>
                        </button>
                        <button
                          type="button"
                          disabled={busyKey === `pay:${p.id}`}
                          onClick={() => void handleReviewPayment(p.id, 'rejected')}
                          className="px-3.5 py-2 rounded-xl bg-red-600/25 hover:bg-red-600/45 border border-red-500/40 text-xs font-bold text-red-200 flex items-center gap-1.5"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          <span>Reject</span>
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* User Moderation, RBAC & Subscription Tier Manager */}
      {activeTab === 'users' && (
        <div className="space-y-6">
          {/* Quick Pre-configure User by Email (Super Admin & Admin only) */}
          {assignableRoles.length > 0 && (
            <form
              onSubmit={(e) => void handleAddOrUpdateUser(e)}
              className="rounded-2xl bg-[#0e0b16] border border-[#a855f7]/25 p-5 flex flex-col lg:flex-row items-stretch lg:items-end gap-3"
            >
              <div className="flex-1 space-y-1.5">
                <label className="text-xs font-bold text-[#CBD0DA] flex items-center gap-1.5">
                  <UserPlus className="w-3.5 h-3.5 text-[#d946ef]" />
                  <span>Add / Moderate User by Email</span>
                </label>
                <input
                  type="email"
                  required
                  value={newUserEmail}
                  onChange={(e) => setNewUserEmail(e.target.value)}
                  placeholder="user@example.com"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#050508] border border-white/10 focus:border-[#a855f7] text-xs text-white"
                />
              </div>
              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-[#CBD0DA]">Role / Permission</label>
                <select
                  aria-label="New user role"
                  value={newUserRole}
                  onChange={(e) => setNewUserRole(e.target.value as UserRole)}
                  className="w-full px-3 py-2.5 rounded-xl bg-[#050508] border border-white/10 text-xs text-white"
                >
                  {assignableRoles.map((r) => (
                    <option key={r} value={r}>
                      {ROLE_DEFINITIONS[r].label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-[#CBD0DA]">Access Status</label>
                <select
                  aria-label="New user access status"
                  value={newUserStatus}
                  onChange={(e) => setNewUserStatus(e.target.value as AccountStatus)}
                  className="w-full px-3 py-2.5 rounded-xl bg-[#050508] border border-white/10 text-xs text-white"
                >
                  <option value="whitelisted">Whitelisted</option>
                  <option value="active">Active</option>
                  <option value="blocked">Blocked</option>
                  <option value="banned">Banned</option>
                </select>
              </div>
              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-[#CBD0DA]">Subscription Plan</label>
                <select
                  aria-label="New user subscription plan"
                  value={newUserTier}
                  onChange={(e) => setNewUserTier(e.target.value as SubscriptionTier)}
                  className="w-full px-3 py-2.5 rounded-xl bg-[#050508] border border-white/10 text-xs text-white"
                >
                  <option value="free">Free Explorer</option>
                  <option value="vip">Soraka VIP</option>
                  <option value="ultimate">Otaku Legend</option>
                </select>
              </div>
              <button
                type="submit"
                className="soraka-btn-primary px-5 py-2.5 rounded-xl text-xs font-bold text-white min-h-[40px] shrink-0"
              >
                Apply Config
              </button>
            </form>
          )}

          <div className="rounded-2xl bg-[#0e0b16] border border-[#a855f7]/25 p-5 sm:p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-lg font-bold text-white flex items-center gap-2">
                  <Users className="w-5 h-5 text-[#d946ef]" />
                  <span>Real-Time User Directory & RBAC Control</span>
                </h2>
                <p className="text-xs text-[#9BA1AE]">
                  Live updates every 3.5s · {managedUsers.length} registered · {onlineCount} active viewers right now
                </p>
              </div>
              <div className="relative w-full sm:w-64">
                <Search className="w-3.5 h-3.5 text-[#9BA1AE] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                  placeholder="Search email, role, or status..."
                  className="w-full pl-9 pr-3 py-2 rounded-xl bg-[#050508] border border-white/10 text-xs text-white focus:outline-none focus:border-[#a855f7]"
                />
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs text-[#CBD0DA]">
                <thead className="border-b border-[#a855f7]/25 text-[#c084fc] uppercase tracking-wider">
                  <tr>
                    <th className="py-3 px-3">Account & Presence</th>
                    <th className="py-3 px-3">Assigned Role</th>
                    <th className="py-3 px-3">Status</th>
                    <th className="py-3 px-3">Subscription Plan</th>
                    <th className="py-3 px-3">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06]">
                  {filteredUsers.map((u) => {
                    const isRoot = isSuperAdminEmail(u.email);
                    const targetRole: UserRole = isRoot ? 'super_admin' : normalizeUserRole(u.role);
                    const busy = busyKey === `user:${u.email}`;
                    const roleInfo = ROLE_DEFINITIONS[targetRole];
                    const allowRoleEdit = !isRoot && canAssignRole(effectiveRole, targetRole, 'member');
                    const allowTierEdit = !isRoot && canChangeUserTier(effectiveRole, targetRole);
                    const allowStatusEdit = !isRoot && canChangeUserStatus(effectiveRole, targetRole);

                    return (
                      <tr key={u.email} className="hover:bg-white/[0.02]">
                        <td className="py-3.5 px-3">
                          <div className="space-y-1">
                            <div className="flex items-center gap-2">
                              <p className="font-bold text-white font-mono">{u.email}</p>
                              {u.isOnline ? (
                                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 text-[10px] font-bold">
                                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse"></span>
                                  Online
                                </span>
                              ) : (
                                <span className="text-[10px] text-white/40">
                                  {Math.max(1, Math.round((Date.now() - u.lastSeenMs) / 60000))}m ago
                                </span>
                              )}
                            </div>
                            <p className="text-[11px] text-[#9BA1AE]">{u.displayName}</p>
                          </div>
                        </td>

                        {/* Role selector & capabilities */}
                        <td className="py-3.5 px-3">
                          {isRoot ? (
                            <div className="space-y-0.5">
                              <span className={`inline-block px-2.5 py-1 rounded-lg text-[10px] font-black uppercase tracking-wider ${roleInfo.badgeClass}`}>
                                Super Admin (Root)
                              </span>
                              <p className="text-[10px] text-amber-300 font-medium">Protected Owner</p>
                            </div>
                          ) : allowRoleEdit ? (
                            <div className="space-y-1">
                              <select
                                aria-label={`Role for ${u.email}`}
                                disabled={busy}
                                value={targetRole}
                                onChange={(e) =>
                                  void handleModerateUser(u.email, {
                                    role: e.target.value as UserRole,
                                  })
                                }
                                className="px-2.5 py-1.5 rounded-lg bg-[#141022] border border-[#a855f7]/35 text-xs text-white"
                              >
                                {assignableRoles.map((r) => (
                                  <option key={r} value={r}>
                                    {ROLE_DEFINITIONS[r].label}
                                  </option>
                                ))}
                              </select>
                              <p className="text-[10px] text-[#9BA1AE] max-w-[200px] truncate" title={roleInfo.summary}>
                                {locale === 'bn' ? roleInfo.summaryBn : roleInfo.summary}
                              </p>
                            </div>
                          ) : (
                            <span className={`inline-block px-2.5 py-1 rounded-lg text-[10px] font-bold uppercase ${roleInfo.badgeClass}`}>
                              {roleInfo.label}
                            </span>
                          )}
                        </td>

                        {/* Access status */}
                        <td className="py-3.5 px-3">
                          <span
                            className={`px-2.5 py-1 rounded-full text-[11px] font-bold uppercase ${
                              u.status === 'whitelisted'
                                ? 'bg-emerald-500/20 text-emerald-300'
                                : u.status === 'active'
                                  ? 'bg-[#a855f7]/20 text-[#e9d5ff]'
                                  : u.status === 'blocked'
                                    ? 'bg-amber-500/20 text-amber-300'
                                    : 'bg-red-500/20 text-red-300'
                            }`}
                          >
                            {u.status}
                          </span>
                        </td>

                        {/* Subscription Tier selector */}
                        <td className="py-3.5 px-3">
                          {isRoot ? (
                            <span className="font-bold text-[#f0abfc]">Otaku Legend (Permanent)</span>
                          ) : allowTierEdit ? (
                            <select
                              aria-label={`Subscription tier for ${u.email}`}
                              disabled={busy}
                              value={u.tier}
                              onChange={(e) =>
                                void handleModerateUser(u.email, {
                                  tier: e.target.value as SubscriptionTier,
                                })
                              }
                              className="px-2.5 py-1.5 rounded-lg bg-[#141022] border border-[#a855f7]/35 text-xs text-white"
                            >
                              <option value="free">Free Explorer</option>
                              <option value="vip">Soraka VIP</option>
                              <option value="ultimate">Otaku Legend</option>
                            </select>
                          ) : (
                            <span className="font-semibold text-white uppercase">{u.tier}</span>
                          )}
                        </td>

                        {/* Actions */}
                        <td className="py-3.5 px-3">
                          {isRoot ? (
                            <span className="text-[11px] text-[#9BA1AE]">Owner</span>
                          ) : allowStatusEdit ? (
                            <div className="flex flex-wrap items-center gap-1.5">
                              {effectiveRole !== 'moderator' && (
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => void handleModerateUser(u.email, { status: 'whitelisted' })}
                                  className="px-2.5 py-1.5 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/40 text-emerald-300 border border-emerald-500/35 text-[11px] font-bold flex items-center gap-1 transition-all"
                                >
                                  <UserCheck className="w-3 h-3" />
                                  <span>Whitelist</span>
                                </button>
                              )}
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void handleModerateUser(u.email, { status: 'active' })}
                                className="px-2.5 py-1.5 rounded-lg bg-white/5 hover:bg-white/15 text-white border border-white/15 text-[11px] font-semibold transition-all"
                              >
                                Active
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void handleModerateUser(u.email, { status: 'blocked' })}
                                className="px-2.5 py-1.5 rounded-lg bg-amber-600/20 hover:bg-amber-600/40 text-amber-300 border border-amber-500/35 text-[11px] font-bold flex items-center gap-1 transition-all"
                              >
                                <UserX className="w-3 h-3" />
                                <span>Block</span>
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void handleModerateUser(u.email, { status: 'banned' })}
                                className="px-2.5 py-1.5 rounded-lg bg-red-600/25 hover:bg-red-600/45 text-red-300 border border-red-500/40 text-[11px] font-bold flex items-center gap-1 transition-all"
                              >
                                <Ban className="w-3 h-3" />
                                <span>Ban</span>
                              </button>
                            </div>
                          ) : (
                            <span className="text-[11px] text-[#9BA1AE]">Read-only</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Role Categories & Permissions Matrix */}
          <div className="rounded-2xl bg-[#0e0b16] border border-[#a855f7]/25 p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="font-display text-base sm:text-lg font-bold text-white flex items-center gap-2">
                  <Shield className="w-4 h-4 text-[#d946ef]" />
                  <span>
                    {locale === 'bn'
                      ? 'রোল ক্যাটাগরি ও ক্ষমতার নিয়মাবলি (RBAC Rules)'
                      : 'Role Categories & Permission Rules (RBAC)'}
                  </span>
                </h3>
                <p className="text-xs text-[#9BA1AE]">
                  {locale === 'bn'
                    ? 'প্রতিটি রোলের সদস্যরা ড্যাশবোর্ডে কী কী করতে পারবে তার তালিকা'
                    : 'Exact capabilities enforced server-side for every role category'}
                </p>
              </div>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
              {ALL_USER_ROLES.map((roleId) => {
                const def = ROLE_DEFINITIONS[roleId];
                const caps = locale === 'bn' ? def.capabilitiesBn : def.capabilities;
                return (
                  <div
                    key={roleId}
                    className="rounded-xl bg-[#141022] border border-white/[0.08] p-4 space-y-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className={`px-2.5 py-1 rounded-lg text-[10px] font-black uppercase tracking-wider ${def.badgeClass}`}>
                        {locale === 'bn' ? def.labelBn : def.label}
                      </span>
                      <span className="text-[10px] font-mono text-[#9BA1AE]">
                        {managedUsers.filter((u) => normalizeUserRole(u.role) === roleId).length} users
                      </span>
                    </div>
                    <p className="text-xs text-[#CBD0DA] font-medium">
                      {locale === 'bn' ? def.summaryBn : def.summary}
                    </p>
                    <ul className="space-y-1 text-[11px] text-[#9BA1AE]">
                      {caps.map((cap, idx) => (
                        <li key={idx} className="flex items-start gap-1.5">
                          <CheckCircle className="w-3 h-3 text-[#c084fc] shrink-0 mt-0.5" />
                          <span>{cap}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Payment Verifications Tab */}
      {activeTab === 'payments' && (
        <div className="rounded-2xl bg-[#0e0b16] border border-[#a855f7]/25 p-5 sm:p-6 space-y-4">
          <h2 className="font-display text-lg font-bold text-white">
            Subscription Payment Verifications (TrxID Queue)
          </h2>
          {payments.length === 0 ? (
            <p className="text-xs text-[#9BA1AE] py-6">
              No payment verification requests submitted yet. Paid memberships cannot unlock until verified here.
            </p>
          ) : (
            <div className="space-y-3">
              {payments.map((p) => (
                <div
                  key={p.id}
                  className="p-4 rounded-2xl bg-[#141022] border border-white/[0.08] flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                >
                  <div className="space-y-1 text-xs">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`px-2 py-0.5 rounded-md text-[10px] font-black uppercase ${
                          p.status === 'approved'
                            ? 'bg-emerald-500/20 text-emerald-300'
                            : p.status === 'rejected'
                              ? 'bg-red-500/20 text-red-300'
                              : 'bg-amber-500/25 text-amber-200'
                        }`}
                      >
                        {p.status}
                      </span>
                      <span className="font-bold text-white">{p.displayName}</span>
                      <span className="font-mono text-[#c084fc]">{p.email}</span>
                    </div>
                    <p className="text-[#CBD0DA]">
                      Plan: <strong>{p.requestedTier === 'ultimate' ? 'Otaku Legend' : 'Soraka VIP'}</strong> ({p.billingCycle}) · ৳{p.amountBdt} via {p.paymentMethod}
                    </p>
                    <p className="font-mono text-[#e9d5ff]">
                      Sender: {p.senderNumber} · TrxID: {p.transactionId}
                    </p>
                  </div>

                  {p.status === 'pending' && callerCanReviewPayments && (
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={busyKey === `pay:${p.id}`}
                        onClick={() => void handleReviewPayment(p.id, 'approved')}
                        className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-bold text-white flex items-center gap-1.5"
                      >
                        <CheckCircle className="w-3.5 h-3.5" />
                        <span>Approve</span>
                      </button>
                      <button
                        type="button"
                        disabled={busyKey === `pay:${p.id}`}
                        onClick={() => void handleReviewPayment(p.id, 'rejected')}
                        className="px-4 py-2 rounded-xl bg-red-600/25 hover:bg-red-600/45 border border-red-500/40 text-xs font-bold text-red-200 flex items-center gap-1.5"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        <span>Reject</span>
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Ad Revenue & Network Config Tab */}
      {activeTab === 'ads' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-2xl bg-[#0e0b16] border border-[#a855f7]/25 p-5 space-y-2">
              <span className="text-xs font-semibold text-[#9BA1AE]">Estimated Ad Revenue</span>
              <p className="text-2xl sm:text-3xl font-black text-emerald-400 font-mono-nums">
                ${computeAdRevenueEstimateUsd(adStats.totalCompletedViews, adConfigDraft.ecpmUsd).toFixed(2)}
              </p>
              <p className="text-[11px] text-[#9BA1AE]">
                Based on {adStats.totalCompletedViews} completed views @ ${adConfigDraft.ecpmUsd} eCPM
              </p>
            </div>
            <div className="rounded-2xl bg-[#0e0b16] border border-[#a855f7]/25 p-5 space-y-2">
              <span className="text-xs font-semibold text-[#9BA1AE]">Ad Impressions</span>
              <p className="text-2xl sm:text-3xl font-black text-white font-mono-nums">
                {adStats.totalImpressions}
              </p>
              <p className="text-[11px] text-[#c084fc]">Rewarded modal opens tracked</p>
            </div>
            <div className="rounded-2xl bg-[#0e0b16] border border-[#a855f7]/25 p-5 space-y-2">
              <span className="text-xs font-semibold text-[#9BA1AE]">Completed Ad Views</span>
              <p className="text-2xl sm:text-3xl font-black text-white font-mono-nums">
                {adStats.totalCompletedViews}
              </p>
              <p className="text-[11px] text-emerald-400">Verified full countdown finishes</p>
            </div>
            <div className="rounded-2xl bg-[#0e0b16] border border-[#a855f7]/25 p-5 space-y-2">
              <span className="text-xs font-semibold text-[#9BA1AE]">Themes & Items Unlocked</span>
              <p className="text-2xl sm:text-3xl font-black text-white font-mono-nums">
                {adStats.totalUnlocks}
              </p>
              <p className="text-[11px] text-[#c084fc]">UI packs, frames, effects & badges</p>
            </div>
          </div>

          <form
            onSubmit={handleSaveAdConfig}
            className="rounded-2xl bg-[#0e0b16] border border-[#a855f7]/25 p-5 sm:p-6 space-y-5"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-lg font-bold text-white">
                  Rewarded Ad Network & Google AdSense Tags
                </h2>
                <p className="text-xs text-[#9BA1AE]">
                  Connect your Google AdSense Publisher ID / Slot ID or Sponsor iframe URL to monetize all UI & profile unlocks.
                </p>
              </div>
              <button
                type="submit"
                disabled={busyKey === 'ad-config'}
                className="soraka-btn-primary px-5 py-2.5 text-xs font-bold flex items-center gap-2 self-start sm:self-auto"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{busyKey === 'ad-config' ? 'Saving...' : 'Save Ad Config'}</span>
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
              <label className="space-y-1.5">
                <span className="font-bold text-[#CBD0DA]">Google AdSense Publisher ID (ca-pub-...)</span>
                <input
                  type="text"
                  placeholder="ca-pub-0000000000000000"
                  value={adConfigDraft.adsensePublisherId}
                  onChange={(e) =>
                    setAdConfigDraft((p) => ({ ...p, adsensePublisherId: e.target.value }))
                  }
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#141022] border border-white/15 text-white font-mono"
                />
              </label>

              <label className="space-y-1.5">
                <span className="font-bold text-[#CBD0DA]">AdSense Ad Unit Slot ID</span>
                <input
                  type="text"
                  placeholder="1234567890"
                  value={adConfigDraft.adsenseSlotId}
                  onChange={(e) =>
                    setAdConfigDraft((p) => ({ ...p, adsenseSlotId: e.target.value }))
                  }
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#141022] border border-white/15 text-white font-mono"
                />
              </label>

              <label className="space-y-1.5 md:col-span-2">
                <span className="font-bold text-[#CBD0DA]">Direct / Sponsor Embed URL (optional if not using AdSense)</span>
                <input
                  type="url"
                  placeholder="https://..."
                  value={adConfigDraft.directAdUrl}
                  onChange={(e) =>
                    setAdConfigDraft((p) => ({ ...p, directAdUrl: e.target.value }))
                  }
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#141022] border border-white/15 text-white"
                />
              </label>

              <label className="space-y-1.5">
                <span className="font-bold text-[#CBD0DA]">Sponsor Banner Title</span>
                <input
                  type="text"
                  value={adConfigDraft.sponsorTitle}
                  onChange={(e) =>
                    setAdConfigDraft((p) => ({ ...p, sponsorTitle: e.target.value }))
                  }
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#141022] border border-white/15 text-white"
                />
              </label>

              <label className="space-y-1.5">
                <span className="font-bold text-[#CBD0DA]">Sponsor Link URL (optional)</span>
                <input
                  type="url"
                  placeholder="https://..."
                  value={adConfigDraft.sponsorCtaUrl}
                  onChange={(e) =>
                    setAdConfigDraft((p) => ({ ...p, sponsorCtaUrl: e.target.value }))
                  }
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#141022] border border-white/15 text-white"
                />
              </label>

              <label className="space-y-1.5">
                <span className="font-bold text-[#CBD0DA]">Reward Countdown (Seconds: 5-45)</span>
                <input
                  type="number"
                  min={5}
                  max={45}
                  value={adConfigDraft.countdownSeconds}
                  onChange={(e) =>
                    setAdConfigDraft((p) => ({
                      ...p,
                      countdownSeconds: Number(e.target.value) || 12,
                    }))
                  }
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#141022] border border-white/15 text-white font-mono-nums"
                />
              </label>

              <label className="space-y-1.5">
                <span className="font-bold text-[#CBD0DA]">Estimated eCPM Rate ($ USD per 1k views)</span>
                <input
                  type="number"
                  step="0.25"
                  min={0.1}
                  max={100}
                  value={adConfigDraft.ecpmUsd}
                  onChange={(e) =>
                    setAdConfigDraft((p) => ({
                      ...p,
                      ecpmUsd: Number(e.target.value) || 4.5,
                    }))
                  }
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#141022] border border-white/15 text-white font-mono-nums"
                />
              </label>
            </div>

            <div className="flex flex-wrap items-center gap-6 pt-2 text-xs">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={adConfigDraft.enabled}
                  onChange={(e) =>
                    setAdConfigDraft((p) => ({ ...p, enabled: e.target.checked }))
                  }
                  className="w-4 h-4 accent-[#a855f7]"
                />
                <span className="font-bold text-white">Require Rewarded Ad for Theme & Profile Unlocks</span>
              </label>

              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={adConfigDraft.vipSkipsAds}
                  onChange={(e) =>
                    setAdConfigDraft((p) => ({ ...p, vipSkipsAds: e.target.checked }))
                  }
                  className="w-4 h-4 accent-[#a855f7]"
                />
                <span className="font-bold text-white">Allow VIP / Legend Members to Skip Ads</span>
              </label>
            </div>
          </form>
        </div>
      )}

      {/* System & Catalog Tab */}
      {activeTab === 'system' && (
        <div className="rounded-2xl bg-[#0e0b16] border border-[#a855f7]/25 p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-lg font-bold text-white">
                Media Feed & Stream Security Health
              </h2>
              <p className="text-xs text-[#9BA1AE]">
                AniList, MangaDex, Komiku, and Sanka providers synchronized with strict ad-domain & iframe guards.
              </p>
            </div>
            <button
              type="button"
              disabled={busyKey === 'reindex'}
              onClick={() => void handleReindexCatalog()}
              className="soraka-btn-primary px-4 py-2.5 rounded-xl text-xs font-bold text-white flex items-center gap-1.5 self-start sm:self-auto"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${busyKey === 'reindex' ? 'animate-spin' : ''}`} />
              <span>Run Catalog Re-index</span>
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div className="p-4 rounded-xl bg-[#141022] border border-white/[0.06] flex items-center justify-between">
              <div>
                <p className="font-bold text-white flex items-center gap-1.5">
                  <Lock className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Silent /admin Route Guard</span>
                </p>
                <p className="text-[11px] text-[#9BA1AE]">Non-admin /admin requests silently return to /</p>
              </div>
              <span className="px-2 py-1 rounded bg-emerald-500/20 text-emerald-400 font-bold">Active</span>
            </div>
            <div className="p-4 rounded-xl bg-[#141022] border border-white/[0.06] flex items-center justify-between">
              <div>
                <p className="font-bold text-white flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Ad-Host & Sandbox Blocker</span>
                </p>
                <p className="text-[11px] text-[#9BA1AE]">1XBET / desustream / untrusted frames filtered</p>
              </div>
              <span className="px-2 py-1 rounded bg-emerald-500/20 text-emerald-400 font-bold">Enforced</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
