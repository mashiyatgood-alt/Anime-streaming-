import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown } from 'lucide-react';
import {
  computeDropdownPlacement,
  type DropdownPlacement,
} from '../utils/dropdownPosition';

export interface SmartDropdownOption<T extends string | number = string> {
  value: T;
  label: string;
}

interface SmartDropdownProps<T extends string | number = string> {
  value: T;
  options: Array<SmartDropdownOption<T>>;
  onChange: (value: T) => void;
  ariaLabel: string;
  id?: string;
  minMenuWidth?: number;
  className?: string;
  buttonClassName?: string;
  prefixLabel?: string;
}

export function SmartDropdown<T extends string | number = string>({
  value,
  options,
  onChange,
  ariaLabel,
  id,
  minMenuWidth = 190,
  className = '',
  buttonClassName = '',
  prefixLabel,
}: SmartDropdownProps<T>) {
  const [open, setOpen] = useState(false);
  const [placement, setPlacement] = useState<DropdownPlacement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const listboxId = useId();

  const selectedOption =
    options.find((opt) => opt.value === value) || options[0];

  const updatePlacement = useCallback(() => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const isInsideModal = Boolean(el.closest('[role="dialog"]'));
    const effectiveHeight =
      !isInsideModal && window.innerWidth < 768
        ? Math.max(320, window.innerHeight - 60)
        : window.innerHeight;
    setPlacement(
      computeDropdownPlacement({
        triggerRect: {
          left: rect.left,
          right: rect.right,
          top: rect.top,
          bottom: rect.bottom,
          width: rect.width,
          height: rect.height,
        },
        viewportWidth: window.innerWidth,
        viewportHeight: effectiveHeight,
        menuWidth: Math.max(rect.width, minMenuWidth),
        itemCount: options.length,
        estimatedItemHeight: 40,
        margin: 12,
      })
    );
  }, [minMenuWidth, options.length]);

  useEffect(() => {
    if (!open) return;
    updatePlacement();

    const onViewportChange = () => {
      const el = triggerRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      if (rect.bottom < 4 || rect.top > window.innerHeight - 4) {
        setOpen(false);
        return;
      }
      updatePlacement();
    };
    const onPointerDown = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (triggerRef.current?.contains(target)) return;
      if (menuRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };

    window.addEventListener('resize', onViewportChange);
    window.addEventListener('scroll', onViewportChange, true);
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('touchstart', onPointerDown, { passive: true });
    window.addEventListener('keydown', onKeyDown);

    return () => {
      window.removeEventListener('resize', onViewportChange);
      window.removeEventListener('scroll', onViewportChange, true);
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('touchstart', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, updatePlacement]);

  return (
    <div className={`relative inline-block max-w-full ${className}`}>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listboxId : undefined}
        onClick={() => setOpen((prev) => !prev)}
        className={`w-full min-w-0 flex items-center justify-between gap-2 px-3.5 py-2.5 text-xs sm:text-sm font-medium rounded-xl bg-[#120e1e] hover:bg-[#1a142c] text-[#F4F5F7] border transition-all min-h-[42px] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#a855f7] ${
          open
            ? 'border-[#a855f7] shadow-[0_0_20px_rgba(168,85,247,0.3)]'
            : 'border-white/[0.1] hover:border-[#a855f7]/45'
        } ${buttonClassName}`}
      >
        <span className="truncate text-left">
          {prefixLabel ? `${prefixLabel}: ` : ''}
          {selectedOption?.label ?? String(value)}
        </span>
        <ChevronDown
          className={`w-4 h-4 shrink-0 text-[#c084fc] transition-transform duration-200 ${
            open ? 'rotate-180' : ''
          }`}
          aria-hidden="true"
        />
      </button>

      {open &&
        placement &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={menuRef}
            id={listboxId}
            role="listbox"
            aria-label={ariaLabel}
            data-dropdown-direction={placement.direction}
            style={{
              position: 'fixed',
              left: `${placement.left}px`,
              top: placement.top !== undefined ? `${placement.top}px` : undefined,
              bottom: placement.bottom !== undefined ? `${placement.bottom}px` : undefined,
              width: `${placement.width}px`,
              maxHeight: `${placement.maxHeight}px`,
              zIndex: 9999,
            }}
            className="max-h-[min(70vh,500px)] overflow-y-auto overscroll-contain rounded-2xl bg-[#0e0b18]/98 backdrop-blur-2xl border border-[#a855f7]/35 shadow-[0_20px_50px_rgba(0,0,0,0.75)] p-1.5 animate-fade-in"
          >
            {options.map((opt) => {
              const isSelected = opt.value === value;
              return (
                <button
                  key={String(opt.value)}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  onClick={() => {
                    onChange(opt.value);
                    setOpen(false);
                  }}
                  className={`w-full text-left px-3 py-2.5 rounded-xl text-xs sm:text-sm flex items-center justify-between gap-2 transition-colors min-h-[38px] ${
                    isSelected
                      ? 'bg-gradient-to-r from-[#a855f7]/30 to-[#7c3aed]/30 text-white font-semibold border border-[#a855f7]/40'
                      : 'text-[#CBD0DA] hover:bg-white/[0.06] hover:text-white'
                  }`}
                >
                  <span className="truncate">{opt.label}</span>
                  {isSelected && (
                    <Check className="w-3.5 h-3.5 text-[#d946ef] shrink-0" aria-hidden="true" />
                  )}
                </button>
              );
            })}
          </div>,
          document.body
        )}
    </div>
  );
}
