import { renderHook } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { useKeyboardShortcuts, type ShortcutDefinition } from '../useKeyboardShortcuts';

describe('useKeyboardShortcuts Hook', () => {
  beforeEach(() => {
    Object.defineProperty(window, 'navigator', {
      value: { platform: 'Win32' },
      configurable: true
    });
  });

  it('triggers handler and prevents default for matching shortcut', () => {
    const handler = vi.fn();
    const shortcuts: ShortcutDefinition[] = [
      { key: 's', ctrlOrCmd: true, allowInInputs: true, handler }
    ];

    renderHook(() => useKeyboardShortcuts(shortcuts));

    const event = new KeyboardEvent('keydown', { key: 's', ctrlKey: true, cancelable: true });
    const preventDefaultSpy = vi.spyOn(event, 'preventDefault');

    window.dispatchEvent(event);

    expect(handler).toHaveBeenCalledTimes(1);
    expect(preventDefaultSpy).toHaveBeenCalled();
  });

  it('ignores shortcut when typing in input if allowInInputs is false', () => {
    const handler = vi.fn();
    const shortcuts: ShortcutDefinition[] = [
      { key: '/', allowInInputs: false, handler }
    ];

    renderHook(() => useKeyboardShortcuts(shortcuts));

    const input = document.createElement('input');
    document.body.appendChild(input);
    input.focus();

    const event = new KeyboardEvent('keydown', { key: '/', bubbles: true });
    Object.defineProperty(event, 'target', { value: input });

    window.dispatchEvent(event);

    expect(handler).not.toHaveBeenCalled();

    document.body.removeChild(input);
  });

  it('executes shortcut when typing in input if allowInInputs is true', () => {
    const handler = vi.fn();
    const shortcuts: ShortcutDefinition[] = [
      { key: 's', ctrlOrCmd: true, allowInInputs: true, handler }
    ];

    renderHook(() => useKeyboardShortcuts(shortcuts));

    const input = document.createElement('input');
    document.body.appendChild(input);
    input.focus();

    const event = new KeyboardEvent('keydown', { key: 's', ctrlKey: true, cancelable: true });
    Object.defineProperty(event, 'target', { value: input });

    window.dispatchEvent(event);

    expect(handler).toHaveBeenCalledTimes(1);

    document.body.removeChild(input);
  });

  it('cleans up event listeners when unmounted', () => {
    const handler = vi.fn();
    const shortcuts: ShortcutDefinition[] = [
      { key: 's', ctrlOrCmd: true, allowInInputs: true, handler }
    ];

    const { unmount } = renderHook(() => useKeyboardShortcuts(shortcuts));
    unmount();

    const event = new KeyboardEvent('keydown', { key: 's', ctrlKey: true });
    window.dispatchEvent(event);

    expect(handler).not.toHaveBeenCalled();
  });
});

