export const TURNSTILE_WIDGET_UNAVAILABLE_MESSAGE =
  'Verification service unavailable. Please check your connection or contact our clinic directly.';

export interface PublicFormErrorOptions {
  conflictFallback?: string;
}

/**
 * Extracts raw server/client error text cleanly without producing "[object Object]"
 * and maps transient service-unavailable, Turnstile, network, and 409 conflicts accurately.
 */
export function getPublicFormErrorMessage(
  err: any,
  opts?: PublicFormErrorOptions
): string {
  const rawMsg =
    typeof err?.message === 'string' && err.message !== '[object Object]'
      ? err.message
      : err?.details?.detail?.message || err?.details?.message || '';
  const lower = rawMsg.toLowerCase();
  const status = err?.status;

  if (
    opts?.conflictFallback &&
    (status === 409 ||
      err?.details?.detail?.code === 'URGENT_VISIT_ALREADY_PENDING' ||
      lower.includes('urgent visit request'))
  ) {
    return rawMsg && rawMsg !== '[object Object]'
      ? rawMsg
      : opts.conflictFallback;
  }

  if (
    status === 503 ||
    lower.includes('temporarily unavailable') ||
    lower.includes('verification service')
  ) {
    return (
      rawMsg ||
      'Verification service is temporarily unavailable. Please try again shortly.'
    );
  }

  if (
    lower.includes('human verification') ||
    lower.includes('captcha') ||
    lower.includes('verification failed')
  ) {
    return 'Human verification failed. Please try again.';
  }

  if (status === 0 || lower === 'failed to fetch' || lower.includes('typeerror')) {
    return (
      rawMsg ||
      'Connection problem. Please check your internet and try again.'
    );
  }

  return rawMsg || 'An unexpected error occurred. Please try again.';
}

export function shouldRotateIdempotencyOnError(err: any): boolean {
  const rawMsg =
    typeof err?.message === 'string' ? err.message.toLowerCase() : '';
  return err?.status === 409 && rawMsg.includes('idempotency');
}
