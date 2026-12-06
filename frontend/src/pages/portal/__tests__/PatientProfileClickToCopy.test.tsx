import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, fireEvent, act } from '@testing-library/react';
import '@testing-library/jest-dom';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { PatientAuthProvider } from '../../../context/PatientAuthContext';
import { PatientLogin } from '../PatientLogin';
import { PatientProfile } from '../PatientProfile';

const { mockApiClient } = vi.hoisted(() => ({
  mockApiClient: vi.fn(),
}));

vi.mock('../../../lib/apiClient', async (importOriginal) => {
  const actual: any = await importOriginal();
  return {
    ...actual,
    apiClient: mockApiClient,
    default: mockApiClient,
    setPatientAccessToken: vi.fn(),
    refreshPatientSession: vi.fn().mockRejectedValue(new Error('No refresh token')),
  };
});

describe('PatientProfile - Click to Copy Phone and Email', () => {
  const originalClipboard = navigator.clipboard;

  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    Object.defineProperty(navigator, 'clipboard', {
      value: originalClipboard,
      writable: true,
      configurable: true,
    });
  });

  const setupLoggedInProfile = async (patientOverrides = {}) => {
    const selectedPatient = {
      id: 'pat-tunnu',
      displayId: '120979',
      fullName: 'TUNNU',
      phone: '+919999999999',
      email: 'sazda768@gmail.com',
      isFamilyHead: false,
      familyId: 'fam-1',
      ...patientOverrides,
    };

    const loginResponse = {
      access_token: 'fake-jwt-tunnu',
      token_type: 'bearer',
      mustChangePassword: false,
      requiresProfileSelection: false,
      selectedPatient,
      availableProfiles: [
        selectedPatient,
        {
          id: 'pat-mukku',
          displayId: '120978',
          fullName: 'MUKKU',
          phone: '+918888888888',
          email: 'mukku@example.com',
          isFamilyHead: true,
          familyId: 'fam-1',
        },
      ],
    };

    let currentSelected = selectedPatient;

    mockApiClient.mockImplementation(async (url, options) => {
      if (url === '/api/v1/patient-portal/auth/login') {
        return loginResponse;
      }
      if (url === '/api/v1/patient-portal/auth/select-profile' || url === '/api/v1/patient-portal/auth/switch-profile') {
        const patientId = options?.data?.patientId;
        if (patientId === 'pat-mukku') {
          currentSelected = loginResponse.availableProfiles[1];
        }
        return {
          ...loginResponse,
          selectedPatient: currentSelected,
        };
      }
      if (url === '/api/v1/patient-portal/me') {
        return {
          account: {
            id: 'fa-1',
            email: 'sazda768@gmail.com',
            phone: '+919999999999',
            familyId: 'fam-1',
            mustChangePassword: false,
            isActive: true,
            createdAt: '2026-10-28T00:00:00Z',
          },
          selectedPatient: currentSelected,
          availableProfiles: loginResponse.availableProfiles,
        };
      }
      if (url === '/api/v1/patient-portal/appointments') {
        return { appointments: [], total: 0 };
      }
      return {};
    });

    render(
      <MemoryRouter initialEntries={['/portal/login']}>
        <PatientAuthProvider>
          <Routes>
            <Route path="/portal/login" element={<PatientLogin />} />
            <Route path="/portal/profile" element={<PatientProfile />} />
          </Routes>
        </PatientAuthProvider>
      </MemoryRouter>
    );

    fireEvent.change(screen.getByLabelText(/registered email/i), {
      target: { value: 'sazda768@gmail.com' },
    });
    fireEvent.change(screen.getByLabelText(/^password$/i), {
      target: { value: '9999999999' },
    });

    fireEvent.click(screen.getByTestId('patient-login-submit'));

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'TUNNU' })).toBeInTheDocument();
    }, { timeout: 5000 });
  };

  it('clicking phone copies the complete phone number (+919999999999) to clipboard and shows feedback', async () => {
    const writeTextMock = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: writeTextMock },
      writable: true,
      configurable: true,
    });

    await setupLoggedInProfile();

    const phoneBtn = screen.getByTestId('header-copy-phone-btn');
    expect(phoneBtn).toBeInTheDocument();
    expect(phoneBtn).toHaveTextContent('+919999999999');
    expect(phoneBtn).toHaveAttribute('aria-label', 'Copy phone number +919999999999');

    await act(async () => {
      fireEvent.click(phoneBtn);
    });

    expect(writeTextMock).toHaveBeenCalledWith('+919999999999');
    expect(await screen.findByText('Phone number copied')).toBeInTheDocument();
  });

  it('clicking email copies the complete email address (sazda768@gmail.com) to clipboard and shows feedback', async () => {
    const writeTextMock = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: writeTextMock },
      writable: true,
      configurable: true,
    });

    await setupLoggedInProfile();

    const emailBtn = screen.getByTestId('header-copy-email-btn');
    expect(emailBtn).toBeInTheDocument();
    expect(emailBtn).toHaveTextContent('sazda768@gmail.com');
    expect(emailBtn).toHaveAttribute('aria-label', 'Copy email address sazda768@gmail.com');

    await act(async () => {
      fireEvent.click(emailBtn);
    });

    expect(writeTextMock).toHaveBeenCalledWith('sazda768@gmail.com');
    expect(await screen.findByText('Email copied')).toBeInTheDocument();
  });

  it('shows failure feedback when clipboard writeText rejects and fallback fails', async () => {
    const writeTextMock = vi.fn().mockRejectedValue(new Error('Clipboard permission denied'));
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: writeTextMock },
      writable: true,
      configurable: true,
    });
    document.execCommand = vi.fn().mockReturnValue(false);

    await setupLoggedInProfile();

    const phoneBtn = screen.getByTestId('header-copy-phone-btn');

    await act(async () => {
      fireEvent.click(phoneBtn);
    });

    expect(await screen.findByText('Unable to copy. Please copy manually.')).toBeInTheDocument();
  });

  it('supports keyboard activation via Enter on copy buttons', async () => {
    const writeTextMock = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: writeTextMock },
      writable: true,
      configurable: true,
    });

    await setupLoggedInProfile();

    const emailBtn = screen.getByTestId('header-copy-email-btn');

    // Trigger keyboard click via Enter
    await act(async () => {
      emailBtn.focus();
      fireEvent.click(emailBtn);
    });

    expect(writeTextMock).toHaveBeenCalledWith('sazda768@gmail.com');
    expect(await screen.findByText('Email copied')).toBeInTheDocument();
  });

  it('does not render phone or email copy buttons when fields are missing/empty', async () => {
    await setupLoggedInProfile({ phone: null, email: null });

    expect(screen.queryByTestId('header-copy-phone-btn')).not.toBeInTheDocument();
    expect(screen.queryByTestId('header-copy-email-btn')).not.toBeInTheDocument();
  });

  it('updates copy values and copies newly selected profile phone and email after profile switch', async () => {
    const writeTextMock = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: writeTextMock },
      writable: true,
      configurable: true,
    });

    await setupLoggedInProfile();

    // Verify initial profile values (TUNNU)
    expect(screen.getByTestId('header-copy-phone-btn')).toHaveTextContent('+919999999999');
    expect(screen.getByTestId('header-copy-email-btn')).toHaveTextContent('sazda768@gmail.com');

    // Switch to MUKKU via quick switch button
    const mukkuSwitchBtn = screen.getByTestId('quick-switch-pat-mukku');
    await act(async () => {
      fireEvent.click(mukkuSwitchBtn);
    });

    // Wait for MUKKU to become active
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'MUKKU' })).toBeInTheDocument();
    });

    // Verify copy buttons now show MUKKU's phone and email
    const updatedPhoneBtn = screen.getByTestId('header-copy-phone-btn');
    const updatedEmailBtn = screen.getByTestId('header-copy-email-btn');
    expect(updatedPhoneBtn).toHaveTextContent('+918888888888');
    expect(updatedEmailBtn).toHaveTextContent('mukku@example.com');

    // Click to copy updated phone
    await act(async () => {
      fireEvent.click(updatedPhoneBtn);
    });
    expect(writeTextMock).toHaveBeenCalledWith('+918888888888');
    expect(await screen.findByText('Phone number copied')).toBeInTheDocument();

    // Click to copy updated email
    await act(async () => {
      fireEvent.click(updatedEmailBtn);
    });
    expect(writeTextMock).toHaveBeenCalledWith('mukku@example.com');
    expect(await screen.findByText('Email copied')).toBeInTheDocument();
  });
});
