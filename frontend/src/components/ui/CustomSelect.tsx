import React, { useState, useRef, useEffect } from 'react';
import { ChevronDown, Check } from 'lucide-react';

export interface DropdownOption {
  value: string;
  label: string;
  disabled?: boolean;
}

interface CustomSelectProps {
  id?: string;
  name?: string;
  value: string;
  onChange: (value: string) => void;
  options: DropdownOption[];
  placeholder?: string;
  className?: string;
  disabled?: boolean;
  ariaLabel?: string;
  dataTestId?: string;
}

export const CustomSelect: React.FC<CustomSelectProps> = ({
  id,
  name,
  value,
  onChange,
  options,
  placeholder = 'Select...',
  className = '',
  disabled = false,
  ariaLabel,
  dataTestId,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const optionsListRef = useRef<HTMLDivElement>(null);

  const selectedOption = options.find((opt) => opt.value === value);

  const getEnabledOptionButtons = (): HTMLButtonElement[] => {
    if (!optionsListRef.current) return [];
    return Array.from(
      optionsListRef.current.querySelectorAll<HTMLButtonElement>('button:not([disabled])')
    );
  };

  const handleTriggerKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (disabled) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      setIsOpen(true);
      setTimeout(() => {
        const buttons = getEnabledOptionButtons();
        if (buttons.length === 0) return;
        const selectedBtn = optionsListRef.current?.querySelector<HTMLButtonElement>('[data-selected="true"]:not([disabled])');
        (selectedBtn || buttons[0])?.focus();
      }, 30);
    }
  };

  const handleOptionsKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const buttons = getEnabledOptionButtons();
    if (buttons.length === 0) return;

    const currentIndex = buttons.indexOf(document.activeElement as HTMLButtonElement);

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      const nextIndex = currentIndex === -1 ? 0 : (currentIndex + 1) % buttons.length;
      buttons[nextIndex]?.focus();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      const nextIndex = currentIndex === -1 ? buttons.length - 1 : (currentIndex - 1 + buttons.length) % buttons.length;
      buttons[nextIndex]?.focus();
    } else if (e.key === 'Home') {
      e.preventDefault();
      buttons[0]?.focus();
    } else if (e.key === 'End') {
      e.preventDefault();
      buttons[buttons.length - 1]?.focus();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      setIsOpen(false);
      triggerRef.current?.focus();
    } else if (e.key === 'Tab') {
      setIsOpen(false);
    }
  };

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsOpen(false);
        triggerRef.current?.focus();
      }
    };

    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
      document.addEventListener('keydown', handleKeyDown);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  return (
    <div ref={dropdownRef} className={`relative inline-block ${className}`}>
      {/* Hidden real select input so automated testing and screen readers can interact cleanly */}
      <select
        id={id}
        name={name || id}
        data-testid={dataTestId || id}
        aria-label={ariaLabel}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        disabled={disabled}
        className="sr-only"
        tabIndex={-1}
      >
        {options.map((opt) => (
          <option key={opt.value} value={opt.value} disabled={opt.disabled}>
            {opt.label}
          </option>
        ))}
      </select>

      {/* Trigger Button styled in Clinical Luxury Warm Ivory Theme */}
      <button
        ref={triggerRef}
        type="button"
        id={id ? `${id}-button` : undefined}
        data-testid={dataTestId ? `${dataTestId}-button` : (id ? `${id}-button` : undefined)}
        disabled={disabled}
        onClick={() => setIsOpen((prev) => !prev)}
        onKeyDown={handleTriggerKeyDown}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        className={`w-full flex items-center justify-between gap-2.5 px-3.5 py-2.5 bg-white border border-[#E2DACB] rounded-xl text-xs sm:text-sm font-medium text-zinc-900 shadow-2xs hover:border-[#DCA51B] transition-all cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#DCA51B]/40 disabled:opacity-50 disabled:cursor-not-allowed ${
          isOpen ? 'ring-2 ring-[#DCA51B]/40 border-[#DCA51B]' : ''
        }`}
      >
        <span className="truncate">{selectedOption ? selectedOption.label : placeholder}</span>
        <ChevronDown
          size={16}
          className={`shrink-0 text-zinc-500 transition-transform duration-200 ${isOpen ? 'rotate-180 text-[#DCA51B]' : ''}`}
        />
      </button>

      {/* Styled Dropdown Menu matching Clinical Luxury Palette */}
      {isOpen && (
        <div 
          ref={optionsListRef}
          role="listbox"
          aria-label={ariaLabel || placeholder}
          onKeyDown={handleOptionsKeyDown}
          className="absolute z-50 left-0 right-0 mt-1.5 min-w-[160px] bg-[#FAF7F2] border border-[#E8E2D5] rounded-2xl shadow-[0_12px_28px_rgba(20,21,24,0.12)] p-1.5 overflow-hidden animate-in fade-in zoom-in-95 duration-150"
        >
          <div
            data-lenis-prevent="true"
            className="max-h-56 overflow-y-auto pr-1 custom-scrollbar space-y-1 overscroll-contain"
          >
            {options.map((option) => {
              const isSelected = option.value === value;
              const isOptDisabled = !!option.disabled;
              return (
                <button
                  key={option.value}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  data-selected={isSelected ? 'true' : 'false'}
                  tabIndex={-1}
                  disabled={isOptDisabled}
                  onClick={() => {
                    if (isOptDisabled) return;
                    onChange(option.value);
                    setIsOpen(false);
                    triggerRef.current?.focus();
                  }}
                  className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs sm:text-sm transition-all text-left focus:outline-none focus:ring-2 focus:ring-[#DCA51B] ${
                    isOptDisabled
                      ? 'opacity-40 cursor-not-allowed text-zinc-400'
                      : isSelected
                      ? 'bg-[#FAF0D7] text-[#8C6B14] font-bold shadow-2xs cursor-pointer'
                      : 'text-zinc-700 hover:bg-[#F2ECE1] hover:text-zinc-900 font-medium cursor-pointer'
                  }`}
                >
                  <span className="truncate">{option.label}</span>
                  {isSelected && <Check size={15} className="text-[#DCA51B] shrink-0 ml-2" />}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};

