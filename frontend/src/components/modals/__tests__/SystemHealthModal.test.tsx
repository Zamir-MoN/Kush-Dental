import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { SystemHealthModal } from '../SystemHealthModal';
import * as apiClientModule from '../../../lib/apiClient';

describe('SystemHealthModal', () => {
  const mockMetrics = {
    status: 'HEALTHY' as const,
    timestamp: '2026-11-11T15:20:00Z',
    components: {
      database: { status: 'healthy' as const, latencyMs: 12.5 },
      redis: { status: 'healthy' as const, latencyMs: 3.2 },
      dispatcher: { status: 'healthy' as const, lastHeartbeat: '2026-11-11T15:19:55Z' },
      worker: { status: 'healthy' as const, lastHeartbeat: '2026-11-11T15:19:55Z' },
      frontend: { status: 'healthy' as const, latencyMs: 45.0, statusCode: 200 }
    },
    resources: {
      disk: {
        totalGb: 96,
        usedGb: 4.5,
        freeGb: 91.5,
        percentUsed: 4.7,
        status: 'healthy' as const
      },
      memory: {
        totalMb: 8000,
        freeMb: 7000,
        percentUsed: 12.5,
        status: 'healthy' as const
      },
      loadAverage: [0.1, 0.05, 0.01],
      cpuCores: 1
    },
    ssl: {
      domain: 'kushdental.in',
      issuer: "Let's Encrypt",
      expiresAt: '2027-01-01T00:00:00Z',
      daysRemaining: 50,
      status: 'valid' as const
    },
    processes: [
      {
        id: 0,
        name: 'kush-dental-backend',
        status: 'online',
        restarts: 0,
        uptimeSeconds: 3600,
        memoryMb: 85.0,
        cpuPercent: 0.5
      }
    ],
    jobMetrics: {
      outbox: { pending: 0, dispatching: 0, dispatched: 0, completed: 5, failed: 0 },
      scheduledBlogs: { scheduledCount: 0 }
    },
    recentErrors: [],
    environment: 'production'
  };

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('does not render when isOpen is false', () => {
    const { container } = render(<SystemHealthModal isOpen={false} onClose={vi.fn()} />);
    expect(container.firstChild).toBeNull();
  });

  it('renders modal header, telemetry badges, and resources when open', async () => {
    vi.spyOn(apiClientModule, 'apiClient').mockResolvedValue(mockMetrics);

    render(<SystemHealthModal isOpen={true} onClose={vi.fn()} />);

    expect(screen.getByText('System Health & Telemetry')).toBeInTheDocument();
    
    await waitFor(() => {
      expect(screen.getByText('PostgreSQL')).toBeInTheDocument();
      expect(screen.getByText('Redis Cache')).toBeInTheDocument();
      expect(screen.getByText('Celery Worker')).toBeInTheDocument();
      expect(screen.getByText('kushdental.in')).toBeInTheDocument();
      expect(screen.getByText('50 days left')).toBeInTheDocument();
      expect(screen.getByText('4.7%')).toBeInTheDocument(); // Disk
      expect(screen.getByText('12.5%')).toBeInTheDocument(); // Memory
    });
  });

  it('switches between tabs and closes on Escape', async () => {
    vi.spyOn(apiClientModule, 'apiClient').mockResolvedValue(mockMetrics);
    const onCloseMock = vi.fn();

    render(<SystemHealthModal isOpen={true} onClose={onCloseMock} />);

    await waitFor(() => {
      expect(screen.getByText(/PM2 Services/i)).toBeInTheDocument();
    });

    // Switch to PM2 Services tab
    fireEvent.click(screen.getByText(/PM2 Services/i));
    expect(screen.getByText('kush-dental-backend')).toBeInTheDocument();

    // Switch to Error Logs tab
    fireEvent.click(screen.getByText(/Error Logs/i));
    expect(screen.getByText('Clean Application Logs')).toBeInTheDocument();

    // Press Escape
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onCloseMock).toHaveBeenCalledTimes(1);
  });
});

