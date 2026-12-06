import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { apiClient } from '../apiClient';

describe('apiClient', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('throws ApiError with server details on 400 Bad Request', async () => {
    const mockResponse = {
      ok: false,
      status: 400,
      json: vi.fn().mockResolvedValue({ detail: 'Invalid Idempotency-Key format. Must be a UUID.' })
    };
    vi.mocked(fetch).mockResolvedValueOnce(mockResponse as any);

    try {
      await apiClient('/api/test');
      expect.fail('Should have thrown ApiError');
    } catch (e: any) {
      expect(e).toBeInstanceOf(Error);
      expect(e.name).toBe('ApiError');
      expect(e.status).toBe(400);
      expect(e.message).toBe('Invalid Idempotency-Key format. Must be a UUID.');
    }
  });

  it('throws ApiError with 0 status on Network error when fetch completely fails', async () => {
    vi.mocked(fetch).mockRejectedValueOnce(new TypeError('Failed to fetch'));

    try {
      await apiClient('/api/test');
      expect.fail('Should have thrown ApiError');
    } catch (e: any) {
      expect(e.name).toBe('ApiError');
      expect(e.status).toBe(0);
      expect(e.message).toBe('Connection problem. Please check your internet and try again.');
    }
  });

  it('maps 500 Internal Server Error to user-friendly message without leaking server details', async () => {
    const mockResponse = {
      ok: false,
      status: 500,
      json: vi.fn().mockResolvedValue({ detail: 'psycopg2.OperationalError: server closed the connection unexpectedly' })
    };
    vi.mocked(fetch).mockResolvedValueOnce(mockResponse as any);

    try {
      await apiClient('/api/v1/public/leads');
      expect.fail('Should have thrown ApiError');
    } catch (e: any) {
      expect(e.status).toBe(500);
      expect(e.message).toBe("We couldn't submit your request right now. Please try again.");
    }
  });

  it('maps 429 Rate Limit to prompt-specified message', async () => {
    const mockResponse = {
      ok: false,
      status: 429,
      json: vi.fn().mockResolvedValue({ detail: 'Rate limit exceeded' })
    };
    vi.mocked(fetch).mockResolvedValueOnce(mockResponse as any);

    try {
      await apiClient('/api/v1/public/leads');
      expect.fail('Should have thrown ApiError');
    } catch (e: any) {
      expect(e.status).toBe(429);
      expect(e.message).toBe('Too many requests. Please wait before trying again.');
    }
  });

  it('maps AbortError or timeout to expected timeout message', async () => {
    const abortErr = new Error('The operation was aborted');
    abortErr.name = 'AbortError';
    vi.mocked(fetch).mockRejectedValueOnce(abortErr);

    try {
      await apiClient('/api/v1/public/appointments');
      expect.fail('Should have thrown ApiError');
    } catch (e: any) {
      expect(e.status).toBe(408);
      expect(e.message).toBe('Your request is taking longer than expected. Please check its status before retrying.');
    }
  });

  it('maps 422 validation errors to cleanly formatted field names without jargon', async () => {
    const mockResponse = {
      ok: false,
      status: 422,
      json: vi.fn().mockResolvedValue({
        detail: [
          { loc: ['body', 'name'], msg: 'Value error, Name must be at least 2 characters' },
          { loc: ['body', 'phone'], msg: 'String should match pattern' }
        ]
      })
    };
    vi.mocked(fetch).mockResolvedValueOnce(mockResponse as any);

    try {
      await apiClient('/api/v1/public/leads');
      expect.fail('Should have thrown ApiError');
    } catch (e: any) {
      expect(e.status).toBe(422);
      expect(e.message).toContain('Full name: Name must be at least 2 characters');
      expect(e.message).toContain('Phone number: must be a valid phone number (at least 7 digits)');
    }
  });

  it('maps 409 conflict to duplicate submission guidance', async () => {
    const mockResponse = {
      ok: false,
      status: 409,
      json: vi.fn().mockResolvedValue({})
    };
    vi.mocked(fetch).mockResolvedValueOnce(mockResponse as any);

    try {
      await apiClient('/api/v1/public/leads');
      expect.fail('Should have thrown ApiError');
    } catch (e: any) {
      expect(e.status).toBe(409);
      expect(e.message).toBe('An existing request has already been received. Our team will contact you shortly.');
    }
  });

  it('correctly extracts message from DomainException JSON payload ({ error: { message } })', async () => {
    const mockResponse = {
      ok: false,
      status: 400,
      json: vi.fn().mockResolvedValue({
        error: {
          code: 'UNSUPPORTED_FORMAT',
          message: "Image format 'TIFF' is unsupported. Only JPEG, PNG, and WebP are allowed."
        },
        correlationId: 'test-correlation-id'
      })
    };
    vi.mocked(fetch).mockResolvedValueOnce(mockResponse as any);

    try {
      await apiClient('/api/v1/media/upload');
      expect.fail('Should have thrown ApiError');
    } catch (e: any) {
      expect(e.name).toBe('ApiError');
      expect(e.status).toBe(400);
      expect(e.message).toBe("Image format 'TIFF' is unsupported. Only JPEG, PNG, and WebP are allowed.");
    }
  });

  it('handles 413 Request Entity Too Large HTML response from Nginx gracefully', async () => {
    const mockResponse = {
      ok: false,
      status: 413,
      statusText: 'Request Entity Too Large',
      json: vi.fn().mockRejectedValue(new SyntaxError('Unexpected token < in JSON at position 0'))
    };
    vi.mocked(fetch).mockResolvedValueOnce(mockResponse as any);

    try {
      await apiClient('/api/v1/media/upload');
      expect.fail('Should have thrown ApiError');
    } catch (e: any) {
      expect(e.name).toBe('ApiError');
      expect(e.status).toBe(413);
      expect(e.message).toBe('File size exceeds the server upload limit (maximum 10MB).');
    }
  });

  it('handles 415 Unsupported Media Type without JSON body', async () => {
    const mockResponse = {
      ok: false,
      status: 415,
      statusText: 'Unsupported Media Type',
      json: vi.fn().mockRejectedValue(new SyntaxError('Unexpected end of JSON input'))
    };
    vi.mocked(fetch).mockResolvedValueOnce(mockResponse as any);

    try {
      await apiClient('/api/v1/media/upload');
      expect.fail('Should have thrown ApiError');
    } catch (e: any) {
      expect(e.name).toBe('ApiError');
      expect(e.status).toBe(415);
      expect(e.message).toBe('Unsupported file format. Please upload a valid JPG, PNG, or WebP image.');
    }
  });

  it('sets Content-Type: application/json when data object is provided', async () => {
    const mockResponse = {
      ok: true,
      status: 200,
      json: vi.fn().mockResolvedValue({ success: true })
    };
    vi.mocked(fetch).mockResolvedValueOnce(mockResponse as any);

    await apiClient('/api/v1/contacts/123', {
      method: 'PATCH',
      data: { notes: 'test note', outcome: 'resolved' }
    });

    expect(fetch).toHaveBeenCalledTimes(1);
    const [, options] = vi.mocked(fetch).mock.calls[0];
    const headers = options?.headers as Headers;
    expect(headers.get('Content-Type')).toBe('application/json');
    expect(options?.body).toBe(JSON.stringify({ notes: 'test note', outcome: 'resolved' }));
  });

  it('defensively sets Content-Type: application/json when raw JSON string body is provided without Content-Type', async () => {
    const mockResponse = {
      ok: true,
      status: 200,
      json: vi.fn().mockResolvedValue({ success: true })
    };
    vi.mocked(fetch).mockResolvedValueOnce(mockResponse as any);

    const jsonString = JSON.stringify({ notes: 'raw json note', outcome: 'raw result' });
    await apiClient('/api/v1/contacts/123', {
      method: 'PATCH',
      body: jsonString
    });

    expect(fetch).toHaveBeenCalledTimes(1);
    const [, options] = vi.mocked(fetch).mock.calls[0];
    const headers = options?.headers as Headers;
    expect(headers.get('Content-Type')).toBe('application/json');
    expect(options?.body).toBe(jsonString);
  });

  it('preserves safe 503 service-unavailable message for Turnstile and Google auth', async () => {
    const mockResponse = {
      ok: false,
      status: 503,
      json: vi.fn().mockResolvedValue({ detail: 'Human verification temporarily unavailable. Please try again.' })
    };
    vi.mocked(fetch).mockResolvedValueOnce(mockResponse as any);

    try {
      await apiClient('/api/v1/public/urgent-visits');
      expect.fail('Should have thrown ApiError');
    } catch (e: any) {
      expect(e.status).toBe(503);
      expect(e.message).toBe('Human verification temporarily unavailable. Please try again.');
    }
  });

  it('sanitizes internal database traces on 503 instead of exposing raw errors', async () => {
    const mockResponse = {
      ok: false,
      status: 503,
      json: vi.fn().mockResolvedValue({ detail: 'sqlalchemy.exc.OperationalError: database unavailable SELECT 1 FROM users' })
    };
    vi.mocked(fetch).mockResolvedValueOnce(mockResponse as any);

    try {
      await apiClient('/api/v1/public/leads');
      expect.fail('Should have thrown ApiError');
    } catch (e: any) {
      expect(e.status).toBe(503);
      expect(e.message).toBe('Service temporarily unavailable. Please try again shortly.');
    }
  });
});
