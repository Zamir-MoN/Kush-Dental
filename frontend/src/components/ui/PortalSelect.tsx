import React, { useState, useRef, useEffect } from 'react';
import { ChevronDown, Check } from 'lucide-react';

export interface PortalSelectOption {
  value: string;
  label: string;
}

interface PortalSelectProps {
  value: string;
  onChange: (value: string) => void;
  options: PortalSelectOption[];
  placeholder?: string;
  ariaLabel?: string;
  disabled?: boolean;
  className?: string;
}

/**
 * Custom neumorphic select dropdown matching the Kush Dental Staff Portal aesthetic,
 * replacing native OS-styled <select> menus.
 */
export const PortalSelect: React.FC<PortalSelectProps> = ({
  value,
  onChange,
  options,
  placeholder = 'Select...',
  ariaLabel,
  disabled = false,
  className = '',
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const selectedOption = options.find((opt) => opt.value === value);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  return (
    <div ref={containerRef} className={`relative w-full ${className}`}>
      <button
        type="button"
        disabled={disabled}
        aria-label={ariaLabel}
        aria-expanded={isOpen}
        aria-haspopup="listbox"
        onClick={() => !disabled && setIsOpen((prev) => !prev)}
        className={`w-full flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-[#FAF7F2] border text-sm font-medium text-left transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
          isOpen
            ? 'border-[#DCA51B] ring-2 ring-[#DCA51B]/25 text-slate-900 shadow-xs'
            : 'border-[#E2DACB] hover:border-[#DCA51B]/60 text-zinc-900 shadow-[0_1px_2px_rgba(0,0,0,0.04)]'
        }`}
      >
        <span className={`truncate ${selectedOption ? 'text-zinc-900' : 'text-zinc-400'}`}>
          {selectedOption ? selectedOption.label : placeholder}
        </span>
        <ChevronDown
          size={16}
          className={`text-zinc-500 shrink-0 transition-transform duration-200 ${
            isOpen ? 'rotate-180 text-[#8C6B14]' : ''
          }`}
        />
      </button>

      {isOpen && (
        <div
          role="listbox"
          className="absolute left-0 right-0 top-full mt-1.5 bg-[#FAF7F2] rounded-2xl shadow-[0_12px_32px_rgba(0,0,0,0.12),4px_4px_12px_#E5DFD3] border border-[#E8E2D5] p-1.5 z-50 max-h-60 overflow-y-auto custom-scrollbar flex flex-col gap-0.5"
        >
          {options.map((opt) => {
            const isSelected = opt.value === value;
            return (
              <button
                key={opt.value}
                type="button"
                role="option"
                aria-selected={isSelected}
                onClick={() => {
                  onChange(opt.value);
                  setIsOpen(false);
                }}
                className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-sm text-left transition-all cursor-pointer ${
                  isSelected
                    ? 'bg-[#FFF4BF] text-slate-950 font-bold shadow-[inset_1px_1px_2px_rgba(0,0,0,0.05)]'
                    : 'text-slate-700 hover:bg-white/90 hover:text-slate-950 font-medium'
                }`}
              >
                <span className="truncate">{opt.label}</span>
                {isSelected && <Check size={14} className="text-[#8C6B14] shrink-0" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
