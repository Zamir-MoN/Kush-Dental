import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  isMacPlatform,
  getModifierKeyLabel,
  getModifierSymbol,
  formatShortcutKey,
  isUserTypingInEditable,
  isProtectedNativeShortcut,
  matchesShortcut
} from '../shortcuts';

describe('Keyboard Shortcuts Utilities', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('Platform Detection', () => {
    it('detects Mac platform correctly', () => {
      Object.defineProperty(window, 'navigator', {
        value: { platform: 'MacIntel', userAgent: 'Macintosh; Intel Mac OS X 10_15_7' },
        configurable: true
      });
      expect(isMacPlatform()).toBe(true);
      expect(getModifierKeyLabel()).toBe('Cmd');
      expect(getModifierSymbol()).toBe('⌘');
    });

    it('detects Windows/Linux platform correctly', () => {
      Object.defineProperty(window, 'navigator', {
        value: { platform: 'Win32', userAgent: 'Windows NT 10.0; Win64; x64' },
        configurable: true
      });
      expect(isMacPlatform()).toBe(false);
      expect(getModifierKeyLabel()).toBe('Ctrl');
      expect(getModifierSymbol()).toBe('Ctrl');
    });
  });

  describe('formatShortcutKey', () => {
    it('formats shortcuts cleanly for Windows/Linux', () => {
      Object.defineProperty(window, 'navigator', {
        value: { platform: 'Win32' },
        configurable: true
      });
      expect(formatShortcutKey({ key: 's', ctrlOrCmd: true })).toBe('Ctrl+S');
      expect(formatShortcutKey({ key: 'Enter', ctrlOrCmd: true })).toBe('Ctrl+Enter');
      expect(formatShortcutKey({ key: 'p', ctrlOrCmd: true, shift: true })).toBe('Ctrl+Shift+P');
      expect(formatShortcutKey({ key: 'Escape' })).toBe('Esc');
      expect(formatShortcutKey({ key: '/' })).toBe('/');
    });

    it('formats shortcuts cleanly for macOS', () => {
      Object.defineProperty(window, 'navigator', {
        value: { platform: 'MacIntel' },
        configurable: true
      });
      expect(formatShortcutKey({ key: 's', ctrlOrCmd: true })).toBe('⌘S');
      expect(formatShortcutKey({ key: 'Enter', ctrlOrCmd: true })).toBe('⌘↵');
      expect(formatShortcutKey({ key: 'p', ctrlOrCmd: true, shift: true })).toBe('⌘⇧P');
    });
  });

  describe('isUserTypingInEditable', () => {
    it('returns true for input elements', () => {
      const input = document.createElement('input');
      expect(isUserTypingInEditable(input)).toBe(true);
    });

    it('returns true for textarea elements', () => {
      const textarea = document.createElement('textarea');
      expect(isUserTypingInEditable(textarea)).toBe(true);
    });

    it('returns true for select elements', () => {
      const select = document.createElement('select');
      expect(isUserTypingInEditable(select)).toBe(true);
    });

    it('returns true for contenteditable elements or elements inside them', () => {
      const parent = document.createElement('div');
      parent.setAttribute('contenteditable', 'true');
      const child = document.createElement('p');
      parent.appendChild(child);
      document.body.appendChild(parent);

      expect(isUserTypingInEditable(parent)).toBe(true);
      expect(isUserTypingInEditable(child)).toBe(true);

      document.body.removeChild(parent);
    });

    it('returns false for regular div or body elements', () => {
      const div = document.createElement('div');
      expect(isUserTypingInEditable(div)).toBe(false);
      expect(isUserTypingInEditable(null)).toBe(false);
    });
  });

  describe('isProtectedNativeShortcut', () => {
    it('protects Ctrl/Cmd + A, C, V, X, Z, Y, Arrows', () => {
      Object.defineProperty(window, 'navigator', {
        value: { platform: 'Win32' },
        configurable: true
      });

      const copyEvent = new KeyboardEvent('keydown', { key: 'c', ctrlKey: true });
      expect(isProtectedNativeShortcut(copyEvent)).toBe(true);

      const pasteEvent = new KeyboardEvent('keydown', { key: 'v', ctrlKey: true });
      expect(isProtectedNativeShortcut(pasteEvent)).toBe(true);

      const selectAllEvent = new KeyboardEvent('keydown', { key: 'a', ctrlKey: true });
      expect(isProtectedNativeShortcut(selectAllEvent)).toBe(true);

      const undoEvent = new KeyboardEvent('keydown', { key: 'z', ctrlKey: true });
      expect(isProtectedNativeShortcut(undoEvent)).toBe(true);

      const arrowEvent = new KeyboardEvent('keydown', { key: 'ArrowLeft', ctrlKey: true });
      expect(isProtectedNativeShortcut(arrowEvent)).toBe(true);
    });

    it('does not protect non-modifier keys or unprotected shortcuts', () => {
      const plainC = new KeyboardEvent('keydown', { key: 'c' });
      expect(isProtectedNativeShortcut(plainC)).toBe(false);
    });
  });

  describe('matchesShortcut', () => {
    it('matches Ctrl+S on Windows', () => {
      Object.defineProperty(window, 'navigator', {
        value: { platform: 'Win32' },
        configurable: true
      });
      const event = new KeyboardEvent('keydown', { key: 's', ctrlKey: true });
      expect(matchesShortcut(event, { key: 's', ctrlOrCmd: true })).toBe(true);
    });

    it('matches Cmd+S on Mac and rejects Ctrl+S', () => {
      Object.defineProperty(window, 'navigator', {
        value: { platform: 'MacIntel' },
        configurable: true
      });
      const macCmdEvent = new KeyboardEvent('keydown', { key: 's', metaKey: true });
      expect(matchesShortcut(macCmdEvent, { key: 's', ctrlOrCmd: true })).toBe(true);

      const winCtrlEvent = new KeyboardEvent('keydown', { key: 's', ctrlKey: true });
      expect(matchesShortcut(winCtrlEvent, { key: 's', ctrlOrCmd: true })).toBe(false);
    });

    it('matches Ctrl+Shift+P', () => {
      Object.defineProperty(window, 'navigator', {
        value: { platform: 'Win32' },
        configurable: true
      });
      const event = new KeyboardEvent('keydown', { key: 'p', ctrlKey: true, shiftKey: true });
      expect(matchesShortcut(event, { key: 'p', ctrlOrCmd: true, shift: true })).toBe(true);

      // Without shift, does not match
      const noShift = new KeyboardEvent('keydown', { key: 'p', ctrlKey: true, shiftKey: false });
      expect(matchesShortcut(noShift, { key: 'p', ctrlOrCmd: true, shift: true })).toBe(false);
    });
  });
});

