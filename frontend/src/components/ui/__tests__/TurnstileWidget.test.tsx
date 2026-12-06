import { useRef } from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { TurnstileWidget } from '../TurnstileWidget';

let capturedProps: any = null;
const mockReset = vi.fn();

vi.mock('@marsidev/react-turnstile', () => ({
  Turnstile: (props: any) => {
    capturedProps = props;
    return <div data-testid="mock-turnstile" />;
  },
}));

const Harness = ({
  onToken = vi.fn(),
  onErrorState = vi.fn(),
  onClearWidgetError = vi.fn(),
}: any) => {
  const ref = useRef<any>({ reset: mockReset });
  return (
    <TurnstileWidget
      turnstileRef={ref}
      siteKey="0x4AAAAAAGL6uOuDMzBO5zpm"
      action="submit_appointment"
      ready={true}
      onToken={onToken}
      onErrorState={onErrorState}
      onClearWidgetError={onClearWidgetError}
    />
  );
};

describe('TurnstileWidget', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    capturedProps = null;
  });

  it('configures Turnstile with visible flexible light options instead of size invisible', () => {
    render(<Harness />);
    expect(screen.getByTestId('mock-turnstile')).toBeInTheDocument();
    expect(capturedProps.options.size).toBe('flexible');
    expect(capturedProps.options.size).not.toBe('invisible');
    expect(capturedProps.options.theme).toBe('light');
    expect(capturedProps.options.appearance).toBe('always');
    expect(capturedProps.options.action).toBe('submit_appointment');
  });

  it('shows Retry verification on onError and resets widget on click', () => {
    const onToken = vi.fn();
    const onErrorState = vi.fn();
    const onClearWidgetError = vi.fn();

    render(
      <Harness
        onToken={onToken}
        onErrorState={onErrorState}
        onClearWidgetError={onClearWidgetError}
      />
    );

    act(() => {
      capturedProps.onError('600010');
    });

    expect(onToken).toHaveBeenCalledWith(null);
    expect(onErrorState).toHaveBeenCalledWith(
      'Verification service unavailable. Please check your connection or contact our clinic directly.'
    );

    const retryBtn = screen.getByRole('button', { name: /Retry verification/i });
    expect(retryBtn).toBeInTheDocument();

    fireEvent.click(retryBtn);
    expect(onClearWidgetError).toHaveBeenCalled();
    expect(mockReset).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('button', { name: /Retry verification/i })).not.toBeInTheDocument();
  });

  it('shows Retry verification on timeout and clears automatically on subsequent onSuccess', () => {
    const onToken = vi.fn();
    const onErrorState = vi.fn();
    const onClearWidgetError = vi.fn();

    render(
      <Harness
        onToken={onToken}
        onErrorState={onErrorState}
        onClearWidgetError={onClearWidgetError}
      />
    );

    act(() => {
      capturedProps.onTimeout();
    });
    expect(screen.getByRole('button', { name: /Retry verification/i })).toBeInTheDocument();

    act(() => {
      capturedProps.onSuccess('valid-turnstile-tok');
    });
    expect(onToken).toHaveBeenLastCalledWith('valid-turnstile-tok');
    expect(onClearWidgetError).toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: /Retry verification/i })).not.toBeInTheDocument();
  });
});
