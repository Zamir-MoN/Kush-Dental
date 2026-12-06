import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { render, screen, act, fireEvent } from '@testing-library/react';
import { useTurnstileVisibility } from '../useTurnstileVisibility';

const HookHarness = ({
  ancestorOpacity = '1',
  ancestorFilter = 'none',
}: {
  ancestorOpacity?: string;
  ancestorFilter?: string;
}) => {
  const { sectionRef, turnstileReady, triggerTurnstile } = useTurnstileVisibility();
  return (
    <div data-testid="ancestor" style={{ opacity: ancestorOpacity, filter: ancestorFilter }}>
      <div
        ref={sectionRef}
        data-testid="turnstile-container"
        onFocusCapture={triggerTurnstile}
        onPointerDownCapture={triggerTurnstile}
      >
        <input aria-label="Consent Checkbox" type="checkbox" />
        <span data-testid="ready-state">{turnstileReady ? 'ready' : 'deferred'}</span>
      </div>
    </div>
  );
};

describe('useTurnstileVisibility', () => {
  const originalInnerHeight = window.innerHeight;
  let ioCallback: IntersectionObserverCallback | null = null;
  const mockObserve = vi.fn();
  const mockDisconnect = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    ioCallback = null;
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 900 });

    class MockIO {
      constructor(cb: IntersectionObserverCallback) {
        ioCallback = cb;
      }
      observe = mockObserve;
      disconnect = mockDisconnect;
      unobserve = vi.fn();
      takeRecords = () => [];
    }
    vi.stubGlobal('IntersectionObserver', MockIO);
  });

  afterEach(() => {
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: originalInnerHeight });
    vi.restoreAllMocks();
  });

  it('defers Turnstile until container enters viewport proximity when layout places it off-screen', () => {
    const rectSpy = vi
      .spyOn(HTMLElement.prototype, 'getBoundingClientRect')
      .mockReturnValue({
        x: 0,
        y: 1350,
        top: 1350,
        bottom: 1415,
        left: 0,
        right: 448,
        width: 448,
        height: 65,
        toJSON: () => ({}),
      });

    render(<HookHarness />);
    expect(screen.getByTestId('ready-state')).toHaveTextContent('deferred');
    expect(mockObserve).toHaveBeenCalledTimes(1);
    expect(ioCallback).not.toBeNull();

    act(() => {
      ioCallback!(
        [
          {
            isIntersecting: true,
            boundingClientRect: { top: 820, bottom: 885 } as DOMRectReadOnly,
          } as IntersectionObserverEntry,
        ],
        {} as IntersectionObserver
      );
    });

    expect(screen.getByTestId('ready-state')).toHaveTextContent('ready');
    expect(mockDisconnect).toHaveBeenCalled();
    rectSpy.mockRestore();
  });

  it('waits until animated ancestor opacity:0 and blur(4px) settle before marking ready', () => {
    const rafQueue: FrameRequestCallback[] = [];
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
      rafQueue.push(cb);
      return rafQueue.length;
    });
    vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {});

    const { rerender } = render(<HookHarness ancestorOpacity="0" ancestorFilter="blur(4px)" />);
    expect(screen.getByTestId('ready-state')).toHaveTextContent('deferred');

    rerender(<HookHarness ancestorOpacity="1" ancestorFilter="blur(0px)" />);

    act(() => {
      const cb = rafQueue.shift();
      cb?.(performance.now());
    });

    expect(screen.getByTestId('ready-state')).toHaveTextContent('ready');
  });

  it('activates Turnstile on user interaction even before IntersectionObserver triggers', () => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
      x: 0,
      y: 1350,
      top: 1350,
      bottom: 1415,
      left: 0,
      right: 448,
      width: 448,
      height: 65,
      toJSON: () => ({}),
    });

    render(<HookHarness />);
    expect(screen.getByTestId('ready-state')).toHaveTextContent('deferred');

    fireEvent.focus(screen.getByLabelText('Consent Checkbox'));
    expect(screen.getByTestId('ready-state')).toHaveTextContent('ready');
  });
});
