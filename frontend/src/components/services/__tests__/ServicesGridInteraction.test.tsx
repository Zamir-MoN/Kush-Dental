import { describe, it, expect, vi, beforeEach } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ServicesGrid } from '../ServicesGrid';
import { usePatientAuth } from '../../../context/PatientAuthContext';

vi.mock('../../../context/PatientAuthContext', () => ({
  usePatientAuth: vi.fn(() => ({ isAuthenticated: false })),
}));

vi.mock('../../../hooks/useGsap', () => ({
  useScrollReveal: vi.fn(),
}));

describe('ServicesGrid Card Interaction & Button Redesign', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    (usePatientAuth as any).mockReturnValue({ isAuthenticated: false });
  });

  it('1. Completely removes standalone PREVIEW button from every card', () => {
    render(
      <MemoryRouter>
        <ServicesGrid />
      </MemoryRouter>
    );

    // No standalone PREVIEW buttons should exist in the document
    const previewButtons = screen.queryAllByRole('button', { name: /^preview/i });
    expect(previewButtons.length).toBe(0);
    expect(screen.queryByText('PREVIEW')).not.toBeInTheDocument();
  });

  it('2. Every card displays exactly two primary actions: BOOK and VIEW DETAILS', () => {
    render(
      <MemoryRouter>
        <ServicesGrid />
      </MemoryRouter>
    );

    // Find all BOOK links
    const bookLinks = screen.getAllByRole('link', { name: /^book appointment for/i });
    expect(bookLinks.length).toBe(12); // 12 services in all services

    // Find all VIEW DETAILS links
    const detailLinks = screen.getAllByRole('link', { name: /^view treatment details for/i });
    expect(detailLinks.length).toBe(12);

    // Verify first card has both actions
    expect(bookLinks[0]).toHaveTextContent('BOOK');
    expect(detailLinks[0]).toHaveTextContent('VIEW DETAILS');
    expect(detailLinks[0].getAttribute('href')).toBe('/services/dental-implants');
  });

  it('3. Clicking anywhere on the service card opens its preview modal', async () => {
    render(
      <MemoryRouter>
        <ServicesGrid />
      </MemoryRouter>
    );

    // Modal is initially not present
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    // Click on the first service card title
    const firstTitle = screen.getByText('Dental Implants');
    fireEvent.click(firstTitle);

    // Modal should now be open with dialog role
    await waitFor(() => {
      const modal = screen.getByRole('dialog');
      expect(modal).toBeInTheDocument();
      expect(screen.getByRole('heading', { level: 2, name: 'Dental Implants' })).toBeInTheDocument();
      expect(screen.getByText('Key Clinical Advantages')).toBeInTheDocument();
    });

    // Close modal
    const closeBtn = screen.getByRole('button', { name: /close modal/i });
    fireEvent.click(closeBtn);

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
  });

  it('4. Clicking the service image opens the preview modal', async () => {
    render(
      <MemoryRouter>
        <ServicesGrid />
      </MemoryRouter>
    );

    const firstImage = screen.getByAltText('Dental Implants');
    fireEvent.click(firstImage);

    await waitFor(() => {
      expect(screen.getByRole('dialog')).toBeInTheDocument();
      expect(screen.getByRole('heading', { level: 2, name: 'Dental Implants' })).toBeInTheDocument();
    });
  });

  it('5. Clicking BOOK does NOT open the preview modal', () => {
    render(
      <MemoryRouter>
        <ServicesGrid />
      </MemoryRouter>
    );

    const firstBookBtn = screen.getAllByRole('link', { name: /^book appointment for/i })[0];
    fireEvent.click(firstBookBtn);

    // Modal must NOT be opened
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('6. Clicking VIEW DETAILS does NOT open the preview modal', () => {
    render(
      <MemoryRouter>
        <ServicesGrid />
      </MemoryRouter>
    );

    const firstDetailsBtn = screen.getAllByRole('link', { name: /^view treatment details for/i })[0];
    fireEvent.click(firstDetailsBtn);

    // Modal must NOT be opened
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('7. Keyboard accessibility: Enter or Space on card container opens preview', async () => {
    render(
      <MemoryRouter>
        <ServicesGrid />
      </MemoryRouter>
    );

    const cardContainers = screen.getAllByRole('region');
    expect(cardContainers.length).toBeGreaterThan(0);

    // Pressing Enter directly on card container opens modal
    fireEvent.keyDown(cardContainers[0], { key: 'Enter', code: 'Enter' });

    await waitFor(() => {
      expect(screen.getByRole('dialog')).toBeInTheDocument();
    });

    // Close modal
    fireEvent.click(screen.getByRole('button', { name: /close modal/i }));

    // Pressing Space directly on card container opens modal
    fireEvent.keyDown(cardContainers[0], { key: ' ', code: 'Space' });

    await waitFor(() => {
      expect(screen.getByRole('dialog')).toBeInTheDocument();
    });
  });

  it('8. Buttons remain independently keyboard accessible without opening preview', () => {
    render(
      <MemoryRouter>
        <ServicesGrid />
      </MemoryRouter>
    );

    const firstBookBtn = screen.getAllByRole('link', { name: /^book appointment for/i })[0];
    fireEvent.keyDown(firstBookBtn, { key: 'Enter', code: 'Enter' });

    // Modal must NOT be opened
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    const firstDetailsBtn = screen.getAllByRole('link', { name: /^view treatment details for/i })[0];
    fireEvent.keyDown(firstDetailsBtn, { key: 'Enter', code: 'Enter' });

    // Modal must NOT be opened
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('9. Consistent layout and behavior across categories (Surgical, Cosmetic, Restorative)', async () => {
    render(
      <MemoryRouter>
        <ServicesGrid />
      </MemoryRouter>
    );

    // Switch to Surgical
    const surgicalPill = screen.getByRole('button', { name: /^surgical/i });
    fireEvent.click(surgicalPill);

    await waitFor(() => {
      const surgicalBooks = screen.getAllByRole('link', { name: /^book appointment for/i });
      expect(surgicalBooks.length).toBe(3);
      const surgicalDetails = screen.getAllByRole('link', { name: /^view treatment details for/i });
      expect(surgicalDetails.length).toBe(3);
    });

    // Switch to Cosmetic
    const cosmeticPill = screen.getByRole('button', { name: /^cosmetic/i });
    fireEvent.click(cosmeticPill);

    await waitFor(() => {
      const cosmeticBooks = screen.getAllByRole('link', { name: /^book appointment for/i });
      expect(cosmeticBooks.length).toBe(3);
      const cosmeticDetails = screen.getAllByRole('link', { name: /^view treatment details for/i });
      expect(cosmeticDetails.length).toBe(3);
    });
  });
});
