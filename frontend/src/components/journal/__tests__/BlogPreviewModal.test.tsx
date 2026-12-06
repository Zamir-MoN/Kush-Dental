import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { BlogPreviewModal } from '../BlogPreviewModal';

// Mock SmoothScroll hook
const mockLenisStop = vi.fn();
const mockLenisStart = vi.fn();
let mockLenisInstance: any = {
  stop: mockLenisStop,
  start: mockLenisStart,
};

vi.mock('../../ui/SmoothScroll', () => ({
  useLenis: () => ({
    lenis: mockLenisInstance,
    scrollTo: vi.fn(),
  }),
}));

describe('BlogPreviewModal Scroll Behaviour & Accessibility', () => {
  const defaultProps = {
    isOpen: true,
    onClose: vi.fn(),
    title: 'Root Canal Therapy: Preserving Your Natural Smile at Kush Dental',
    excerpt: 'Learn how root canal therapy saves your natural teeth.',
    content: '## What Exactly is a Root Canal?\n\nTo understand a root canal, it helps to know the anatomy of a tooth.',
    coverImage: 'https://images.unsplash.com/photo-example.jpg',
    status: 'DRAFT' as const,
  };

  beforeEach(() => {
    vi.clearAllMocks();
    document.body.style.overflow = '';
    document.documentElement.style.overflow = '';
    document.body.style.paddingRight = '';
  });

  afterEach(() => {
    document.body.style.overflow = '';
    document.documentElement.style.overflow = '';
    document.body.style.paddingRight = '';
  });

  it('does not render or lock scroll when isOpen is false', () => {
    document.body.style.overflow = 'visible';
    render(<BlogPreviewModal {...defaultProps} isOpen={false} />);

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(document.body.style.overflow).toBe('visible');
    expect(mockLenisStop).not.toHaveBeenCalled();
  });

  it('locks body and html scroll and stops Lenis when opened', () => {
    document.body.style.overflow = 'visible';
    document.documentElement.style.overflow = 'visible';

    render(<BlogPreviewModal {...defaultProps} isOpen={true} />);

    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(document.body.style.overflow).toBe('hidden');
    expect(document.documentElement.style.overflow).toBe('hidden');
    expect(mockLenisStop).toHaveBeenCalledTimes(1);
  });

  it('locks background main scroll containers and restores them on close', () => {
    // Simulate PortalLayout <main> container in DOM
    const fakeMain = document.createElement('main');
    fakeMain.className = 'flex-1 overflow-y-auto';
    fakeMain.style.overflowY = 'auto';
    fakeMain.style.overflow = 'auto';
    document.body.appendChild(fakeMain);

    const { rerender } = render(<BlogPreviewModal {...defaultProps} isOpen={true} />);
    expect(fakeMain.style.overflow).toBe('hidden');
    expect(fakeMain.style.overflowY).toBe('hidden');

    rerender(<BlogPreviewModal {...defaultProps} isOpen={false} />);
    expect(fakeMain.style.overflow).toBe('auto');
    expect(fakeMain.style.overflowY).toBe('auto');

    fakeMain.remove();
  });

  it('restores body and html scroll and restarts Lenis when unmounted', () => {
    document.body.style.overflow = 'auto';
    document.documentElement.style.overflow = 'auto';

    const { unmount } = render(<BlogPreviewModal {...defaultProps} isOpen={true} />);
    expect(document.body.style.overflow).toBe('hidden');

    unmount();

    expect(document.body.style.overflow).toBe('auto');
    expect(document.documentElement.style.overflow).toBe('auto');
    expect(mockLenisStart).toHaveBeenCalledTimes(1);
  });

  it('restores body and html scroll and restarts Lenis when isOpen transitions to false', () => {
    document.body.style.overflow = 'scroll';
    const { rerender } = render(<BlogPreviewModal {...defaultProps} isOpen={true} />);
    expect(document.body.style.overflow).toBe('hidden');

    rerender(<BlogPreviewModal {...defaultProps} isOpen={false} />);
    expect(document.body.style.overflow).toBe('scroll');
    expect(mockLenisStart).toHaveBeenCalledTimes(1);
  });

  it('contains proper scroll container classes and attributes (min-h-0, overflow-y-auto, overscroll-contain, data-lenis-prevent)', () => {
    render(<BlogPreviewModal {...defaultProps} isOpen={true} />);

    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveAttribute('data-lenis-prevent');
    expect(dialog.className).toContain('overflow-hidden');
    expect(dialog.className).toContain('overscroll-contain');

    // Find the scrollable content container portaled in document.body
    const scrollContainer = document.querySelector('.overflow-y-auto');
    expect(scrollContainer).toBeInTheDocument();
    expect(scrollContainer).toHaveAttribute('data-lenis-prevent');
    expect(scrollContainer?.className).toContain('flex-1');
    expect(scrollContainer?.className).toContain('min-h-0');
    expect(scrollContainer?.className).toContain('overscroll-contain');
    expect(scrollContainer?.className).toContain('custom-scrollbar');
  });

  it('prevents wheel events on backdrop and header to protect stationary background', () => {
    render(<BlogPreviewModal {...defaultProps} isOpen={true} />);

    const headerTitle = screen.getByText('Article Preview');

    const wheelEvent = new WheelEvent('wheel', { deltaY: 50, cancelable: true, bubbles: true });
    const prevented = !headerTitle.dispatchEvent(wheelEvent);

    expect(prevented).toBe(true);
  });

  it('allows wheel scrolling within content container but blocks boundary overscroll', () => {
    render(<BlogPreviewModal {...defaultProps} isOpen={true} />);

    const scrollContainer = document.querySelector('.overflow-y-auto') as HTMLDivElement;
    expect(scrollContainer).toBeInTheDocument();

    // Mock dimensions to simulate scrollable content
    Object.defineProperty(scrollContainer, 'scrollHeight', { value: 1000, configurable: true });
    Object.defineProperty(scrollContainer, 'clientHeight', { value: 400, configurable: true });

    // In middle: deltaY > 0 -> should NOT be prevented (normal scroll down)
    Object.defineProperty(scrollContainer, 'scrollTop', { value: 200, configurable: true });
    const scrollDownEvent = new WheelEvent('wheel', { deltaY: 50, cancelable: true, bubbles: true });
    scrollContainer.dispatchEvent(scrollDownEvent);
    expect(scrollDownEvent.defaultPrevented).toBe(false);

    // At top boundary: deltaY < 0 -> SHOULD be prevented (overscroll chaining blocked)
    Object.defineProperty(scrollContainer, 'scrollTop', { value: 0, configurable: true });
    const scrollUpAtTopEvent = new WheelEvent('wheel', { deltaY: -50, cancelable: true, bubbles: true });
    scrollContainer.dispatchEvent(scrollUpAtTopEvent);
    expect(scrollUpAtTopEvent.defaultPrevented).toBe(true);

    // At bottom boundary: deltaY > 0 -> SHOULD be prevented (overscroll chaining blocked)
    Object.defineProperty(scrollContainer, 'scrollTop', { value: 600, configurable: true }); // 600 + 400 = 1000
    const scrollDownAtBottomEvent = new WheelEvent('wheel', { deltaY: 50, cancelable: true, bubbles: true });
    scrollContainer.dispatchEvent(scrollDownAtBottomEvent);
    expect(scrollDownAtBottomEvent.defaultPrevented).toBe(true);
  });

  it('closes when Escape key is pressed', () => {
    const onClose = vi.fn();
    render(<BlogPreviewModal {...defaultProps} onClose={onClose} />);

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('closes when Back to Editor button is clicked', () => {
    const onClose = vi.fn();
    render(<BlogPreviewModal {...defaultProps} onClose={onClose} />);

    const backButton = screen.getByRole('button', { name: /back to editor/i });
    fireEvent.click(backButton);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('closes when Close preview X button is clicked', () => {
    const onClose = vi.fn();
    render(<BlogPreviewModal {...defaultProps} onClose={onClose} />);

    const closeButton = screen.getByRole('button', { name: /close preview/i });
    fireEvent.click(closeButton);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('closes when clicking backdrop directly but not when clicking inside modal card', () => {
    const onClose = vi.fn();
    render(<BlogPreviewModal {...defaultProps} onClose={onClose} />);

    const dialog = screen.getByRole('dialog');
    const headerTitle = screen.getByText('Article Preview');

    // Clicking inside modal should not trigger onClose
    fireEvent.click(headerTitle);
    expect(onClose).not.toHaveBeenCalled();

    // Clicking backdrop directly triggers onClose
    fireEvent.click(dialog);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('faithfully displays article content, title, excerpt, and cover image', () => {
    render(<BlogPreviewModal {...defaultProps} />);

    expect(screen.getByText('Root Canal Therapy: Preserving Your Natural Smile at Kush Dental')).toBeInTheDocument();
    expect(screen.getByText('Learn how root canal therapy saves your natural teeth.')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: /root canal therapy/i })).toHaveAttribute('src', 'https://images.unsplash.com/photo-example.jpg');
    expect(screen.getByText(/To understand a root canal/i)).toBeInTheDocument();
  });
});
