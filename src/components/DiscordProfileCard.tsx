import {
  Award,
  BookOpen,
  Compass,
  Crown,
  Flame,
  Gift,
  Palette,
  Radio,
  Sparkles,
  User,
} from 'lucide-react';
import {
  AVATAR_DECORATION_OPTIONS,
  PROFILE_BADGE_OPTIONS,
  type DiscordProfileConfig,
  type ProfileBadgeId,
} from '../data/customizationTemplates';
import { MediaPoster } from './MediaPoster';

interface DiscordProfileCardProps {
  displayName: string;
  usernameHandle?: string;
  avatarUrl?: string;
  bannerImageUrl?: string;
  discordProfile: DiscordProfileConfig;
  tierLabel?: string;
  compact?: boolean;
  onCustomizeClick?: () => void;
  onEditAvatarClick?: () => void;
  onEditBannerClick?: () => void;
  customizeLabel?: string;
}

const PRESENCE_DOT: Record<DiscordProfileConfig['presenceStatus'], { bg: string; label: string }> = {
  online: { bg: 'bg-emerald-500', label: 'Online' },
  idle: { bg: 'bg-amber-400', label: 'Idle' },
  dnd: { bg: 'bg-rose-500', label: 'Do Not Disturb' },
  invisible: { bg: 'bg-slate-500', label: 'Offline' },
};

function renderBadgeIcon(badgeId: ProfileBadgeId) {
  switch (badgeId) {
    case 'nitro-stylist':
      return <Palette className="w-3.5 h-3.5" />;
    case 'anime-sage':
      return <Flame className="w-3.5 h-3.5" />;
    case 'manga-archivist':
      return <BookOpen className="w-3.5 h-3.5" />;
    case 'watch-party-host':
      return <Radio className="w-3.5 h-3.5" />;
    case 'ad-patron':
      return <Gift className="w-3.5 h-3.5" />;
    case 'shadow-monarch-crest':
      return <Crown className="w-3.5 h-3.5" />;
    case 'sakura-bloom':
      return <Sparkles className="w-3.5 h-3.5" />;
    case 'early-supporter':
    default:
      return <Compass className="w-3.5 h-3.5" />;
  }
}

export function DiscordProfileCard({
  displayName,
  usernameHandle,
  avatarUrl,
  bannerImageUrl,
  discordProfile,
  tierLabel,
  compact = false,
  onCustomizeClick,
  onEditAvatarClick,
  onEditBannerClick,
  customizeLabel = 'Customize UI & Profile',
}: DiscordProfileCardProps) {
  const decoMeta = AVATAR_DECORATION_OPTIONS.find(
    (d) => d.id === discordProfile.avatarDecoration
  );
  const presence = PRESENCE_DOT[discordProfile.presenceStatus] || PRESENCE_DOT.online;

  return (
    <div
      style={{
        background: `linear-gradient(155deg, ${discordProfile.cardPrimaryColor} 0%, ${discordProfile.cardAccentColor} 100%)`,
      }}
      className="relative rounded-3xl overflow-hidden border border-white/15 shadow-[0_24px_60px_rgba(0,0,0,0.65)] text-white"
    >
      {/* Animated Discord Profile Effect Layer */}
      {discordProfile.profileEffect === 'sakura-petals' && (
        <div aria-hidden="true" className="absolute inset-0 pointer-events-none z-20 overflow-hidden">
          {[10, 28, 46, 65, 82].map((left, idx) => (
            <span
              key={left}
              style={{
                left: `${left}%`,
                animation: `sakuraFall ${4.5 + idx * 0.7}s linear ${idx * 0.5}s infinite`,
              }}
              className="absolute -top-4 w-3 h-2 rounded-full bg-pink-300/80 shadow-[0_0_8px_rgba(244,114,182,0.8)]"
            />
          ))}
        </div>
      )}

      {discordProfile.profileEffect === 'crimson-embers' && (
        <div aria-hidden="true" className="absolute inset-0 pointer-events-none z-20 overflow-hidden">
          {[14, 32, 52, 70, 88].map((left, idx) => (
            <span
              key={left}
              style={{
                left: `${left}%`,
                animation: `emberRise ${3.8 + idx * 0.6}s ease-in ${idx * 0.4}s infinite`,
              }}
              className="absolute bottom-0 w-2 h-2 rounded-full bg-orange-400 shadow-[0_0_10px_#ef4444]"
            />
          ))}
        </div>
      )}

      {discordProfile.profileEffect === 'cursed-sparks' && (
        <div
          aria-hidden="true"
          className="absolute inset-0 pointer-events-none z-20 opacity-45 bg-[radial-gradient(circle_at_25%_30%,rgba(99,102,241,0.35),transparent_45%),radial-gradient(circle_at_80%_75%,rgba(168,85,247,0.35),transparent_45%)] animate-shimmer"
        />
      )}

      {discordProfile.profileEffect === 'starlight-drift' && (
        <div
          aria-hidden="true"
          className="soraka-ambience-stars absolute inset-0 pointer-events-none z-20 opacity-55"
        />
      )}

      {discordProfile.profileEffect === 'cyber-scanlines' && (
        <div aria-hidden="true" className="absolute inset-0 pointer-events-none z-20 overflow-hidden">
          <div
            style={{ animation: 'scanlineSweep 3.8s linear infinite' }}
            className="h-12 w-full bg-gradient-to-b from-transparent via-cyan-400/20 to-transparent"
          />
        </div>
      )}

      {/* Profile Banner */}
      <div
        style={{
          background: `linear-gradient(120deg, ${discordProfile.bannerGradientFrom} 0%, ${discordProfile.bannerGradientTo} 100%)`,
        }}
        className={`relative w-full overflow-hidden ${compact ? 'h-24' : 'h-36 sm:h-48'}`}
      >
        {bannerImageUrl && (
          <MediaPoster
            src={bannerImageUrl}
            alt="Profile banner"
            title={displayName}
            className="w-full h-full object-cover opacity-70 mix-blend-luminosity"
          />
        )}
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/20 to-transparent"
        />
        {onEditBannerClick && !compact && (
          <button
            type="button"
            onClick={onEditBannerClick}
            className="absolute top-3 right-3 z-30 px-3 py-1.5 rounded-xl bg-black/65 hover:bg-black/85 border border-white/20 text-xs font-semibold text-white backdrop-blur-md transition-colors"
          >
            Edit Banner
          </button>
        )}
      </div>

      {/* Avatar Row + Presence + Custom Status Bubble */}
      <div className={`relative z-30 ${compact ? 'px-4 pb-4 -mt-10' : 'px-5 sm:px-7 pb-6 -mt-12 sm:-mt-14'} space-y-4`}>
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="flex items-end gap-4 min-w-0">
            <div className="relative shrink-0">
              <div className="discord-avatar-deco">
                {decoMeta && decoMeta.id !== 'none' && (
                  <span
                    aria-hidden="true"
                    style={{ background: decoMeta.previewRing }}
                    className="discord-avatar-deco-ring"
                  />
                )}
                <div
                  className={`relative rounded-full overflow-hidden bg-[#141022] border-4 border-[#0e0b16] flex items-center justify-center ${
                    compact ? 'w-16 h-16' : 'w-24 h-24 sm:w-28 sm:h-28'
                  }`}
                >
                  {avatarUrl ? (
                    <img
                      src={avatarUrl}
                      alt={displayName}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <User className="w-9 h-9 text-[#c084fc]" aria-hidden="true" />
                  )}
                </div>
              </div>
              <span
                title={presence.label}
                aria-label={presence.label}
                className={`absolute bottom-1 right-1 rounded-full border-2 border-[#0e0b16] ${presence.bg} ${
                  compact ? 'w-4 h-4' : 'w-5 h-5'
                }`}
              />
              {onEditAvatarClick && !compact && (
                <button
                  type="button"
                  onClick={onEditAvatarClick}
                  aria-label="Edit avatar image"
                  className="absolute -bottom-1 -left-1 px-2 py-1 rounded-lg bg-black/80 hover:bg-black border border-white/20 text-[10px] font-bold text-white"
                >
                  Avatar
                </button>
              )}
            </div>

            {discordProfile.statusText && (
              <div className="mb-1 px-3 py-1.5 rounded-2xl bg-black/55 border border-white/15 backdrop-blur-md text-xs text-white/95 max-w-[230px] truncate shadow-md">
                <span className="mr-1.5">{discordProfile.statusEmoji}</span>
                <span>{discordProfile.statusText}</span>
              </div>
            )}
          </div>

          {onCustomizeClick && (
            <button
              type="button"
              onClick={onCustomizeClick}
              className="soraka-btn-primary px-4 py-2.5 text-xs font-bold flex items-center gap-2 self-start sm:self-end shrink-0"
            >
              <Palette className="w-4 h-4" />
              <span>{customizeLabel}</span>
            </button>
          )}
        </div>

        {/* Inner Discord Bio & Badges Panel */}
        <div className="rounded-2xl bg-black/45 border border-white/10 backdrop-blur-md p-4 space-y-3">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0 space-y-0.5">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className={`font-display font-black text-white truncate ${compact ? 'text-base' : 'text-xl sm:text-2xl'}`}>
                  {displayName}
                </h2>
                {discordProfile.pronouns && (
                  <span className="text-xs text-white/60 font-medium">
                    · {discordProfile.pronouns}
                  </span>
                )}
              </div>
              <p className="text-xs text-white/70 truncate">
                {usernameHandle || '@soraka-viewer'}
                {tierLabel ? ` · ${tierLabel}` : ''}
              </p>
            </div>

            {/* Collectible Discord Badges */}
            {discordProfile.badges.length > 0 && (
              <div
                aria-label="Profile Badges"
                className="flex flex-wrap items-center gap-1.5 bg-black/40 border border-white/10 rounded-xl px-2.5 py-1.5"
              >
                {discordProfile.badges.map((badgeId) => {
                  const meta = PROFILE_BADGE_OPTIONS.find((b) => b.id === badgeId);
                  if (!meta) return null;
                  return (
                    <span
                      key={badgeId}
                      title={`${meta.name} — ${meta.description}`}
                      style={{ color: meta.accent }}
                      className="inline-flex items-center gap-1 text-[11px] font-bold px-1.5 py-0.5 rounded-md bg-white/[0.06]"
                    >
                      {renderBadgeIcon(badgeId)}
                      {!compact && <span className="text-white/90 text-[10px]">{meta.name}</span>}
                    </span>
                  );
                })}
                {discordProfile.badges.length === 0 && (
                  <Award className="w-3.5 h-3.5 text-white/40" />
                )}
              </div>
            )}
          </div>

          {discordProfile.bio && (
            <div className="pt-2 border-t border-white/10">
              <p className="text-[11px] font-bold uppercase tracking-wider text-white/55 mb-1">
                About Me
              </p>
              <p className="text-xs sm:text-sm text-white/85 leading-relaxed">
                {discordProfile.bio}
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
