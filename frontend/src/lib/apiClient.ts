export class ApiError extends Error {
  public status: number;
  public details: any;

  constructor(status: number, message: any, details?: any) {
    let cleanMessage = '';
    if (typeof message === 'string' && message !== '[object Object]') {
      cleanMessage = message;
    } else if (message && typeof message === 'object') {
      cleanMessage = message.message || message.error || message.detail || '';
    }

    if (!cleanMessage && details) {
      if (typeof details.detail === 'string') {
        cleanMessage = details.detail;
      } else if (details.detail && typeof details.detail === 'object') {
        cleanMessage = details.detail.message || details.detail.error || '';
      } else if (typeof details.message === 'string') {
        cleanMessage = details.message;
      }
    }

    if (!cleanMessage || cleanMessage === '[object Object]') {
      if (status === 409) {
        cleanMessage = 'You already have an active request. Our clinic staff will contact you shortly.';
      } else if (status >= 500) {
        cleanMessage = "We couldn't submit your request right now. Please try again.";
      } else {
        cleanMessage = 'An unexpected error occurred. Please try again.';
      }
    }

    super(cleanMessage);
    this.name = 'ApiError';
    this.status = status;
    this.details = details;
  }
}

// In-memory token storage (Staff / Doctor)
let accessToken: string | null = null;

export const setAccessToken = (token: string | null) => {
  accessToken = token;
};

export const getAccessToken = () => accessToken;

// In-memory token storage (Patient Portal)
let patientAccessToken: string | null = null;

export const setPatientAccessToken = (token: string | null) => {
  patientAccessToken = token;
};

export const getPatientAccessToken = () => patientAccessToken;

// Single-flight refresh mechanism (Staff / Doctor)
let refreshPromise: Promise<any> | null = null;

// Single-flight refresh mechanism (Patient Portal)
let patientRefreshPromise: Promise<any> | null = null;

export const getCsrfToken = (): string | null => {
  if (typeof document === 'undefined') return null;
  const match = document.cookie.match(new RegExp('(^| )csrf_token=([^;]+)'));
  return match ? decodeURIComponent(match[2]) : null;
};

export {
  hasStaffSessionHint,
  setStaffSessionMarker,
  hasPatientSessionHint,
  setPatientSessionMarker,
} from './sessionHints';

import {
  setStaffSessionMarker,
  setPatientSessionMarker,
} from './sessionHints';

interface RequestOptions extends RequestInit {
  data?: any;
  params?: Record<string, string | number | boolean>;
  skipAuth?: boolean;
}

export const buildUrl = (endpoint: string, params?: Record<string, string | number | boolean>) => {
  let baseUrl = window.location.origin;
  if (window.location.port === '3000') {
    baseUrl = `${window.location.protocol}//${window.location.hostname}:8000`;
  } else if (window.location.port === '3001') {
    baseUrl = `${window.location.protocol}//${window.location.hostname}:8001`;
  }
  const url = new URL(endpoint, baseUrl);
  if (params) {
    Object.entries(params).forEach(([key, value]) => {
      url.searchParams.append(key, String(value));
    });
  }
  return url.toString();
};

const formatValidationErrors = (errors: any[]): string => {
  return errors.map((err) => {
    const rawField = String(err.loc?.slice(-1)?.[0] || 'Field');
    let field = rawField;
    if (rawField === 'name' || rawField === 'fullName') field = 'Full name';
    else if (rawField === 'phone') field = 'Phone number';
    else if (rawField === 'email') field = 'Email address';
    else if (rawField === 'problemDescription') field = 'Problem description';
    else if (rawField === 'startsAt') field = 'Appointment date and time';
    else if (rawField === 'privacyConsent' || rawField === 'privacy_consent') field = 'Privacy policy acknowledgement';

    let msg = err.msg || 'is invalid';
    msg = msg.replace(/^Value error,\s*/i, '');
    if (msg.toLowerCase().includes('string should match pattern')) {
      if (rawField === 'phone') msg = 'must be a valid phone number (at least 7 digits)';
      else if (rawField === 'email') msg = 'must be a valid email address';
    }
    return `${field}: ${msg}`;
  }).join('; ');
};

const handleResponse = async (response: Response) => {
  if (!response.ok) {
    let message = '';
    let details = null;

    try {
      const errorData = await response.json();
      details = errorData;

      let errorDetail = errorData.detail;
      if (Array.isArray(errorDetail)) {
        errorDetail = formatValidationErrors(errorDetail);
      } else if (errorDetail && typeof errorDetail === 'object') {
        errorDetail = errorDetail.message || errorDetail.error || errorDetail.detail || JSON.stringify(errorDetail);
      }

      // Preserve clean public 4xx errors and safe 503 availability messages; never expose internal traces/DB errors
      if (response.status < 500 || response.status === 503) {
        const candidate = errorDetail || errorData.error?.message || errorData.message || '';
        const candidateText = typeof candidate === 'string' ? candidate : (candidate?.message || JSON.stringify(candidate));
        if (response.status < 500) {
          message = candidateText;
        } else if (
          candidateText &&
          candidateText.length <= 240 &&
          !/(traceback|psycopg|sqlalchemy|exception:|error\s*:|\bselect\b|\binsert\b|\bupdate\b|\bdelete\b|\bfrom\b\s+\w)/i.test(candidateText)
        ) {
          message = candidateText;
        }
      }
    } catch (e) {
      // Non-JSON response (e.g. HTML from Nginx/proxy)
    }

    if (response.status === 408 || response.status === 504) {
      message = 'Your request is taking longer than expected. Please check its status before retrying.';
    } else if (response.status === 503) {
      message = message || 'Service temporarily unavailable. Please try again shortly.';
    } else if (response.status >= 500) {
      // Strictly prevent internal server traces, stack traces, and raw exceptions
      message = "We couldn't submit your request right now. Please try again.";
    } else if (response.status === 429) {
      message = 'Too many requests. Please wait before trying again.';
    } else if (response.status === 409) {
      message = message || 'An existing request has already been received. Our team will contact you shortly.';
    } else if (response.status === 422) {
      message = message || 'Please check the required form fields and try again.';
    } else if (!message) {
      if (response.status === 413) {
        message = 'File size exceeds the server upload limit (maximum 10MB).';
      } else if (response.status === 415) {
        message = 'Unsupported file format. Please upload a valid JPG, PNG, or WebP image.';
      } else if (response.status === 401) {
        message = 'Authentication required. Please sign in again.';
      } else if (response.status === 403) {
        message = 'You do not have permission to perform this action.';
      } else if (response.status === 404) {
        message = 'The requested resource was not found.';
      } else {
        message = response.statusText || 'An unexpected error occurred';
      }
    }

    throw new ApiError(response.status, message, details);
  }

  // Handle 204 No Content
  if (response.status === 204) {
    return null;
  }

  return response.json();
};

export const refreshSession = async (): Promise<any> => {
  if (refreshPromise) {
    return refreshPromise;
  }

  // Pre-flight check: If no CSRF token cookie is present, do not send request.
  // Anonymous visitors never have csrf_token, and backend verify_csrf_token returns 403 Forbidden.
  const csrfToken = getCsrfToken();
  if (!csrfToken) {
    setAccessToken(null);
    setStaffSessionMarker(false);
    return Promise.reject(new Error('No CSRF token; session cannot be refreshed'));
  }

  refreshPromise = (async () => {
    try {
      const headers: HeadersInit = {
        'Accept': 'application/json',
        'X-CSRF-Token': csrfToken,
      };

      const response = await fetch(buildUrl('/api/v1/auth/refresh'), {
        method: 'POST',
        headers,
        credentials: 'include',
      });

      if (!response.ok) {
        setAccessToken(null);
        setStaffSessionMarker(false);
        throw new Error('Session expired');
      }

      const data = await response.json();
      setAccessToken(data.access_token);
      setStaffSessionMarker(true);
      return data;
    } catch (err) {
      setAccessToken(null);
      setStaffSessionMarker(false);
      throw err;
    } finally {
      refreshPromise = null;
    }
  })();

  return refreshPromise;
};

export const refreshPatientSession = async (): Promise<any> => {
  if (patientRefreshPromise) {
    return patientRefreshPromise;
  }

  // Pre-flight check: If no CSRF token cookie is present, do not send request.
  const csrfToken = getCsrfToken();
  if (!csrfToken) {
    setPatientAccessToken(null);
    setPatientSessionMarker(false);
    return Promise.reject(new Error('No CSRF token; patient session cannot be refreshed'));
  }

  patientRefreshPromise = (async () => {
    try {
      const headers: HeadersInit = {
        'Accept': 'application/json',
        'X-CSRF-Token': csrfToken,
      };

      const response = await fetch(buildUrl('/api/v1/patient-portal/auth/refresh'), {
        method: 'POST',
        headers,
        credentials: 'include',
      });

      if (!response.ok) {
        setPatientAccessToken(null);
        setPatientSessionMarker(false);
        throw new Error('Patient session expired');
      }

      const data = await response.json();
      setPatientAccessToken(data.access_token);
      setPatientSessionMarker(true);
      return data;
    } catch (err) {
      setPatientAccessToken(null);
      setPatientSessionMarker(false);
      throw err;
    } finally {
      patientRefreshPromise = null;
    }
  })();

  return patientRefreshPromise;
};

export const apiClient = async <T>(endpoint: string, options: RequestOptions = {}): Promise<T> => {
  const { data, params, skipAuth, headers: customHeaders, ...fetchOptions } = options;

  const headers = new Headers(customHeaders);

  if (data !== undefined) {
    headers.set('Content-Type', 'application/json');
    fetchOptions.body = JSON.stringify(data);
  } else if (fetchOptions.body && typeof fetchOptions.body === 'string' && !headers.has('Content-Type')) {
    try {
      JSON.parse(fetchOptions.body);
      headers.set('Content-Type', 'application/json');
    } catch {
      // Not a JSON string; leave Content-Type alone
    }
  }

  headers.set('Accept', 'application/json');

  const isPatientPortal = endpoint.startsWith('/api/v1/patient-portal');

  if (!skipAuth && !headers.has('Authorization')) {
    if (isPatientPortal && patientAccessToken) {
      headers.set('Authorization', `Bearer ${patientAccessToken}`);
    } else if (!isPatientPortal) {
      if (accessToken) {
        headers.set('Authorization', `Bearer ${accessToken}`);
      } else if (patientAccessToken) {
        headers.set('Authorization', `Bearer ${patientAccessToken}`);
      }
    }
  }

  const method = (fetchOptions.method || 'GET').toUpperCase();
  if (['POST', 'PATCH', 'PUT', 'DELETE'].includes(method)) {
    const csrfToken = getCsrfToken();
    if (csrfToken) {
      headers.set('X-CSRF-Token', csrfToken);
    }
  }

  const timeoutMs = (fetchOptions as any)?.timeoutMs || 25000;
  const controller = new AbortController();
  let timer: any = null;

  if (fetchOptions?.signal) {
    fetchOptions.signal.addEventListener('abort', () => controller.abort());
  }
  if (timeoutMs > 0) {
    timer = setTimeout(() => {
      controller.abort();
    }, timeoutMs);
  }

  const finalOptions: RequestInit = {
    ...fetchOptions,
    signal: controller.signal,
    headers,
    credentials: 'include'
  };

  const url = buildUrl(endpoint, params);

  try {
    const response = await fetch(url, finalOptions);

    if (response.status === 401 && !skipAuth) {
      // Attempt refresh
      try {
        if (isPatientPortal) {
          const refreshData = await refreshPatientSession();
          headers.set('Authorization', `Bearer ${refreshData.access_token}`);
          const retryResponse = await fetch(url, { ...finalOptions, headers });
          return handleResponse(retryResponse);
        } else {
          const refreshData = await refreshSession();
          headers.set('Authorization', `Bearer ${refreshData.access_token}`);
          const retryResponse = await fetch(url, { ...finalOptions, headers });
          return handleResponse(retryResponse);
        }
      } catch (refreshErr) {
        // Refresh failed (session expired or logged out) - propagate 401 instead of swallowed network error
        return handleResponse(response);
      }
    }

    return handleResponse(response);
  } catch (error: any) {
    if (error && error.name === 'ApiError') {
      throw error;
    }
    // Check if offline
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      throw new ApiError(0, 'Connection problem. Please check your internet and try again.', { offline: true });
    }
    // Check if timeout or aborted
    if (error?.name === 'AbortError' || error?.name === 'TimeoutError' || error?.status === 408) {
      throw new ApiError(408, 'Your request is taking longer than expected. Please check its status before retrying.', { timeout: true });
    }
    // General network drop / fetch failure
    throw new ApiError(0, 'Connection problem. Please check your internet and try again.', { originalError: error?.message });
  } finally {
    if (timer) clearTimeout(timer);
  }
};

export default apiClient;
