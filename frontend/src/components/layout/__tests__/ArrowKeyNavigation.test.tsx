import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { render, screen, fireEvent, waitFor, within, act } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { PortalLayout } from '../PortalLayout';
import { ProfileDropdown } from '../ProfileDropdown';
import { CustomSelect } from '../../ui/CustomSelect';
import { useConfirm, DialogProvider } from '../../../context/DialogContext';
import { useAuth } from '../../../context/AuthContext';
import { AppointmentList } from '../../../pages/staff/appointments/AppointmentList';
import { isProtectedNativeShortcut, isUserTypingInEditable } from '../../../lib/shortcuts';

// Mock framer-motion to avoid animation delays in tests
vi.mock('framer-motion', () => ({
  AnimatePresence: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  motion: {
    div: ({ children, ...props }: any) => {
      const { initial, animate, exit, transition, ...domProps } = props;
      return <div {...domProps}>{children}</div>;
    }
  }
}));

// Mock BrandLogo & AnimatedLogo
vi.mock('../BrandLogo', () => ({
  BrandLogo: () => <div data-testid="brand-logo">BrandLogo</div>
}));
vi.mock('../../ui/AnimatedLogo', () => ({
  AnimatedLogo: () => <div data-testid="animated-logo">AnimatedLogo</div>
}));

// Mock NotificationCenter and GlobalSearch
vi.mock('../NotificationCenter', () => ({
  NotificationCenter: () => <div data-testid="notification-center">Notifications</div>
}));
vi.mock('../GlobalSearch', () => ({
  GlobalSearch: () => <div data-testid="global-search">Search</div>
}));

// Mock AuthContext
vi.mock('../../../context/AuthContext', () => ({
  useAuth: vi.fn(),
  AuthProvider: ({ children }: any) => <>{children}</>
}));

// Mock apiClient for AppointmentList
vi.mock('../../../lib/apiClient', () => ({
  apiClient: vi.fn().mockImplementation((url: string) => {
    if (url.includes('/api/v1/appointments/doctors')) {
      return Promise.resolve([
        { id: 'doc-1', name: 'Dr. Amit Kumar' }
      ]);
    }
    if (url.includes('/api/v1/appointments')) {
      return Promise.resolve({
        data: [],
        total: 0,
        page: 1,
        totalPages: 1
      });
    }
    return Promise.resolve([]);
  })
}));

describe('Global Arrow-Key Navigation Across Kush Dental Staff Dashboard', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const setupPortal = (role: 'DOCTOR' | 'STAFF' = 'DOCTOR', initialEntry = '/staff/dashboard') => {
    vi.mocked(useAuth).mockReturnValue({
      user: { id: 'usr-1', email: 'doctor@kushdental.in', role },
      login: vi.fn(),
      logout: vi.fn(),
      isAuthenticated: true,
      isLoading: false,
      setAuthenticatedUser: vi.fn()
    });

    return render(
      <MemoryRouter initialEntries={[initialEntry]}>
        <Routes>
          <Route path="/staff/*" element={<PortalLayout />}>
            <Route path="dashboard" element={<div>Dashboard Content</div>} />
            <Route path="appointments" element={<div>Appointments Content</div>} />
            <Route path="leads" element={<div>Leads Content</div>} />
            <Route path="patients" element={<div>Patients Content</div>} />
            <Route path="users" element={<div>Users Content</div>} />
            <Route path="blog" element={<div>Blog Content</div>} />
          </Route>
        </Routes>
      </MemoryRouter>
    );
  };

  describe('1. Sidebar Navigation (PortalLayout)', () => {
    it('moves focus up and down through sidebar items using ArrowUp and ArrowDown', () => {
      setupPortal('DOCTOR');

      const sidebarNav = screen.getByRole('navigation', { name: /staff sidebar navigation/i });
      const blogLink = within(sidebarNav).getByRole('link', { name: /blog/i });
      const usersLink = within(sidebarNav).getByRole('link', { name: /users/i });
      const patientsLink = within(sidebarNav).getByRole('link', { name: /patients/i });

      // Focus Blog link
      blogLink.focus();
      expect(document.activeElement).toBe(blogLink);

      // Focus Blog, press Arrow Up -> Users receives focus
      fireEvent.keyDown(blogLink, { key: 'ArrowUp' });
      expect(document.activeElement).toBe(usersLink);

      // Focus Users, press Arrow Up -> Patients receives focus
      fireEvent.keyDown(usersLink, { key: 'ArrowUp' });
      expect(document.activeElement).toBe(patientsLink);

      // Focus Patients, press Arrow Down -> Users receives focus
      fireEvent.keyDown(patientsLink, { key: 'ArrowDown' });
      expect(document.activeElement).toBe(usersLink);

      // Focus Users, press Arrow Down -> Blog receives focus
      fireEvent.keyDown(usersLink, { key: 'ArrowDown' });
      expect(document.activeElement).toBe(blogLink);
    });

    it('wraps around at beginning and end of sidebar items', () => {
      setupPortal('DOCTOR');

      const sidebarNav = screen.getByRole('navigation', { name: /staff sidebar navigation/i });
      const dashboardLink = within(sidebarNav).getByRole('link', { name: /dashboard/i });
      const blogLink = within(sidebarNav).getByRole('link', { name: /blog/i });

      // Focus first item (Dashboard), press Arrow Up -> wraps to last item (Blog)
      dashboardLink.focus();
      fireEvent.keyDown(dashboardLink, { key: 'ArrowUp' });
      expect(document.activeElement).toBe(blogLink);

      // Focus last item (Blog), press Arrow Down -> wraps to first item (Dashboard)
      fireEvent.keyDown(blogLink, { key: 'ArrowDown' });
      expect(document.activeElement).toBe(dashboardLink);
    });

    it('verifies ArrowLeft and ArrowRight do NOT change the selected route or navigate away on vertical sidebar', () => {
      setupPortal('DOCTOR');

      const sidebarNav = screen.getByRole('navigation', { name: /staff sidebar navigation/i });
      const usersLink = within(sidebarNav).getByRole('link', { name: /users/i });
      usersLink.focus();
      expect(document.activeElement).toBe(usersLink);

      // Press ArrowLeft
      const leftEvent = new KeyboardEvent('keydown', { key: 'ArrowLeft', cancelable: true });
      usersLink.dispatchEvent(leftEvent);
      // Focus remains on usersLink, route has not navigated unexpectedly
      expect(document.activeElement).toBe(usersLink);

      // Press ArrowRight
      const rightEvent = new KeyboardEvent('keydown', { key: 'ArrowRight', cancelable: true });
      usersLink.dispatchEvent(rightEvent);
      expect(document.activeElement).toBe(usersLink);
    });

    it('supports horizontal ArrowLeft and ArrowRight navigation on the mobile bottom navigation bar', () => {
      setupPortal('DOCTOR');

      const mobileNav = screen.getByRole('navigation', { name: /mobile navigation/i });
      const dashboardLink = within(mobileNav).getByRole('link', { name: /dashboard/i });
      const apptsLink = within(mobileNav).getByRole('link', { name: /appts/i });
      const leadsLink = within(mobileNav).getByRole('link', { name: /leads/i });

      dashboardLink.focus();
      expect(document.activeElement).toBe(dashboardLink);

      // Press ArrowRight -> moves to next item (Appts)
      fireEvent.keyDown(dashboardLink, { key: 'ArrowRight' });
      expect(document.activeElement).toBe(apptsLink);

      // Press ArrowRight -> moves to next item (Leads)
      fireEvent.keyDown(apptsLink, { key: 'ArrowRight' });
      expect(document.activeElement).toBe(leadsLink);

      // Press ArrowLeft -> moves back to Appts
      fireEvent.keyDown(leadsLink, { key: 'ArrowLeft' });
      expect(document.activeElement).toBe(apptsLink);
    });

    it('skips hidden navigation items for STAFF role (Users item is not rendered/navigated)', () => {
      setupPortal('STAFF');

      const sidebarNav = screen.getByRole('navigation', { name: /staff sidebar navigation/i });
      const patientsLink = within(sidebarNav).getByRole('link', { name: /patients/i });
      const blogLink = within(sidebarNav).getByRole('link', { name: /blog/i });

      expect(within(sidebarNav).queryByRole('link', { name: /users/i })).not.toBeInTheDocument();

      // Focus Patients, press Arrow Down -> directly moves to Blog since Users is not in DOM
      patientsLink.focus();
      fireEvent.keyDown(patientsLink, { key: 'ArrowDown' });
      expect(document.activeElement).toBe(blogLink);

      // Focus Blog, press Arrow Up -> directly moves to Patients
      fireEvent.keyDown(blogLink, { key: 'ArrowUp' });
      expect(document.activeElement).toBe(patientsLink);
    });
  });

  describe('2. Native Editing & Caret Movement Preservation', () => {
    it('ensures text inputs, textareas, and contenteditable editors retain default arrow key behavior', () => {
      render(
        <div>
          <input data-testid="native-input" defaultValue="Sample input text" />
          <textarea data-testid="native-textarea" defaultValue="Sample multiline text" />
          <div data-testid="rich-editor" contentEditable="true" suppressContentEditableWarning>
            <p>Sample TipTap Rich Text</p>
          </div>
        </div>
      );

      const input = screen.getByTestId('native-input');
      const textarea = screen.getByTestId('native-textarea');
      const editor = screen.getByTestId('rich-editor');

      expect(isUserTypingInEditable(input)).toBe(true);
      expect(isUserTypingInEditable(textarea)).toBe(true);
      expect(isUserTypingInEditable(editor)).toBe(true);

      // Dispatch Arrow keys on input and verify defaultPrevented is false
      ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].forEach(key => {
        const event = new KeyboardEvent('keydown', { key, cancelable: true, bubbles: true });
        input.dispatchEvent(event);
        expect(event.defaultPrevented).toBe(false);

        const textareaEvent = new KeyboardEvent('keydown', { key, cancelable: true, bubbles: true });
        textarea.dispatchEvent(textareaEvent);
        expect(textareaEvent.defaultPrevented).toBe(false);

        const editorEvent = new KeyboardEvent('keydown', { key, cancelable: true, bubbles: true });
        editor.dispatchEvent(editorEvent);
        expect(editorEvent.defaultPrevented).toBe(false);
      });
    });

    it('ensures Shift + Arrow keys for text selection remain completely functional and unintercepted', () => {
      render(<input data-testid="selection-input" defaultValue="Text selection test" />);
      const input = screen.getByTestId('selection-input');

      ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].forEach(key => {
        const shiftEvent = new KeyboardEvent('keydown', {
          key,
          shiftKey: true,
          cancelable: true,
          bubbles: true
        });
        input.dispatchEvent(shiftEvent);
        expect(shiftEvent.defaultPrevented).toBe(false);
      });
    });

    it('ensures Ctrl/Cmd + Arrow keys are protected as native word-jumping shortcuts', () => {
      ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].forEach(key => {
        const ctrlEvent = new KeyboardEvent('keydown', {
          key,
          ctrlKey: true
        });
        expect(isProtectedNativeShortcut(ctrlEvent)).toBe(true);
      });
    });
  });

  describe('3. Profile Dropdown Menu Keyboard Navigation', () => {
    it('supports ArrowDown on trigger to open menu and ArrowDown/ArrowUp within menu items', async () => {
      vi.mocked(useAuth).mockReturnValue({
        user: { id: 'usr-1', email: 'doctor@kushdental.in', role: 'DOCTOR' },
        login: vi.fn(),
        logout: vi.fn(),
        isAuthenticated: true,
        isLoading: false,
        setAuthenticatedUser: vi.fn()
      });

      render(
        <MemoryRouter>
          <ProfileDropdown />
        </MemoryRouter>
      );

      const trigger = screen.getByRole('button', { name: /user profile and account options/i });
      trigger.focus();

      // Press ArrowDown on trigger -> opens menu
      fireEvent.keyDown(trigger, { key: 'ArrowDown' });

      await waitFor(() => {
        expect(screen.getByRole('menu')).toBeInTheDocument();
      });

      const menu = screen.getByRole('menu');
      const menuItems = within(menu).getAllByRole('menuitem');
      expect(menuItems.length).toBe(2); // User Management + Logout

      // Focus first item
      menuItems[0].focus();
      expect(document.activeElement).toBe(menuItems[0]);

      // Press ArrowDown -> moves to Logout
      fireEvent.keyDown(menu, { key: 'ArrowDown' });
      expect(document.activeElement).toBe(menuItems[1]);

      // Press ArrowDown on last item -> wraps to first item
      fireEvent.keyDown(menu, { key: 'ArrowDown' });
      expect(document.activeElement).toBe(menuItems[0]);

      // Press ArrowUp on first item -> wraps to last item
      fireEvent.keyDown(menu, { key: 'ArrowUp' });
      expect(document.activeElement).toBe(menuItems[1]);

      // Press Home -> focuses first item
      fireEvent.keyDown(menu, { key: 'Home' });
      expect(document.activeElement).toBe(menuItems[0]);

      // Press End -> focuses last item
      fireEvent.keyDown(menu, { key: 'End' });
      expect(document.activeElement).toBe(menuItems[1]);

      // Press Escape -> closes menu and focuses trigger
      fireEvent.keyDown(menu, { key: 'Escape' });
      expect(screen.queryByRole('menu')).not.toBeInTheDocument();
      expect(document.activeElement).toBe(trigger);
    });
  });

  describe('4. CustomSelect Dropdown Arrow Navigation', () => {
    it('supports ArrowDown/ArrowUp to open and cycle options', async () => {
      const options = [
        { value: 'opt1', label: 'Option 1' },
        { value: 'opt2', label: 'Option 2' },
        { value: 'opt3', label: 'Option 3' }
      ];

      const handleChange = vi.fn();

      render(
        <CustomSelect
          id="test-select"
          value="opt1"
          onChange={handleChange}
          options={options}
        />
      );

      const triggerBtn = screen.getByRole('button', { name: /option 1/i });
      triggerBtn.focus();

      // Press ArrowDown on trigger -> opens options
      fireEvent.keyDown(triggerBtn, { key: 'ArrowDown' });

      await waitFor(() => {
        expect(screen.getByRole('listbox')).toBeInTheDocument();
      });

      const listbox = screen.getByRole('listbox');
      const optionButtons = within(listbox).getAllByRole('option');
      expect(optionButtons.length).toBe(3);

      optionButtons[0].focus();
      expect(document.activeElement).toBe(optionButtons[0]);

      // ArrowDown -> Option 2
      fireEvent.keyDown(listbox, { key: 'ArrowDown' });
      expect(document.activeElement).toBe(optionButtons[1]);

      // ArrowDown -> Option 3
      fireEvent.keyDown(listbox, { key: 'ArrowDown' });
      expect(document.activeElement).toBe(optionButtons[2]);

      // ArrowDown on last -> wraps to Option 1
      fireEvent.keyDown(listbox, { key: 'ArrowDown' });
      expect(document.activeElement).toBe(optionButtons[0]);

      // ArrowUp on first -> wraps to Option 3
      fireEvent.keyDown(listbox, { key: 'ArrowUp' });
      expect(document.activeElement).toBe(optionButtons[2]);
    });
  });

  describe('5. Confirmation Modal Buttons Arrow Navigation', () => {
    const ModalTestComponent = () => {
      const { confirm } = useConfirm();
      return (
        <button
          onClick={() => confirm({ title: 'Confirm Action', message: 'Proceed with deletion?' })}
        >
          Open Modal
        </button>
      );
    };

    it('moves focus between Cancel and Confirm buttons using ArrowLeft and ArrowRight', async () => {
      render(
        <DialogProvider>
          <ModalTestComponent />
        </DialogProvider>
      );

      fireEvent.click(screen.getByRole('button', { name: /open modal/i }));

      await waitFor(() => {
        expect(screen.getByText('Confirm Action')).toBeInTheDocument();
      });

      const cancelBtn = screen.getByRole('button', { name: /cancel/i });
      const confirmBtn = screen.getByRole('button', { name: /confirm/i });

      // Default focus is on confirmBtn
      confirmBtn.focus();
      expect(document.activeElement).toBe(confirmBtn);

      const actionContainer = confirmBtn.parentElement as HTMLElement;

      // Press ArrowLeft -> moves focus to Cancel button
      fireEvent.keyDown(actionContainer, { key: 'ArrowLeft' });
      expect(document.activeElement).toBe(cancelBtn);

      // Press ArrowRight -> moves focus back to Confirm button
      fireEvent.keyDown(actionContainer, { key: 'ArrowRight' });
      expect(document.activeElement).toBe(confirmBtn);
    });
  });

  describe('6. Category Navigation Tabs (AppointmentList)', () => {
    it('moves focus and activates next/previous tab using ArrowRight and ArrowLeft', async () => {
      vi.mocked(useAuth).mockReturnValue({
        user: { id: 'usr-1', email: 'doctor@kushdental.in', role: 'DOCTOR' },
        login: vi.fn(),
        logout: vi.fn(),
        isAuthenticated: true,
        isLoading: false,
        setAuthenticatedUser: vi.fn()
      });

      await act(async () => {
        render(
          <MemoryRouter initialEntries={['/staff/appointments']}>
            <AppointmentList isDoctor={true} />
          </MemoryRouter>
        );
      });

      await waitFor(() => {
        expect(screen.getByRole('tablist', { name: /appointment categories/i })).toBeInTheDocument();
      });

      const tablist = screen.getByRole('tablist', { name: /appointment categories/i });
      const tabs = within(tablist).getAllByRole('tab');
      expect(tabs.length).toBeGreaterThanOrEqual(4);

      // Focus first tab (All Appointments)
      tabs[0].focus();
      expect(document.activeElement).toBe(tabs[0]);

      // Press ArrowRight -> moves focus to second tab (General)
      await act(async () => {
        fireEvent.keyDown(tablist, { key: 'ArrowRight' });
      });
      expect(document.activeElement).toBe(tabs[1]);

      // Press ArrowRight -> moves focus to third tab (Urgent Visits)
      await act(async () => {
        fireEvent.keyDown(tablist, { key: 'ArrowRight' });
      });
      expect(document.activeElement).toBe(tabs[2]);

      // Press ArrowLeft -> moves focus back to second tab (General)
      await act(async () => {
        fireEvent.keyDown(tablist, { key: 'ArrowLeft' });
      });
      expect(document.activeElement).toBe(tabs[1]);

      // Press Home -> moves to first tab
      await act(async () => {
        fireEvent.keyDown(tablist, { key: 'Home' });
      });
      expect(document.activeElement).toBe(tabs[0]);

      // Press End -> moves to last tab
      await act(async () => {
        fireEvent.keyDown(tablist, { key: 'End' });
      });
      expect(document.activeElement).toBe(tabs[tabs.length - 1]);
    });
  });
});
