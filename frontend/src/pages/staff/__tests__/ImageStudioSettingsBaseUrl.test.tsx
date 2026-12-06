import { describe, it, expect, vi, beforeEach } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ImageStudioSettings } from '../ImageStudioSettings';
import { apiClient } from '../../../lib/apiClient';

vi.mock('../../../lib/apiClient', () => ({
  apiClient: vi.fn(),
}));

const makeSettingsPayload = (overrides: Partial<any> = {}) => ({
  callbackBaseUrl: 'https://kushdental.in',
  callbackEndpoints: {
    uploadTicket: 'https://kushdental.in/api/v1/integrations/image-studio/requests/{requestId}/upload-ticket',
    uploadPrefix: 'https://kushdental.in/api/v1/integrations/image-studio/uploads/',
    statusCallback: 'https://kushdental.in/api/v1/integrations/image-studio/requests/{requestId}/status',
  },
  outboundCredentials: {
    credentials: [
      {
        id: 'out-1',
        label: 'Outbound Prod',
        maskedKeyPrefix: 'kdg_live_1234...',
        status: 'ACTIVE',
        createdAt: '2026-12-01T00:00:00Z',
      },
    ],
    activeCount: 1,
    stagedCount: 0,
  },
  callbackCredentials: {
    credentials: [
      {
        id: 'cb-1',
        label: 'Callback Prod',
        maskedKeyPrefix: 'kdi_live_1234...',
        signingSecretFingerprint: 'abcd',
        status: 'ACTIVE',
        createdAt: '2026-12-01T00:00:00Z',
      },
    ],
    activeCount: 1,
    envFallbackConfigured: false,
  },
  studioClientConfig: {
    studioBaseUrl: null,
    studioBaseUrlConfigured: true,
    studioBaseUrlSource: 'ENV',
    studioBaseUrlError: null,
    studioApiKeyConfigured: true,
    maskedStudioApiKeyPrefix: 'kdg_live_1234...',
    studioApiKeySource: 'KUSH_DENTAL_OWNED',
    legacyStudioKeyAllowed: false,
    hasStagedOutboundKey: false,
    maskedStagedKeyPrefix: null,
    updatedAt: '2026-12-01T00:00:00Z',
    ...overrides,
  },
  outboundKeyReady: true,
  stagedOutboundKeyReady: false,
  callbackReady: true,
  studioReady: true,
});

describe('ImageStudioSettings — Studio Base URL Override & Server Fallback', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('displays "Using server-configured default URL" and empty input when source is ENV without leaking env IP', async () => {
    vi.mocked(apiClient).mockResolvedValueOnce(makeSettingsPayload());

    const { container } = render(
      <MemoryRouter>
        <ImageStudioSettings />
      </MemoryRouter>
    );

    const status = await screen.findByTestId('studio-base-url-status');
    expect(status).toHaveTextContent('Using server-configured default URL');

    const input = screen.getByLabelText(/Image Generator Studio Base URL/i) as HTMLInputElement;
    expect(input.value).toBe('');
    expect(input.placeholder).not.toContain('129.225.86.100');
    expect(container.innerHTML).not.toContain('129.225.86.100');
    expect(screen.queryByTestId('clear-studio-base-url-btn')).not.toBeInTheDocument();
  });

  it('allows entering a dashboard override URL and clearing it back to server-configured default', async () => {
    const dbPayload = makeSettingsPayload({
      studioBaseUrl: 'https://studio.example.com',
      studioBaseUrlSource: 'DATABASE',
    });
    const envPayload = makeSettingsPayload({
      studioBaseUrl: null,
      studioBaseUrlSource: 'ENV',
    });

    vi.mocked(apiClient)
      // Initial load: ENV fallback active
      .mockResolvedValueOnce(envPayload)
      // PUT override
      .mockResolvedValueOnce(dbPayload.studioClientConfig)
      // Reload after save
      .mockResolvedValueOnce(dbPayload)
      // PUT clear override (null)
      .mockResolvedValueOnce(envPayload.studioClientConfig)
      // Reload after clear
      .mockResolvedValueOnce(envPayload);

    render(
      <MemoryRouter>
        <ImageStudioSettings />
      </MemoryRouter>
    );

    await screen.findByTestId('studio-base-url-status');

    const input = screen.getByLabelText(/Image Generator Studio Base URL/i) as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'https://studio.example.com' } });
    fireEvent.click(screen.getByTestId('save-studio-config-btn'));

    await waitFor(() => {
      expect(apiClient).toHaveBeenCalledWith(
        '/api/v1/integrations/image-studio/studio-config',
        expect.objectContaining({
          method: 'PUT',
          data: { studioBaseUrl: 'https://studio.example.com' },
        })
      );
    });

    await waitFor(() => {
      expect(screen.getByTestId('studio-base-url-status')).toHaveTextContent('https://studio.example.com');
    });

    // Clear via Clear Override button
    fireEvent.click(screen.getByTestId('clear-studio-base-url-btn'));

    await waitFor(() => {
      expect(apiClient).toHaveBeenCalledWith(
        '/api/v1/integrations/image-studio/studio-config',
        expect.objectContaining({
          method: 'PUT',
          data: { studioBaseUrl: null },
        })
      );
    });

    await waitFor(() => {
      expect(screen.getByTestId('studio-base-url-status')).toHaveTextContent(
        'Using server-configured default URL'
      );
    });
    expect(input.value).toBe('');
  });

  it('clearing the input text and submitting saves null override and switches to server default', async () => {
    const dbPayload = makeSettingsPayload({
      studioBaseUrl: 'https://override.example.com',
      studioBaseUrlSource: 'DATABASE',
    });
    const envPayload = makeSettingsPayload({
      studioBaseUrl: null,
      studioBaseUrlSource: 'ENV',
    });

    vi.mocked(apiClient)
      .mockResolvedValueOnce(dbPayload)
      .mockResolvedValueOnce(envPayload.studioClientConfig)
      .mockResolvedValueOnce(envPayload);

    render(
      <MemoryRouter>
        <ImageStudioSettings />
      </MemoryRouter>
    );

    const input = (await screen.findByLabelText(/Image Generator Studio Base URL/i)) as HTMLInputElement;
    expect(input.value).toBe('https://override.example.com');

    fireEvent.change(input, { target: { value: '   ' } });
    fireEvent.click(screen.getByTestId('save-studio-config-btn'));

    await waitFor(() => {
      expect(apiClient).toHaveBeenCalledWith(
        '/api/v1/integrations/image-studio/studio-config',
        expect.objectContaining({
          method: 'PUT',
          data: { studioBaseUrl: null },
        })
      );
    });

    await waitFor(() => {
      expect(screen.getByTestId('studio-base-url-status')).toHaveTextContent(
        'Using server-configured default URL'
      );
    });
    expect(input.value).toBe('');
  });
});
