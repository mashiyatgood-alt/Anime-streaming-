import { useState } from 'react';
import {
  Check,
  KeyRound,
  Lock,
  Plus,
  ShieldCheck,
  Trash2,
  Unlock,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { PROFILE_AVATAR_OPTIONS } from '../data/profileCustomization';
import { useI18n } from '../context/I18nContext';
import { usePlatform } from '../context/PlatformContext';
import { normalizeProfilePin, type FamilyProfile } from '../utils/familyProfiles';

interface FamilyProfileModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function FamilyProfileModal({ isOpen, onClose }: FamilyProfileModalProps) {
  const { locale } = useI18n();
  const {
    familyProfiles,
    activeFamilyProfile,
    switchFamilyProfile,
    createFamilyProfile,
    removeFamilyProfile,
    updateFamilyProfilePin,
  } = usePlatform();

  const [pinChallengeTarget, setPinChallengeTarget] = useState<FamilyProfile | null>(null);
  const [pinEntry, setPinEntry] = useState('');
  const [pinError, setPinError] = useState<string | null>(null);

  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState('');
  const [newAvatar, setNewAvatar] = useState(PROFILE_AVATAR_OPTIONS[0].url);
  const [newKidsSafe, setNewKidsSafe] = useState(false);
  const [newPin, setNewPin] = useState('');

  const [editingPinForId, setEditingPinForId] = useState<string | null>(null);
  const [editPinValue, setEditPinValue] = useState('');

  if (!isOpen) return null;

  const handleSelectProfile = (prof: FamilyProfile) => {
    setPinError(null);
    if (prof.id === activeFamilyProfile?.id) {
      onClose();
      return;
    }
    if (prof.pinHash) {
      setPinChallengeTarget(prof);
      setPinEntry('');
      return;
    }
    const res = switchFamilyProfile(prof.id);
    if (res.ok) {
      onClose();
    } else {
      setPinError(res.error || 'Unable to switch profile.');
    }
  };

  const handlePinUnlockSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!pinChallengeTarget) return;
    const res = switchFamilyProfile(pinChallengeTarget.id, pinEntry);
    if (res.ok) {
      setPinChallengeTarget(null);
      setPinEntry('');
      setPinError(null);
      onClose();
    } else {
      setPinError(res.error || 'Incorrect 4-digit PIN.');
    }
  };

  const handleCreateProfile = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    createFamilyProfile({
      name: newName,
      avatarUrl: newAvatar,
      kidsSafe: newKidsSafe,
      pin: newPin,
    });
    setCreating(false);
    setNewName('');
    setNewPin('');
    setNewKidsSafe(false);
    onClose();
  };

  const handleSavePinForProfile = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingPinForId) return;
    const clean = normalizeProfilePin(editPinValue);
    updateFamilyProfilePin(editingPinForId, clean);
    setEditingPinForId(null);
    setEditPinValue('');
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="PIN-Locked Family Profiles"
      className="fixed inset-0 z-50 bg-[#050508]/90 backdrop-blur-xl flex items-start sm:items-center justify-center p-4 overflow-y-auto animate-fade-in"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl rounded-3xl bg-[#0e0b16] border border-[#a855f7]/45 p-6 shadow-[0_25px_90px_rgba(0,0,0,0.95)] space-y-5 my-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg bg-[#a855f7]/20 text-[#f0abfc] text-[10px] font-bold uppercase tracking-wider border border-[#a855f7]/35">
              <Users className="w-3 h-3" />
              <span>Family Profiles · PIN Protection</span>
            </span>
            <h2 className="font-display text-xl font-black text-white">
              {locale === 'bn' ? 'কে দেখছে? প্রোফাইল বেছে নিন' : 'Who’s Watching on soraka.tv?'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Family Profiles"
            className="p-2 rounded-xl bg-white/5 hover:bg-white/15 text-[#9BA1AE] hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* PIN Challenge View */}
        {pinChallengeTarget ? (
          <form
            onSubmit={handlePinUnlockSubmit}
            className="rounded-2xl bg-[#141022] border border-[#a855f7]/40 p-5 text-center space-y-4"
          >
            <div className="w-12 h-12 mx-auto rounded-2xl bg-[#a855f7]/20 border border-[#a855f7]/45 flex items-center justify-center text-[#d946ef]">
              <Lock className="w-5 h-5" />
            </div>
            <div className="space-y-1">
              <h3 className="text-base font-bold text-white">
                Enter 4-Digit PIN for {pinChallengeTarget.name}
              </h3>
              <p className="text-xs text-[#9BA1AE]">
                This profile is PIN-locked to keep watchlists and recommendations private.
              </p>
            </div>
            <input
              type="password"
              inputMode="numeric"
              maxLength={4}
              autoFocus
              value={pinEntry}
              onChange={(e) => setPinEntry(normalizeProfilePin(e.target.value))}
              placeholder="••••"
              aria-label="Enter 4-digit profile PIN"
              className="w-40 mx-auto text-center tracking-[0.6em] text-xl font-mono-nums px-4 py-2.5 rounded-xl bg-[#050508] border border-[#a855f7]/50 focus:border-[#d946ef] text-white focus:outline-none"
            />
            {pinError && (
              <p role="alert" className="text-xs font-semibold text-[#f0abfc]">
                {pinError}
              </p>
            )}
            <div className="flex items-center justify-center gap-2.5">
              <button
                type="submit"
                disabled={pinEntry.length !== 4}
                className="soraka-btn-primary px-5 py-2.5 rounded-xl text-xs font-bold text-white disabled:opacity-45 min-h-[40px]"
              >
                Unlock Profile
              </button>
              <button
                type="button"
                onClick={() => {
                  setPinChallengeTarget(null);
                  setPinError(null);
                }}
                className="px-4 py-2.5 rounded-xl bg-white/5 hover:bg-white/10 text-xs font-semibold text-[#CBD0DA] min-h-[40px]"
              >
                Back
              </button>
            </div>
          </form>
        ) : creating ? (
          <form onSubmit={handleCreateProfile} className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="fam-prof-name" className="text-xs font-semibold text-[#d8b4fe]">
                Profile Name
              </label>
              <input
                id="fam-prof-name"
                type="text"
                required
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="e.g. Rafi / Little Sister"
                maxLength={24}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#050508] border border-white/15 focus:border-[#a855f7] text-sm text-white placeholder-[#9BA1AE] focus:outline-none min-h-[42px]"
              />
            </div>

            <div className="space-y-1.5">
              <span className="text-xs font-semibold text-[#d8b4fe] block">Pick Avatar</span>
              <div className="grid grid-cols-5 gap-2">
                {PROFILE_AVATAR_OPTIONS.slice(0, 5).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setNewAvatar(opt.url)}
                    className={`p-1.5 rounded-xl border transition-all ${
                      newAvatar === opt.url
                        ? 'border-[#d946ef] bg-[#1e1435] ring-2 ring-[#a855f7]'
                        : 'border-white/10 bg-[#141022]'
                    }`}
                  >
                    <img
                      src={opt.url}
                      alt={opt.label}
                      className="w-11 h-11 mx-auto rounded-full object-cover"
                    />
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="flex items-center gap-2.5 p-3 rounded-xl bg-[#141022] border border-white/[0.08] cursor-pointer">
                <input
                  type="checkbox"
                  checked={newKidsSafe}
                  onChange={(e) => setNewKidsSafe(e.target.checked)}
                  className="accent-[#d946ef] w-4 h-4"
                />
                <div className="text-xs">
                  <p className="font-bold text-white flex items-center gap-1">
                    <ShieldCheck className="w-3.5 h-3.5 text-[#d946ef]" />
                    <span>Kids Safe Filter</span>
                  </p>
                  <p className="text-[10px] text-[#9BA1AE]">Hides Horror & Gore titles</p>
                </div>
              </label>

              <div className="space-y-1">
                <label htmlFor="fam-prof-pin" className="text-[11px] font-semibold text-[#9BA1AE]">
                  4-Digit PIN Lock (Optional)
                </label>
                <input
                  id="fam-prof-pin"
                  type="password"
                  inputMode="numeric"
                  maxLength={4}
                  value={newPin}
                  onChange={(e) => setNewPin(normalizeProfilePin(e.target.value))}
                  placeholder="Optional 4 digits"
                  className="w-full px-3 py-2 rounded-xl bg-[#050508] border border-white/15 focus:border-[#a855f7] text-xs font-mono-nums text-white placeholder-[#9BA1AE] focus:outline-none min-h-[40px]"
                />
              </div>
            </div>

            <div className="flex items-center gap-2.5 pt-1">
              <button
                type="submit"
                className="soraka-btn-primary flex-1 py-2.5 rounded-xl text-xs font-bold text-white flex items-center justify-center gap-1.5 min-h-[42px]"
              >
                <UserPlus className="w-4 h-4" />
                <span>Create & Switch</span>
              </button>
              <button
                type="button"
                onClick={() => setCreating(false)}
                className="px-4 py-2.5 rounded-xl bg-white/5 hover:bg-white/10 text-xs font-semibold text-[#CBD0DA] min-h-[42px]"
              >
                Cancel
              </button>
            </div>
          </form>
        ) : (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {familyProfiles.map((prof) => {
                const isActive = prof.id === activeFamilyProfile?.id;
                const isEditingPin = editingPinForId === prof.id;
                return (
                  <div
                    key={prof.id}
                    className={`rounded-2xl p-3.5 border transition-all space-y-2.5 ${
                      isActive
                        ? 'bg-[#1a112e] border-[#d946ef] ring-1 ring-[#a855f7]'
                        : 'bg-[#141022] border-white/[0.08] hover:border-[#a855f7]/45'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() => handleSelectProfile(prof)}
                        className="flex items-center gap-3 flex-1 min-w-0 text-left"
                      >
                        <div className="relative w-12 h-12 rounded-full overflow-hidden border-2 border-[#a855f7]/60 shrink-0 bg-[#050508]">
                          <img
                            src={prof.avatarUrl}
                            alt={prof.name}
                            className="w-full h-full object-cover"
                          />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <p className="text-sm font-bold text-white truncate">{prof.name}</p>
                            {isActive && <Check className="w-3.5 h-3.5 text-[#d946ef] shrink-0" />}
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                            {prof.kidsSafe && (
                              <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-[#a855f7]/20 text-[10px] font-bold text-[#f0abfc]">
                                <ShieldCheck className="w-2.5 h-2.5" />
                                Kids Safe
                              </span>
                            )}
                            {prof.pinHash ? (
                              <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-[#c084fc]">
                                <Lock className="w-2.5 h-2.5" /> PIN Locked
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-0.5 text-[10px] text-[#9BA1AE]">
                                <Unlock className="w-2.5 h-2.5" /> Open
                              </span>
                            )}
                          </div>
                        </div>
                      </button>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingPinForId(isEditingPin ? null : prof.id);
                            setEditPinValue('');
                          }}
                          title={prof.pinHash ? 'Change or Clear PIN' : 'Set 4-digit PIN'}
                          aria-label={`Set PIN for ${prof.name}`}
                          className="p-2 rounded-lg bg-white/5 hover:bg-white/10 text-[#c084fc]"
                        >
                          <KeyRound className="w-3.5 h-3.5" />
                        </button>
                        {!prof.isOwner && (
                          <button
                            type="button"
                            onClick={() => removeFamilyProfile(prof.id)}
                            aria-label={`Delete profile ${prof.name}`}
                            className="p-2 rounded-lg bg-white/5 hover:bg-white/10 text-[#9BA1AE] hover:text-white"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    {isEditingPin && (
                      <form onSubmit={handleSavePinForProfile} className="flex items-center gap-1.5 pt-1">
                        <input
                          type="password"
                          inputMode="numeric"
                          maxLength={4}
                          value={editPinValue}
                          onChange={(e) => setEditPinValue(normalizeProfilePin(e.target.value))}
                          placeholder="New 4-digit PIN (blank = remove)"
                          className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg bg-[#050508] border border-white/15 text-xs font-mono-nums text-white focus:outline-none"
                        />
                        <button
                          type="submit"
                          className="px-2.5 py-1.5 rounded-lg bg-[#7c3aed] text-[11px] font-bold text-white shrink-0"
                        >
                          Save
                        </button>
                      </form>
                    )}
                  </div>
                );
              })}
            </div>

            {familyProfiles.length < 6 && (
              <button
                type="button"
                onClick={() => setCreating(true)}
                className="w-full py-3 rounded-2xl border border-dashed border-[#a855f7]/45 bg-[#141022]/60 hover:bg-[#1a1330] text-xs font-bold text-[#e9d5ff] flex items-center justify-center gap-2 transition-colors min-h-[44px]"
              >
                <Plus className="w-4 h-4 text-[#d946ef]" />
                <span>{locale === 'bn' ? 'নতুন ফ্যামিলি প্রোফাইল তৈরি করুন' : 'Add Family / Kids Profile'}</span>
              </button>
            )}
          </>
        )}
      </div>
    </div>
  );
}
