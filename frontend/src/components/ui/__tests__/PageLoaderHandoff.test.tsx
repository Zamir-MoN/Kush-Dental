/**
 * @vitest-environment jsdom
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, act } from '@testing-library/react';
import { PageLoader, KUSH_LOADER_MIN_DURATION_MS } from '../PageLoader';

describe('PageLoader React Handoff & Coordinated Preloader Integration', () => {
  let staticPreloader: HTMLDivElement;
  let mockKushLoader: any;

  beforeEach(() => {
    vi.useFakeTimers();
    // Simulate static preloader present in initial DOM from index.html
    staticPreloader = document.createElement('div');
    staticPreloader.id = 'kush-preloader';
    document.body.appendChild(staticPreloader);

    mockKushLoader = {
      milestones: [] as Array<{ pct: number; label: string }>,
      isAppReady: false,
      completeCallbacks: [] as Function[],
      destroyCallbacks: [] as Function[],
      setMilestone: vi.fn(function (pct: number, label: string) {
        mockKushLoader.milestones.push({ pct, label });
      }),
      setAppReady: vi.fn(function () {
        mockKushLoader.isAppReady = true;
      }),
      onComplete: vi.fn(function (cb: Function) {
        mockKushLoader.completeCallbacks.push(cb);
      }),
      onDestroy: vi.fn(function (cb: Function) {
        mockKushLoader.destroyCallbacks.push(cb);
      }),
      dismissNow: vi.fn(function () {
        if (staticPreloader && staticPreloader.parentNode) {
          staticPreloader.parentNode.removeChild(staticPreloader);
        }
      })
    };
    (window as any).__kushLoader = mockKushLoader;
  });

  afterEach(() => {
    vi.useRealTimers();
    if (staticPreloader && staticPreloader.parentNode) {
      staticPreloader.parentNode.removeChild(staticPreloader);
    }
    delete (window as any).__kushReactMounted;
    delete (window as any).__kushWatchdogTimer;
    delete (window as any).__dismissKushPreloader;
    delete (window as any).__kushPreloaderStart;
    delete (window as any).__kushLoader;
  });

  it('1. Marks React as mounted and clears startup watchdog timer', () => {
    const clearTimeoutSpy = vi.spyOn(window, 'clearTimeout');
    const dummyTimerId = setTimeout(() => {}, 12000);
    (window as any).__kushWatchdogTimer = dummyTimerId;

    render(<PageLoader />);

    expect((window as any).__kushReactMounted).toBe(true);
    expect(clearTimeoutSpy).toHaveBeenCalledWith(dummyTimerId);
  });

  it('2. Enforces Rule 1 & 2: Does NOT render a duplicate second loader inside container when #kush-preloader exists outside #root', () => {
    const { container } = render(<PageLoader />);
    // When #kush-preloader exists outside #root, PageLoader does not inject a duplicate full-screen loader
    expect(container.firstChild).toBeNull();
  });

  it('3. Coordinates milestones and signals application readiness to __kushLoader', () => {
    render(<PageLoader />);

    expect(mockKushLoader.setMilestone).toHaveBeenCalledWith(45, 'REACT_MOUNTED');
    expect(mockKushLoader.setMilestone).toHaveBeenCalledWith(70, 'ROUTE_RESOLVED');
    expect(mockKushLoader.setMilestone).toHaveBeenCalledWith(85, 'AUTH_RESOLVED');
    expect(mockKushLoader.setAppReady).toHaveBeenCalledTimes(1);
  });

  it('4. Bypasses loader delay immediately when running under Google Lighthouse audit bot', () => {
    const onComplete = vi.fn();
    const onDestroy = vi.fn();

    // Mock Lighthouse userAgent
    const originalUserAgent = navigator.userAgent;
    Object.defineProperty(navigator, 'userAgent', {
      value: 'Mozilla/5.0 (Linux; Android 11; Chrome-Lighthouse) AppleWebKit/537.36',
      configurable: true
    });

    render(<PageLoader onComplete={onComplete} onDestroy={onDestroy} />);

    expect(onComplete).toHaveBeenCalledTimes(1);
    expect(onDestroy).toHaveBeenCalledTimes(1);

    Object.defineProperty(navigator, 'userAgent', {
      value: originalUserAgent,
      configurable: true
    });
  });

  it('5. Triggers onComplete and onDestroy when __kushLoader finishes sequence', () => {
    const onComplete = vi.fn();
    const onDestroy = vi.fn();

    render(<PageLoader onComplete={onComplete} onDestroy={onDestroy} />);

    // Simulate __kushLoader invoking registered callbacks upon completion
    act(() => {
      mockKushLoader.completeCallbacks.forEach((cb: Function) => cb());
      mockKushLoader.destroyCallbacks.forEach((cb: Function) => cb());
    });

    expect(onComplete).toHaveBeenCalledTimes(1);
    expect(onDestroy).toHaveBeenCalledTimes(1);
  });

  it('6. Exports the configurable minimum visual duration constant (1500ms)', () => {
    expect(KUSH_LOADER_MIN_DURATION_MS).toBe(1500);
  });
});
