/**
 * Keyboard shortcut definitions, platform detection, and input guard utilities.
 */

export const isMacPlatform = (): boolean => {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return false;
  }
  // Check userAgentData or fallback to userAgent / platform
  const nav = navigator as any;
  if (nav.userAgentData?.platform) {
    return /mac/i.test(nav.userAgentData.platform);
  }
  const platform = nav.platform || nav.userAgent || '';
  return /Mac|iPod|iPhone|iPad/i.test(platform);
};

export const getModifierKeyLabel = (): 'Cmd' | 'Ctrl' => {
  return isMacPlatform() ? 'Cmd' : 'Ctrl';
};

export const getModifierSymbol = (): '⌘' | 'Ctrl' => {
  return isMacPlatform() ? '⌘' : 'Ctrl';
};

export interface ShortcutKeyConfig {
  key: string;
  ctrlOrCmd?: boolean;
  shift?: boolean;
  alt?: boolean;
  exact?: boolean;
}

export const formatShortcutKey = (config: ShortcutKeyConfig): string => {
  const isMac = isMacPlatform();
  const parts: string[] = [];

  if (config.ctrlOrCmd) {
    parts.push(isMac ? '⌘' : 'Ctrl');
  }
  if (config.alt) {
    parts.push(isMac ? '⌥' : 'Alt');
  }
  if (config.shift) {
    parts.push(isMac ? '⇧' : 'Shift');
  }

  // Key normalization for visual display
  let displayKey = config.key;
  if (displayKey.toLowerCase() === 'enter') {
    displayKey = isMac ? '↵' : 'Enter';
  } else if (displayKey.toLowerCase() === 'escape') {
    displayKey = 'Esc';
  } else if (displayKey.length === 1) {
    displayKey = displayKey.toUpperCase();
  }

  return isMac ? parts.join('') + displayKey : parts.concat(displayKey).join('+');
};

/**
 * Returns true if the user's active focus is currently inside an editable element
 * (input, textarea, select, or contenteditable editor).
 */
export const isUserTypingInEditable = (target: EventTarget | null): boolean => {
  if (!target || !(target instanceof HTMLElement)) {
    return false;
  }
  const tagName = target.tagName.toUpperCase();
  if (['INPUT', 'TEXTAREA', 'SELECT'].includes(tagName)) {
    return true;
  }
  if (target.isContentEditable || target.closest('[contenteditable="true"]')) {
    return true;
  }
  return false;
};

/**
 * Native shortcuts that must NEVER be hijacked or intercepted:
 * - Ctrl/Cmd + A (Select All)
 * - Ctrl/Cmd + C (Copy)
 * - Ctrl/Cmd + V (Paste)
 * - Ctrl/Cmd + X (Cut)
 * - Ctrl/Cmd + Z (Undo)
 * - Ctrl/Cmd + Shift + Z / Ctrl + Y (Redo)
 * - Ctrl/Cmd + Arrow keys
 */
export const isProtectedNativeShortcut = (e: KeyboardEvent): boolean => {
  const isMod = isMacPlatform() ? e.metaKey : e.ctrlKey;
  if (!isMod) return false;

  const key = e.key.toLowerCase();
  if (['a', 'c', 'v', 'x', 'z', 'y'].includes(key)) {
    return true;
  }
  if (['arrowleft', 'arrowright', 'arrowup', 'arrowdown'].includes(key)) {
    return true;
  }
  return false;
};

/**
 * Checks whether a given KeyboardEvent matches the shortcut definition.
 */
export const matchesShortcut = (
  e: KeyboardEvent,
  config: ShortcutKeyConfig
): boolean => {
  // Check protected native shortcut
  if (isProtectedNativeShortcut(e) && !['s', 'enter', 'p', 'k'].includes(config.key.toLowerCase())) {
    return false;
  }

  // Modifier checks
  const isMac = isMacPlatform();
  const expectedMod = !!config.ctrlOrCmd;
  const actualMod = isMac ? e.metaKey : e.ctrlKey;

  if (expectedMod !== actualMod) {
    return false;
  }

  // On Mac, make sure ctrlKey isn't pressed if we only expected metaKey, unless specified
  if (isMac && !config.ctrlOrCmd && e.ctrlKey) {
    return false;
  }

  const expectedShift = !!config.shift;
  if (expectedShift !== e.shiftKey) {
    return false;
  }

  const expectedAlt = !!config.alt;
  if (expectedAlt !== e.altKey) {
    return false;
  }

  // Key check
  const eventKey = e.key.toLowerCase();
  const targetKey = config.key.toLowerCase();

  return eventKey === targetKey;
};

