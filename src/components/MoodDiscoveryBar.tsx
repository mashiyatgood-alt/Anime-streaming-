import { memo } from 'react';
import {
  Flame,
  Heart,
  Moon,
  Sparkles,
  Swords,
  Brain,
  Coffee,
} from 'lucide-react';

interface MoodOption {
  id: string;
  genre: string;
  label: string;
  labelBn: string;
  hint: string;
  hintBn: string;
  accent: string;
  icon: typeof Flame;
}

const MOOD_OPTIONS: MoodOption[] = [
  {
    id: 'hype',
    genre: 'Action',
    label: 'Adrenaline Rush',
    labelBn: 'অ্যাকশন রাশ',
    hint: 'High-stakes battles',
    hintBn: 'রোমাঞ্চকর ফাইট',
    accent: 'from-rose-500/25 to-orange-500/15',
    icon: Flame,
  },
  {
    id: 'mystery',
    genre: 'Mystery',
    label: 'Late-Night Mystery',
    labelBn: 'গভীর রাতের রহস্য',
    hint: 'Plot twists & tension',
    hintBn: 'সাসপেন্স ও টুইস্ট',
    accent: 'from-indigo-500/25 to-purple-500/15',
    icon: Moon,
  },
  {
    id: 'fantasy',
    genre: 'Fantasy',
    label: 'Epic Realms',
    labelBn: 'ফ্যান্টাসি জগত',
    hint: 'Magic & grand quests',
    hintBn: 'জাদু ও অ্যাডভেঞ্চার',
    accent: 'from-fuchsia-500/25 to-violet-500/15',
    icon: Swords,
  },
  {
    id: 'mind',
    genre: 'Sci-Fi',
    label: 'Mind-Bending',
    labelBn: 'সাই-ফাই থ্রিল',
    hint: 'Future worlds & tech',
    hintBn: 'ভবিষ্যৎ ও প্রযুক্তি',
    accent: 'from-cyan-500/25 to-blue-500/15',
    icon: Brain,
  },
  {
    id: 'romance',
    genre: 'Romance',
    label: 'Heartfelt Feels',
    labelBn: 'রোমান্টিক মুড',
    hint: 'Warm chemistry',
    hintBn: 'মিষ্টি ভালোবাসা',
    accent: 'from-pink-500/25 to-rose-500/15',
    icon: Heart,
  },
  {
    id: 'cozy',
    genre: 'Slice of Life',
    label: 'Chill & Cozy',
    labelBn: 'শান্ত ও রিলাক্স',
    hint: 'Easy weekend comfort',
    hintBn: 'হালকা-ফুলকা গল্প',
    accent: 'from-emerald-500/25 to-teal-500/15',
    icon: Coffee,
  },
];

interface MoodDiscoveryBarProps {
  selectedGenre: string;
  locale: 'en' | 'bn';
  onSelectGenre: (genre: string) => void;
}

export const MoodDiscoveryBar = memo(function MoodDiscoveryBar({
  selectedGenre,
  locale,
  onSelectGenre,
}: MoodDiscoveryBarProps) {
  const isBn = locale === 'bn';

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Sparkles className="w-3.5 h-3.5 text-[var(--soraka-accent-2)]" aria-hidden="true" />
          <span className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#CBD0DA]">
            {isBn ? 'আপনার মুড অনুযায়ী বেছে নিন' : 'Pick Your Vibe Tonight'}
          </span>
        </div>
        {selectedGenre !== 'All' && (
          <button
            type="button"
            onClick={() => onSelectGenre('All')}
            className="text-xs font-semibold text-[var(--soraka-accent-2)] hover:text-white transition-colors"
          >
            {isBn ? 'রিসেট করুন' : 'Clear Filter'}
          </button>
        )}
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
        {MOOD_OPTIONS.map((mood) => {
          const Icon = mood.icon;
          const active = selectedGenre.toLowerCase() === mood.genre.toLowerCase();
          return (
            <button
              key={mood.id}
              type="button"
              aria-pressed={active}
              onClick={() => onSelectGenre(active ? 'All' : mood.genre)}
              className={`group relative overflow-hidden rounded-2xl p-3 text-left transition-all duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] active:scale-[0.97] ${
                active
                  ? 'ring-2 ring-[var(--soraka-accent-2)] bg-gradient-to-br ' + mood.accent + ' shadow-[0_12px_28px_rgba(var(--soraka-accent-rgb),0.28)]'
                  : 'bg-white/[0.03] hover:bg-white/[0.065] ring-1 ring-white/[0.07] hover:ring-[var(--soraka-accent)]/40'
              }`}
            >
              <div
                aria-hidden="true"
                className={`absolute inset-0 bg-gradient-to-br ${mood.accent} opacity-0 group-hover:opacity-100 transition-opacity duration-300`}
              />
              <div className="relative z-10 flex items-center gap-2.5">
                <span
                  className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 transition-transform duration-300 group-hover:scale-110 ${
                    active
                      ? 'bg-white/20 text-white'
                      : 'bg-white/[0.06] text-[var(--soraka-accent-2)]'
                  }`}
                >
                  <Icon className="w-4 h-4" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <span className="block text-xs font-bold text-white truncate">
                    {isBn ? mood.labelBn : mood.label}
                  </span>
                  <span className="block text-[10px] text-[#A6ACBA] truncate">
                    {isBn ? mood.hintBn : mood.hint}
                  </span>
                </div>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
});
