import { useEffect, useRef } from 'react';
import { matchesShortcut, isUserTypingInEditable, type ShortcutKeyConfig } from '../lib/shortcuts';

export interface ShortcutDefinition extends ShortcutKeyConfig {
  allowInInputs?: boolean;
  preventDefault?: boolean;
  disabled?: boolean;
  handler: (event: KeyboardEvent) => void;
}

/**
 * Reusable hook to register and manage context-aware keyboard shortcuts.
 * - Supports Ctrl (Win/Linux) and Cmd (Mac) modifiers seamlessly.
 * - Protects editable inputs from single-key shortcuts while allowing command shortcuts (e.g. Ctrl+S).
 * - Avoids stale closures by using ref caching for handlers.
 * - Cleans up event listeners cleanly on unmount.
 */
export const useKeyboardShortcuts = (shortcuts: ShortcutDefinition[], enabled: boolean = true) => {
  const shortcutsRef = useRef<ShortcutDefinition[]>(shortcuts);
  shortcutsRef.current = shortcuts;

  useEffect(() => {
    if (!enabled) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      // Ignore if repeated key events (e.g. key holding)
      if (e.repeat && ['enter', 's'].includes(e.key.toLowerCase())) {
        e.preventDefault();
        return;
      }

      const activeShortcuts = shortcutsRef.current;
      const isTyping = isUserTypingInEditable(e.target);

      for (const shortcut of activeShortcuts) {
        if (shortcut.disabled) continue;

        // If user is typing in input/textarea/contenteditable and shortcut doesn't allow it, skip
        if (isTyping && !shortcut.allowInInputs) {
          continue;
        }

        if (matchesShortcut(e, shortcut)) {
          if (shortcut.preventDefault !== false) {
            e.preventDefault();
          }
          shortcut.handler(e);
          return;
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [enabled]);
};

