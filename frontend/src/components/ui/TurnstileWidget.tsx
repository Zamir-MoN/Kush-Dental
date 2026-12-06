import React, { useState } from 'react';
import { Turnstile, type TurnstileInstance } from '@marsidev/react-turnstile';
import { RefreshCw } from 'lucide-react';
import { TURNSTILE_WIDGET_UNAVAILABLE_MESSAGE } from '../../lib/formError';

export interface TurnstileWidgetProps {
  turnstileRef: React.RefObject<TurnstileInstance | null>;
  siteKey: string;
  action: string;
  ready?: boolean;
  onToken: (token: string | null) => void;
  onErrorState: (message: string) => void;
  onClearWidgetError: () => void;
}

/**
 * Renders the Managed Cloudflare Turnstile verification widget visibly so visitors
 * can observe verification status or complete an interactive challenge, plus recover
 * cleanly on transient client challenge errors.
 */
export const TurnstileWidget: React.FC<TurnstileWidgetProps> = ({
  turnstileRef,
  siteKey,
  action,
  ready = true,
  onToken,
  onErrorState,
  onClearWidgetError,
}) => {
  const [widgetFailed, setWidgetFailed] = useState(false);

  if (!ready || !siteKey) {
    return null;
  }

  const handleRetry = () => {
    setWidgetFailed(false);
    onToken(null);
    onClearWidgetError();
    try {
      turnstileRef.current?.reset();
    } catch {
      // Ignore widget reset error if script not yet initialized
    }
  };

  return (
    <div className="flex flex-col items-start gap-2 w-full max-w-full overflow-hidden [&_iframe]:block pt-1">
      <Turnstile
        ref={turnstileRef}
        siteKey={siteKey}
        onSuccess={(token) => {
          setWidgetFailed(false);
          onToken(token);
          onClearWidgetError();
        }}
        onError={(errorCode) => {
          console.warn('Cloudflare Turnstile verification error:', errorCode ?? 'unknown');
          setWidgetFailed(true);
          onToken(null);
          onErrorState(TURNSTILE_WIDGET_UNAVAILABLE_MESSAGE);
        }}
        onTimeout={() => {
          setWidgetFailed(true);
          onToken(null);
          onErrorState(TURNSTILE_WIDGET_UNAVAILABLE_MESSAGE);
        }}
        onExpire={() => {
          onToken(null);
          try {
            turnstileRef.current?.reset();
          } catch {
            // Ignore widget reset error
          }
        }}
        options={{
          action,
          size: 'flexible',
          theme: 'light',
          appearance: 'always',
          retry: 'auto',
          retryInterval: 5000,
        }}
      />
      {widgetFailed && (
        <button
          type="button"
          onClick={handleRetry}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-800 hover:text-amber-950 underline cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Retry verification</span>
        </button>
      )}
    </div>
  );
};
