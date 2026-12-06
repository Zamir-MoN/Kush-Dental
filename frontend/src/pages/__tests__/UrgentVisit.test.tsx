import { describe, it, expect, vi, beforeEach } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { UrgentVisit } from '../UrgentVisit';
import { apiClient } from '../../lib/apiClient';

class IntersectionObserverMock {
  disconnect() {}
  observe() {}
  takeRecords() { return []; }
  unobserve() {}
}
vi.stubGlobal('IntersectionObserver', IntersectionObserverMock);

vi.mock('../../lib/apiClient', () => ({
  apiClient: vi.fn(),
}));

let latestOnSuccess: ((token: string) => void) | null = null;
let latestOnError: (() => void) | null = null;

vi.mock('@marsidev/react-turnstile', () => ({
  Turnstile: ({ onSuccess, onError }: any) => {
    latestOnSuccess = onSuccess;
    latestOnError = onError;
    if (onSuccess) {
      setTimeout(() => onSuccess('1x00000000000000000000AA'), 0);
    }
    return null;
  }
}));

describe('UrgentVisit Page', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    latestOnSuccess = null;
    latestOnError = null;
    if (typeof window !== 'undefined' && window.sessionStorage) {
      sessionStorage.clear();
    }
  });

  it('renders urgent visit form', () => {
    render(
      <MemoryRouter>
        <UrgentVisit />
      </MemoryRouter>
    );

    expect(screen.getByText('Urgent Dental Visit')).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: /Full Name \*/i })).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: /Email Address \*/i })).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: /Phone Number \*/i })).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: /Problem Description \*/i })).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: /When did this start\? \(Optional\)/i })).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: /Preferred Contact Method \(Optional\)/i })).toBeInTheDocument();
    const inquiryLink = screen.getByRole('link', { name: /SEND AN INQUIRY/i });
    expect(inquiryLink).toBeInTheDocument();
    expect(inquiryLink).toHaveAttribute('href', '/#contact');
  });

  it('submits urgent visit payload to exact endpoint with idempotency', async () => {
    vi.mocked(apiClient).mockResolvedValueOnce({ success: true, message: 'Confirmed' });

    render(
      <MemoryRouter>
        <UrgentVisit />
      </MemoryRouter>
    );

    fireEvent.change(screen.getByRole('textbox', { name: /Full Name \*/i }), { target: { value: 'Urgent Patient' } });
    fireEvent.change(screen.getByRole('textbox', { name: /Email Address \*/i }), { target: { value: 'urgent@example.com' } });
    fireEvent.change(screen.getByRole('textbox', { name: /Phone Number \*/i }), { target: { value: '555-9999' } });
    fireEvent.change(screen.getByRole('textbox', { name: /Problem Description \*/i }), { target: { value: 'Broken tooth hurts a lot.' } });
    fireEvent.change(screen.getByRole('textbox', { name: /When did this start\? \(Optional\)/i }), { target: { value: '2 hours ago' } });
    fireEvent.change(screen.getByRole('combobox', { name: /Preferred Contact Method \(Optional\)/i }), { target: { value: 'Phone Call' } });

    const privacyCheckbox = screen.getByRole('checkbox', { name: /privacy policy/i });
    expect(privacyCheckbox).not.toBeChecked();
    fireEvent.click(privacyCheckbox);
    expect(privacyCheckbox).toBeChecked();

    const submitBtn = screen.getByRole('button', { name: /REQUEST URGENT VISIT/i });
    await waitFor(() => expect(submitBtn).not.toBeDisabled());
    fireEvent.submit(submitBtn);

    await waitFor(() => {
      expect(apiClient).toHaveBeenCalledWith('/api/v1/public/urgent-visits', expect.objectContaining({
        method: 'POST',
        data: expect.objectContaining({
          name: 'Urgent Patient',
          email: 'urgent@example.com',
          phone: '555-9999',
          problemDescription: 'Broken tooth hurts a lot.',
          startedWhen: '2 hours ago',
          preferredContactMethod: 'Phone Call'
        }),
        headers: expect.objectContaining({
          'Idempotency-Key': expect.stringMatching(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i)
        })
      }));
    });

    await waitFor(() => {
      expect(screen.getByText('Urgent Request Received')).toBeInTheDocument();
    });
  });

  it('handles error response properly and keeps form usable', async () => {
    vi.mocked(apiClient).mockRejectedValueOnce({ message: 'Rate limit exceeded' });

    render(
      <MemoryRouter>
        <UrgentVisit />
      </MemoryRouter>
    );

    fireEvent.change(screen.getByRole('textbox', { name: /Full Name \*/i }), { target: { value: 'Error Test' } });
    fireEvent.change(screen.getByRole('textbox', { name: /Email Address \*/i }), { target: { value: 'err@example.com' } });
    fireEvent.change(screen.getByRole('textbox', { name: /Phone Number \*/i }), { target: { value: '555-0000' } });
    fireEvent.change(screen.getByRole('textbox', { name: /Problem Description \*/i }), { target: { value: 'Pain' } });

    const privacyCheckbox = screen.getByRole('checkbox', { name: /privacy policy/i });
    fireEvent.click(privacyCheckbox);
    expect(privacyCheckbox).toBeChecked();

    const submitBtn = screen.getByRole('button', { name: /REQUEST URGENT VISIT/i });
    await waitFor(() => expect(submitBtn).not.toBeDisabled());
    fireEvent.submit(submitBtn);

    await waitFor(() => {
      expect(screen.getByText('Rate limit exceeded')).toBeInTheDocument();
    });
    
    expect(submitBtn).not.toBeDisabled();
    expect(screen.queryByText('Urgent Request Received')).not.toBeInTheDocument();
  });

  it('displays human-readable message and never [object Object] on 409 conflict', async () => {
    vi.mocked(apiClient).mockRejectedValueOnce({
      status: 409,
      message: 'You already have an urgent visit request that has not been completed. Please contact our clinic staff for assistance before submitting another urgent visit request.',
      details: {
        detail: {
          code: 'URGENT_VISIT_ALREADY_PENDING',
          message: 'You already have an urgent visit request that has not been completed. Please contact our clinic staff for assistance before submitting another urgent visit request.'
        }
      }
    });

    render(
      <MemoryRouter>
        <UrgentVisit />
      </MemoryRouter>
    );

    fireEvent.change(screen.getByRole('textbox', { name: /Full Name \*/i }), { target: { value: 'Tushar Gupta' } });
    fireEvent.change(screen.getByRole('textbox', { name: /Email Address \*/i }), { target: { value: 'tushargupta8053@gmail.com' } });
    fireEvent.change(screen.getByRole('textbox', { name: /Phone Number \*/i }), { target: { value: '09540729327' } });
    fireEvent.change(screen.getByRole('textbox', { name: /Problem Description \*/i }), { target: { value: 'Severe toothache' } });

    const privacyCheckbox = screen.getByRole('checkbox', { name: /privacy policy/i });
    fireEvent.click(privacyCheckbox);
    expect(privacyCheckbox).toBeChecked();

    const submitBtn = screen.getByRole('button', { name: /REQUEST URGENT VISIT/i });
    await waitFor(() => expect(submitBtn).not.toBeDisabled());
    fireEvent.submit(submitBtn);

    await waitFor(() => {
      expect(screen.getByText(/You already have an urgent visit request that has not been completed/i)).toBeInTheDocument();
    });

    expect(screen.queryByText(/\[object Object\]/i)).not.toBeInTheDocument();
  });

  it('displays 503 verification-unavailable message without masking as failed CAPTCHA and preserves fields and idempotency key for retry', async () => {
    vi.mocked(apiClient)
      .mockRejectedValueOnce({ status: 503, message: 'Human verification temporarily unavailable. Please try again.' })
      .mockResolvedValueOnce({ success: true, message: 'Urgent request received' });

    render(
      <MemoryRouter>
        <UrgentVisit />
      </MemoryRouter>
    );

    fireEvent.change(screen.getByRole('textbox', { name: /Full Name \*/i }), { target: { value: 'Famecity Roleplay' } });
    fireEvent.change(screen.getByRole('textbox', { name: /Email Address \*/i }), { target: { value: 'urgent2@example.com' } });
    fireEvent.change(screen.getByRole('textbox', { name: /Phone Number \*/i }), { target: { value: '9876543211' } });
    fireEvent.change(screen.getByRole('textbox', { name: /Problem Description \*/i }), { target: { value: 'Sudden cracked molar' } });
    fireEvent.click(screen.getByRole('checkbox', { name: /privacy policy/i }));

    const submitBtn = screen.getByRole('button', { name: /REQUEST URGENT VISIT/i });
    await waitFor(() => expect(submitBtn).not.toBeDisabled());
    fireEvent.submit(submitBtn);

    await waitFor(() => {
      expect(screen.getByText('Human verification temporarily unavailable. Please try again.')).toBeInTheDocument();
    });

    // Inputs are preserved and message is not replaced by generic submission failure
    expect(screen.queryByText(/We couldn't submit your request right now/i)).not.toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: /Full Name \*/i })).toHaveValue('Famecity Roleplay');

    // Fresh Turnstile token allows retry with identical Idempotency-Key
    latestOnSuccess!('retry-turnstile-token');
    await waitFor(() => expect(submitBtn).not.toBeDisabled());
    fireEvent.submit(submitBtn);

    await waitFor(() => {
      expect(screen.getByText('Urgent Request Received')).toBeInTheDocument();
    });

    const firstKey = (vi.mocked(apiClient).mock.calls[0][1] as any).headers['Idempotency-Key'];
    const secondKey = (vi.mocked(apiClient).mock.calls[1][1] as any).headers['Idempotency-Key'];
    expect(firstKey).toBe(secondKey);
  });

  it('clears verification unavailable error banner when Turnstile recovers', async () => {
    render(
      <MemoryRouter>
        <UrgentVisit />
      </MemoryRouter>
    );

    const submitBtn = screen.getByRole('button', { name: /REQUEST URGENT VISIT/i });
    await waitFor(() => expect(submitBtn).not.toBeDisabled());
    expect(latestOnError).not.toBeNull();
    latestOnError!();

    await waitFor(() => {
      expect(screen.getByText(/Verification service unavailable\./i)).toBeInTheDocument();
    });

    latestOnSuccess!('recovered-token');
    await waitFor(() => {
      expect(screen.queryByText(/Verification service unavailable\./i)).not.toBeInTheDocument();
    });
  });

  it('does not mount Turnstile off-screen inside opacity:0 ancestors when browser layout places it below fold', async () => {
    let ioCb: IntersectionObserverCallback | null = null;
    class DeferredIO {
      constructor(cb: IntersectionObserverCallback) {
        ioCb = cb;
      }
      observe() {}
      disconnect() {}
      unobserve() {}
      takeRecords() { return []; }
    }
    vi.stubGlobal('IntersectionObserver', DeferredIO);

    const rectSpy = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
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

    try {
      render(
        <MemoryRouter>
          <UrgentVisit />
        </MemoryRouter>
      );

      // Should remain deferred while offscreen before scrolling near consent/Turnstile block
      expect(latestOnSuccess).toBeNull();
      expect(ioCb).not.toBeNull();

      // Simulate scrolling Turnstile section into view
      act(() => {
        ioCb!(
          [
            {
              isIntersecting: true,
              boundingClientRect: { top: 750, bottom: 815 } as DOMRectReadOnly,
            } as IntersectionObserverEntry,
          ],
          {} as IntersectionObserver
        );
      });

      const submitBtn = screen.getByRole('button', { name: /REQUEST URGENT VISIT/i });
      await waitFor(() => expect(submitBtn).not.toBeDisabled());
      expect(latestOnSuccess).not.toBeNull();
    } finally {
      rectSpy.mockRestore();
      vi.stubGlobal('IntersectionObserver', IntersectionObserverMock);
    }
  });
});
