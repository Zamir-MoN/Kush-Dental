import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { NotificationCenter } from '../NotificationCenter';
import { apiClient } from '../../../lib/apiClient';

vi.mock('../../../lib/apiClient', () => ({
  apiClient: vi.fn()
}));

const mockNavigate = vi.fn();
vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual('react-router-dom');
  return {
    ...actual,
    useNavigate: () => mockNavigate
  };
});

describe('NotificationCenter Component', () => {
  const mockNotificationsResponse = {
    total: 3,
    unreadCount: 2,
    skip: 0,
    limit: 50,
    data: [
      {
        id: '11111111-1111-1111-1111-111111111111',
        recipientId: 'user-1',
        type: 'APPOINTMENT',
        priority: 'NORMAL',
        title: 'New Appointment Request',
        message: 'Amit Sharma requested booking for Root Canal.',
        link: '/staff/appointments/apt-1',
        isRead: false,
        readAt: null,
        isDismissed: false,
        dismissedAt: null,
        createdAt: new Date(Date.now() - 5 * 60 * 1000).toISOString(),
        entityType: 'Appointment',
        entityId: 'apt-1'
      },
      {
        id: '22222222-2222-2222-2222-222222222222',
        recipientId: 'user-1',
        type: 'URGENT',
        priority: 'URGENT',
        title: 'Active Urgent Visit',
        message: 'Urgent visit requested by Rahul Verma: Severe toothache.',
        link: '/staff/urgent-visits',
        isRead: false,
        readAt: null,
        isDismissed: false,
        dismissedAt: null,
        createdAt: new Date(Date.now() - 10 * 60 * 1000).toISOString(),
        entityType: 'Lead',
        entityId: 'lead-1'
      },
      {
        id: '33333333-3333-3333-3333-333333333333',
        recipientId: 'user-1',
        type: 'LEAD',
        priority: 'NORMAL',
        title: 'New Patient Lead',
        message: 'Inquiry received from Priya Singh (Teeth Whitening).',
        link: '/staff/leads',
        isRead: true,
        readAt: new Date(Date.now() - 20 * 60 * 1000).toISOString(),
        isDismissed: false,
        dismissedAt: null,
        createdAt: new Date(Date.now() - 30 * 60 * 1000).toISOString(),
        entityType: 'Lead',
        entityId: 'lead-2'
      }
    ]
  };

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(apiClient).mockResolvedValue(mockNotificationsResponse);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  const renderComponent = () => {
    return render(
      <MemoryRouter>
        <NotificationCenter />
      </MemoryRouter>
    );
  };

  it('renders the bell button with unread count badge from server', async () => {
    renderComponent();

    await waitFor(() => {
      expect(apiClient).toHaveBeenCalledWith(
        expect.stringContaining('/api/v1/notifications?tab=ALL')
      );
    });

    const badge = await screen.findByText('2');
    expect(badge).toBeInTheDocument();
  });

  it('opens dropdown and displays loaded notifications on click', async () => {
    renderComponent();

    const bellButton = screen.getByRole('button', { name: /view clinic notifications/i });
    fireEvent.click(bellButton);

    expect(await screen.findByText('New Appointment Request')).toBeInTheDocument();
    expect(screen.getByText('Active Urgent Visit')).toBeInTheDocument();
    expect(screen.getByText('New Patient Lead')).toBeInTheDocument();
    expect(screen.getByText('2 New')).toBeInTheDocument();
  });

  it('does NOT contain the fabricated HIPAA compliance notice', async () => {
    renderComponent();

    const bellButton = screen.getByRole('button', { name: /view clinic notifications/i });
    fireEvent.click(bellButton);

    await screen.findByText('New Appointment Request');
    expect(screen.queryByText(/HIPAA/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Daily encrypted access log verified/i)).not.toBeInTheDocument();
  });

  it('switches tabs and requests filtered notifications from the server', async () => {
    renderComponent();

    const bellButton = screen.getByRole('button', { name: /view clinic notifications/i });
    fireEvent.click(bellButton);

    await screen.findByText('New Appointment Request');

    // Click Unread tab
    const unreadTab = screen.getByRole('button', { name: /unread/i });
    fireEvent.click(unreadTab);

    await waitFor(() => {
      expect(apiClient).toHaveBeenCalledWith(
        expect.stringContaining('/api/v1/notifications?tab=UNREAD')
      );
    });

    // Click Urgent tab
    const urgentTab = screen.getByRole('button', { name: /urgent/i });
    fireEvent.click(urgentTab);

    await waitFor(() => {
      expect(apiClient).toHaveBeenCalledWith(
        expect.stringContaining('/api/v1/notifications?tab=URGENT')
      );
    });
  });

  it('marks a single notification as read on click and navigates', async () => {
    vi.mocked(apiClient).mockImplementation(async (url, options) => {
      if (url.includes('/read') && options?.method === 'PATCH') {
        return { success: true };
      }
      return mockNotificationsResponse;
    });

    renderComponent();

    const bellButton = screen.getByRole('button', { name: /view clinic notifications/i });
    fireEvent.click(bellButton);

    const aptNotif = await screen.findByText('New Appointment Request');
    fireEvent.click(aptNotif);

    expect(apiClient).toHaveBeenCalledWith(
      '/api/v1/notifications/11111111-1111-1111-1111-111111111111/read',
      { method: 'PATCH' }
    );
    expect(mockNavigate).toHaveBeenCalledWith('/staff/appointments/apt-1');
  });

  it('marks all notifications as read via Mark read button', async () => {
    vi.mocked(apiClient).mockImplementation(async (url, options) => {
      if (url === '/api/v1/notifications/read-all' && options?.method === 'POST') {
        return { success: true, count: 2 };
      }
      return mockNotificationsResponse;
    });

    renderComponent();

    const bellButton = screen.getByRole('button', { name: /view clinic notifications/i });
    fireEvent.click(bellButton);

    const markAllBtn = await screen.findByTitle('Mark all notifications as read');
    fireEvent.click(markAllBtn);

    expect(apiClient).toHaveBeenCalledWith(
      '/api/v1/notifications/read-all',
      { method: 'POST' }
    );
  });

  it('dismisses a notification via dismissal button', async () => {
    vi.mocked(apiClient).mockImplementation(async (url, options) => {
      if (url.includes('/dismiss') && options?.method === 'PATCH') {
        return { success: true };
      }
      return mockNotificationsResponse;
    });

    renderComponent();

    const bellButton = screen.getByRole('button', { name: /view clinic notifications/i });
    fireEvent.click(bellButton);

    const dismissBtns = await screen.findAllByTitle('Dismiss notification');
    fireEvent.click(dismissBtns[0]);

    expect(apiClient).toHaveBeenCalledWith(
      '/api/v1/notifications/11111111-1111-1111-1111-111111111111/dismiss',
      { method: 'PATCH' }
    );
  });

  it('retains last known notifications when a background refresh fails', async () => {
    renderComponent();

    const bellButton = screen.getByRole('button', { name: /view clinic notifications/i });
    fireEvent.click(bellButton);

    await screen.findByText('New Appointment Request');

    // Simulate network error on subsequent request
    vi.mocked(apiClient).mockRejectedValueOnce(new Error('Network offline'));

    // Trigger refresh via unread tab click
    const unreadTab = screen.getByRole('button', { name: /^unread/i });
    fireEvent.click(unreadTab);

    // Existing notifications must NOT be wiped
    await waitFor(() => {
      expect(screen.getByText('New Appointment Request')).toBeInTheDocument();
      expect(screen.getByText('Active Urgent Visit')).toBeInTheDocument();
      expect(screen.getByText(/reconnecting/i)).toBeInTheDocument();
    });
  });

  it('renders clean empty state when no notifications are returned', async () => {
    vi.mocked(apiClient).mockResolvedValueOnce({
      total: 0,
      unreadCount: 0,
      allCount: 0,
      urgentCount: 0,
      skip: 0,
      limit: 50,
      data: []
    });

    renderComponent();

    const bellButton = screen.getByRole('button', { name: /view clinic notifications/i });
    fireEvent.click(bellButton);

    expect(await screen.findByText('All caught up!')).toBeInTheDocument();
    expect(screen.getByText('No notifications at this time.')).toBeInTheDocument();
  });

  describe('Independent Global Tab Counters (Bug Fix)', () => {
    // Dataset matching the observed issue: 20 Total, 1 Unread, 3 Urgent
    const makeMockItem = (id: string, title: string, isRead: boolean, isUrgent: boolean) => ({
      id,
      recipientId: 'user-1',
      type: isUrgent ? ('URGENT' as const) : ('APPOINTMENT' as const),
      priority: isUrgent ? ('URGENT' as const) : ('NORMAL' as const),
      title,
      message: `Details for ${title}`,
      link: '/staff/dashboard',
      isRead,
      readAt: isRead ? new Date().toISOString() : null,
      isDismissed: false,
      dismissedAt: null,
      createdAt: new Date().toISOString(),
      entityType: 'Appointment',
      entityId: id
    });

    // 1 Unread Urgent item
    const unreadUrgentItem = makeMockItem('item-1', 'Active Urgent Visit 1 (Unread)', false, true);
    // 2 Read Urgent items
    const readUrgentItem1 = makeMockItem('item-2', 'Active Urgent Visit 2 (Read)', true, true);
    const readUrgentItem2 = makeMockItem('item-3', 'Active Urgent Visit 3 (Read)', true, true);
    // 17 Read Normal items
    const other17Items = Array.from({ length: 17 }, (_, i) =>
      makeMockItem(`item-other-${i + 4}`, `General Notification ${i + 4}`, true, false)
    );

    const all20Items = [unreadUrgentItem, readUrgentItem1, readUrgentItem2, ...other17Items];
    const unreadOnlyItems = [unreadUrgentItem];
    const urgent3Items = [unreadUrgentItem, readUrgentItem1, readUrgentItem2];

    const setupTabMock = () => {
      vi.mocked(apiClient).mockImplementation(async (url: string) => {
        if (url.includes('/api/v1/notifications?tab=UNREAD')) {
          return {
            total: 1,
            unreadCount: 1,
            allCount: 20,
            urgentCount: 3,
            skip: 0,
            limit: 50,
            data: unreadOnlyItems
          };
        }
        if (url.includes('/api/v1/notifications?tab=URGENT')) {
          return {
            total: 3,
            unreadCount: 1,
            allCount: 20,
            urgentCount: 3,
            skip: 0,
            limit: 50,
            data: urgent3Items
          };
        }
        // Default: ALL
        return {
          total: 20,
          unreadCount: 1,
          allCount: 20,
          urgentCount: 3,
          skip: 0,
          limit: 50,
          data: all20Items
        };
      });
    };

    it('displays independent global counters: All: 20, Unread: 1, Urgent: 3 across all tabs', async () => {
      setupTabMock();
      renderComponent();

      const bellButton = screen.getByRole('button', { name: /view clinic notifications/i });
      fireEvent.click(bellButton);

      // Verify All tab
      const allTab = await screen.findByRole('button', { name: /^all\s*\d+/i });
      const unreadTab = screen.getByRole('button', { name: /^unread\s*\d+/i });
      const urgentTab = screen.getByRole('button', { name: /^urgent\s*\d+/i });

      expect(allTab).toHaveTextContent('All20');
      expect(unreadTab).toHaveTextContent('Unread1');
      expect(urgentTab).toHaveTextContent('Urgent3');
      expect(screen.getByText('Active Urgent Visit 1 (Unread)')).toBeInTheDocument();
      expect(screen.getByText('General Notification 4')).toBeInTheDocument();

      // Switch to UNREAD tab: counters MUST remain All=20, Unread=1, Urgent=3
      fireEvent.click(unreadTab);

      await waitFor(() => {
        expect(unreadTab).toHaveTextContent('Unread1');
        expect(allTab).toHaveTextContent('All20');
        expect(urgentTab).toHaveTextContent('Urgent3');
      });
      // List should contain only the unread item
      expect(screen.getByText('Active Urgent Visit 1 (Unread)')).toBeInTheDocument();
      expect(screen.queryByText('General Notification 4')).not.toBeInTheDocument();

      // Switch to URGENT tab: counters MUST remain All=20, Unread=1, Urgent=3
      fireEvent.click(urgentTab);

      await waitFor(() => {
        expect(urgentTab).toHaveTextContent('Urgent3');
        expect(allTab).toHaveTextContent('All20');
        expect(unreadTab).toHaveTextContent('Unread1');
      });
      // List should contain all 3 urgent items, but not other general items
      expect(screen.getByText('Active Urgent Visit 1 (Unread)')).toBeInTheDocument();
      expect(screen.getByText('Active Urgent Visit 2 (Read)')).toBeInTheDocument();
      expect(screen.getByText('Active Urgent Visit 3 (Read)')).toBeInTheDocument();
      expect(screen.queryByText('General Notification 4')).not.toBeInTheDocument();

      // Switch back to ALL tab
      fireEvent.click(allTab);
      await waitFor(() => {
        expect(allTab).toHaveTextContent('All20');
        expect(unreadTab).toHaveTextContent('Unread1');
        expect(urgentTab).toHaveTextContent('Urgent3');
      });
      expect(screen.getByText('General Notification 4')).toBeInTheDocument();
    });

    it('tab switching does not mutate read/unread state or call mark-as-read endpoints', async () => {
      setupTabMock();
      renderComponent();

      const bellButton = screen.getByRole('button', { name: /view clinic notifications/i });
      fireEvent.click(bellButton);

      await screen.findByRole('button', { name: /^all\s*\d+/i });

      const unreadTab = screen.getByRole('button', { name: /^unread\s*\d+/i });
      fireEvent.click(unreadTab);

      const urgentTab = screen.getByRole('button', { name: /^urgent\s*\d+/i });
      fireEvent.click(urgentTab);

      // Verify no mutation requests were sent
      const readCalls = vi.mocked(apiClient).mock.calls.filter(call => 
        typeof call[0] === 'string' && (call[0].includes('/read') || call[0].includes('/dismiss'))
      );
      expect(readCalls).toHaveLength(0);
    });

    it('marking an unread notification as read updates global unread count without altering All or Urgent counters', async () => {
      setupTabMock();
      vi.mocked(apiClient).mockImplementation(async (url: string, options) => {
        if (url.includes('/read') && options?.method === 'PATCH') {
          return { success: true };
        }
        return {
          total: 20,
          unreadCount: 1,
          allCount: 20,
          urgentCount: 3,
          skip: 0,
          limit: 50,
          data: all20Items
        };
      });

      renderComponent();

      const bellButton = screen.getByRole('button', { name: /view clinic notifications/i });
      fireEvent.click(bellButton);

      const allTab = await screen.findByRole('button', { name: /^all\s*\d+/i });
      const unreadTab = screen.getByRole('button', { name: /^unread\s*\d+/i });
      const urgentTab = screen.getByRole('button', { name: /^urgent\s*\d+/i });

      expect(allTab).toHaveTextContent('All20');
      expect(unreadTab).toHaveTextContent('Unread1');
      expect(urgentTab).toHaveTextContent('Urgent3');

      // Click the unread item to mark it read (which also closes the popover per UX design)
      const unreadItem = screen.getByText('Active Urgent Visit 1 (Unread)');
      fireEvent.click(unreadItem);

      // Verify bell badge is gone (unreadCount is now 0)
      await waitFor(() => {
        expect(screen.queryByText('1 New')).not.toBeInTheDocument();
      });

      // Re-open popover to check tab counters
      fireEvent.click(bellButton);

      const allTabAfter = await screen.findByRole('button', { name: /^all\s*\d+/i });
      const unreadTabAfter = screen.getByRole('button', { name: /^unread\s*\d+/i });
      const urgentTabAfter = screen.getByRole('button', { name: /^urgent\s*\d+/i });

      expect(unreadTabAfter).toHaveTextContent('Unread0');
      expect(allTabAfter).toHaveTextContent('All20');
      expect(urgentTabAfter).toHaveTextContent('Urgent3');
    });

    it('marking all as read updates unread count to 0 while All and Urgent counters remain stable', async () => {
      vi.mocked(apiClient).mockImplementation(async (url: string, options) => {
        if (url === '/api/v1/notifications/read-all' && options?.method === 'POST') {
          return { success: true, count: 1 };
        }
        return {
          total: 20,
          unreadCount: 1,
          allCount: 20,
          urgentCount: 3,
          skip: 0,
          limit: 50,
          data: all20Items
        };
      });

      renderComponent();

      const bellButton = screen.getByRole('button', { name: /view clinic notifications/i });
      fireEvent.click(bellButton);

      const allTab = await screen.findByRole('button', { name: /^all\s*\d+/i });
      const unreadTab = screen.getByRole('button', { name: /^unread\s*\d+/i });
      const urgentTab = screen.getByRole('button', { name: /^urgent\s*\d+/i });

      expect(allTab).toHaveTextContent('All20');
      expect(unreadTab).toHaveTextContent('Unread1');
      expect(urgentTab).toHaveTextContent('Urgent3');

      const markAllBtn = await screen.findByTitle('Mark all notifications as read');
      fireEvent.click(markAllBtn);

      await waitFor(() => {
        expect(unreadTab).toHaveTextContent('Unread0');
        expect(allTab).toHaveTextContent('All20');
        expect(urgentTab).toHaveTextContent('Urgent3');
      });
    });

    it('updates global counters when fresh data arrives on background refresh', async () => {
      let fetchCount = 0;
      vi.mocked(apiClient).mockImplementation(async () => {
        fetchCount++;
        if (fetchCount === 1) {
          return {
            total: 20,
            unreadCount: 1,
            allCount: 20,
            urgentCount: 3,
            skip: 0,
            limit: 50,
            data: all20Items
          };
        }
        // Simulated new urgent notification arriving: 21 total, 2 unread, 4 urgent
        return {
          total: 21,
          unreadCount: 2,
          allCount: 21,
          urgentCount: 4,
          skip: 0,
          limit: 50,
          data: [
            makeMockItem('new-item', 'Newly Arrived Urgent Notification', false, true),
            ...all20Items
          ]
        };
      });

      renderComponent();

      const bellButton = screen.getByRole('button', { name: /view clinic notifications/i });
      fireEvent.click(bellButton);

      const allTab = await screen.findByRole('button', { name: /^all\s*\d+/i });
      const unreadTab = screen.getByRole('button', { name: /^unread\s*\d+/i });
      const urgentTab = screen.getByRole('button', { name: /^urgent\s*\d+/i });

      expect(allTab).toHaveTextContent('All20');
      expect(unreadTab).toHaveTextContent('Unread1');
      expect(urgentTab).toHaveTextContent('Urgent3');

      // Trigger re-fetch via tab switch
      fireEvent.click(urgentTab);

      await waitFor(() => {
        expect(allTab).toHaveTextContent('All21');
        expect(unreadTab).toHaveTextContent('Unread2');
        expect(urgentTab).toHaveTextContent('Urgent4');
      });
    });

    it('dismissing an unread urgent notification decrements All, Unread, and Urgent counters', async () => {
      vi.mocked(apiClient).mockImplementation(async (url: string, options) => {
        if (url.includes('/dismiss') && options?.method === 'PATCH') {
          return { success: true };
        }
        return {
          total: 20,
          unreadCount: 1,
          allCount: 20,
          urgentCount: 3,
          skip: 0,
          limit: 50,
          data: all20Items
        };
      });

      renderComponent();

      const bellButton = screen.getByRole('button', { name: /view clinic notifications/i });
      fireEvent.click(bellButton);

      const allTab = await screen.findByRole('button', { name: /^all\s*\d+/i });
      const unreadTab = screen.getByRole('button', { name: /^unread\s*\d+/i });
      const urgentTab = screen.getByRole('button', { name: /^urgent\s*\d+/i });

      expect(allTab).toHaveTextContent('All20');
      expect(unreadTab).toHaveTextContent('Unread1');
      expect(urgentTab).toHaveTextContent('Urgent3');

      // Dismiss the first item (which is unread and urgent)
      const dismissBtns = await screen.findAllByTitle('Dismiss notification');
      fireEvent.click(dismissBtns[0]);

      // All: 20 -> 19, Unread: 1 -> 0, Urgent: 3 -> 2
      await waitFor(() => {
        expect(allTab).toHaveTextContent('All19');
        expect(unreadTab).toHaveTextContent('Unread0');
        expect(urgentTab).toHaveTextContent('Urgent2');
      });
    });
  });
});
