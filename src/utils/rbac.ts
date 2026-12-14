import type { UserRole } from '../types/media';

export interface RoleDefinition {
  id: UserRole;
  label: string;
  labelBn: string;
  badgeClass: string;
  summary: string;
  summaryBn: string;
  capabilities: string[];
  capabilitiesBn: string[];
}

export const ALL_USER_ROLES: UserRole[] = [
  'super_admin',
  'admin',
  'moderator',
  'staff',
  'member',
];

export const ASSIGNABLE_ROLES: Exclude<UserRole, 'super_admin'>[] = [
  'admin',
  'moderator',
  'staff',
  'member',
];

export const ROLE_DEFINITIONS: Record<UserRole, RoleDefinition> = {
  super_admin: {
    id: 'super_admin',
    label: 'Super Admin',
    labelBn: 'সুপার অ্যাডমিন (মালিক)',
    badgeClass: 'bg-gradient-to-r from-amber-500 to-rose-500 text-white shadow-amber-500/25',
    summary: 'Root owner with unrestricted control over roles, plans, payments, ads & system.',
    summaryBn: 'সর্বোচ্চ ক্ষমতা: রোল, প্ল্যান, পেমেন্ট, অ্যাড ও সম্পূর্ণ সিস্টেম নিয়ন্ত্রণ।',
    capabilities: [
      'Assign or revoke Admin, Moderator, Staff, and Member roles',
      'Upgrade/downgrade any user plan (Free / VIP / Otaku Legend)',
      'Whitelist, block, or ban any non-owner account',
      'Approve or reject bKash/Nagad/Card payments',
      'Configure Ad Network, CPM & reward rules',
    ],
    capabilitiesBn: [
      'যেকোনো ইউজারকে Admin, Moderator, Staff বা Member বানানো ও পরিবর্তন',
      'যেকোনো ইউজারের প্ল্যান (Free / VIP / Legend) সরাসরি আপডেট',
      'Whitelist, Block ও Ban করার পূর্ণ ক্ষমতা',
      'পেমেন্ট ভেরিফিকেশন অনুমোদন ও বাতিল',
      'অ্যাড নেটওয়ার্ক ও সিস্টেম কনফিগারেশন',
    ],
  },
  admin: {
    id: 'admin',
    label: 'Admin',
    labelBn: 'অ্যাডমিন',
    badgeClass: 'bg-purple-600/30 text-purple-200 border border-purple-500/45',
    summary: 'Manages users, subscription plans, payments, and Moderator/Staff roles.',
    summaryBn: 'ইউজার প্ল্যান, পেমেন্ট অ্যাপ্রুভ এবং Moderator/Staff নিয়োগ করতে পারে।',
    capabilities: [
      'Change subscription plans (Free / VIP / Otaku Legend) for members & staff',
      'Promote/demote Moderator, Staff, and Member roles',
      'Whitelist, block, or ban regular accounts',
      'Approve or reject subscription payment requests',
      'Cannot alter Super Admin accounts or Ad Network settings',
    ],
    capabilitiesBn: [
      'ইউজারের প্ল্যান (Free / VIP / Legend) আপডেট করতে পারে',
      'Moderator, Staff ও Member রোল দিতে পারে',
      'সাধারণ ইউজার Whitelist, Block ও Ban করতে পারে',
      'পেমেন্ট রিকোয়েস্ট অ্যাপ্রুভ/রিজেক্ট করতে পারে',
      'Super Admin বা Ad Config পরিবর্তন করতে পারবে না',
    ],
  },
  moderator: {
    id: 'moderator',
    label: 'Moderator',
    labelBn: 'মডারেটর',
    badgeClass: 'bg-blue-600/30 text-blue-200 border border-blue-500/45',
    summary: 'Monitors live members and moderates abusive accounts (block/ban/unblock).',
    summaryBn: 'লাইভ ইউজার পর্যবেক্ষণ এবং নিয়ম ভঙ্গকারী মেম্বারদের Block/Ban করতে পারে।',
    capabilities: [
      'View live real-time user directory and active online count',
      'Block, ban, or reactivate regular Member accounts',
      'Add moderation notes on flagged members',
      'Cannot change subscription plans, assign roles, or approve payments',
    ],
    capabilitiesBn: [
      'রিয়েল-টাইম ইউজার লিস্ট ও অনলাইন সংখ্যা দেখতে পারে',
      'সাধারণ মেম্বারদের Block, Ban বা Active করতে পারে',
      'মডারেশন নোট যোগ করতে পারে',
      'প্ল্যান পরিবর্তন, রোল বদল বা পেমেন্ট অ্যাপ্রুভ করতে পারবে না',
    ],
  },
  staff: {
    id: 'staff',
    label: 'Staff',
    labelBn: 'স্টাফ',
    badgeClass: 'bg-emerald-600/30 text-emerald-200 border border-emerald-500/45',
    summary: 'Support & monitoring team with read-only visibility into users, payments & system.',
    summaryBn: 'সাপোর্ট ও মনিটরিং টিম — ইউজার, পেমেন্ট ও লাইভ স্ট্যাটাস দেখতে পারে (রিড-অনলি)।',
    capabilities: [
      'View real-time online users, plans, and directory',
      'Inspect payment queue & live Watch Party / Cast metrics',
      'Read-only console access (cannot ban, change plans, or modify roles)',
    ],
    capabilitiesBn: [
      'লাইভ অনলাইন ইউজার ও সাবস্ক্রিপশন স্ট্যাটাস দেখতে পারে',
      'পেমেন্ট কিউ এবং লাইভ রুম স্ট্যাটাস পর্যবেক্ষণ করতে পারে',
      'শুধুমাত্র দেখার অনুমতি (কোনো পরিবর্তন বা ব্যান করতে পারবে না)',
    ],
  },
  member: {
    id: 'member',
    label: 'Member',
    labelBn: 'মেম্বার (সাধারণ ইউজার)',
    badgeClass: 'bg-white/10 text-white/80 border border-white/15',
    summary: 'Standard anime & manga viewer account with zero admin console access.',
    summaryBn: 'সাধারণ ভিউয়ার অ্যাকাউন্ট — অ্যাডমিন ড্যাশবোর্ডে কোনো অ্যাক্সেস নেই।',
    capabilities: [
      'Browse worldwide anime & manga catalog according to subscription plan',
      'Create watchlists, bookmarks, Watch Parties & Smart TV Cast sessions',
      'Zero access to Admin Console or moderation tools',
    ],
    capabilitiesBn: [
      'সাবস্ক্রিপশন প্ল্যান অনুযায়ী অ্যানিমে ও মাঙ্গা দেখা ও পড়া',
      'ওয়াচলিস্ট, ওয়াচ পার্টি এবং টিভি কাস্ট ব্যবহার',
      'অ্যাডমিন প্যানেলে কোনো অ্যাক্সেস নেই',
    ],
  },
};

export function normalizeUserRole(raw: unknown): UserRole {
  if (
    raw === 'super_admin' ||
    raw === 'admin' ||
    raw === 'moderator' ||
    raw === 'staff' ||
    raw === 'member'
  ) {
    return raw;
  }
  return 'member';
}

export function hasConsoleAccess(role?: UserRole | null): boolean {
  return role === 'super_admin' || role === 'admin' || role === 'moderator' || role === 'staff';
}

export function canReviewPayments(callerRole: UserRole): boolean {
  return callerRole === 'super_admin' || callerRole === 'admin';
}

export function canManageAds(callerRole: UserRole): boolean {
  return callerRole === 'super_admin';
}

export function canChangeUserTier(callerRole: UserRole, targetRole: UserRole): boolean {
  if (targetRole === 'super_admin') return false;
  if (callerRole === 'super_admin') return true;
  if (callerRole === 'admin') {
    return targetRole !== 'admin';
  }
  return false;
}

export function canChangeUserStatus(callerRole: UserRole, targetRole: UserRole): boolean {
  if (targetRole === 'super_admin') return false;
  if (callerRole === 'super_admin') return true;
  if (callerRole === 'admin') {
    return targetRole !== 'admin';
  }
  if (callerRole === 'moderator') {
    return targetRole === 'member';
  }
  return false;
}

export function canAssignRole(
  callerRole: UserRole,
  targetRole: UserRole,
  nextRole: UserRole
): boolean {
  if (targetRole === 'super_admin' || nextRole === 'super_admin') return false;
  if (callerRole === 'super_admin') {
    return ASSIGNABLE_ROLES.includes(nextRole);
  }
  if (callerRole === 'admin') {
    if (targetRole === 'admin') return false;
    return nextRole === 'moderator' || nextRole === 'staff' || nextRole === 'member';
  }
  return false;
}

export function getAssignableRolesForCaller(callerRole: UserRole): Exclude<UserRole, 'super_admin'>[] {
  if (callerRole === 'super_admin') {
    return ['member', 'staff', 'moderator', 'admin'];
  }
  if (callerRole === 'admin') {
    return ['member', 'staff', 'moderator'];
  }
  return [];
}
