import { describe, it, expect } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { Footer, CLINIC_MAP_URL } from '../Footer';

describe('Footer Component - Clinic Address and Map Location', () => {
  const renderFooter = (initialPath = '/') => {
    return render(
      <MemoryRouter initialEntries={[initialPath]}>
        <Footer />
      </MemoryRouter>
    );
  };

  it('renders the clinic address as a semantic anchor pointing to the exact pinned location', () => {
    renderFooter();

    // The address text is intact
    expect(screen.getByText(/1st Floor, 522, near Ironhill Restaurant, Kaveri Layout, Marathahalli Village, Bengaluru/i)).toBeInTheDocument();

    // Semantic anchor with accessible label
    const addressLink = screen.getByRole('link', {
      name: /open kush dental clinic location in google maps/i,
    });
    expect(addressLink).toBeInTheDocument();
    expect(addressLink.tagName).toBe('A');

    // Uses exact pinned destination derived from Google Maps embed CID
    expect(addressLink).toHaveAttribute('href', CLINIC_MAP_URL);
    expect(CLINIC_MAP_URL).toBe('https://www.google.com/maps?cid=7528605759430659023');

    // Security attributes for external new tab
    expect(addressLink).toHaveAttribute('target', '_blank');
    expect(addressLink).toHaveAttribute('rel', 'noopener noreferrer');
  });

  it('preserves address text and gold location pin icon without visual or layout breakage', () => {
    renderFooter();

    const addressLink = screen.getByRole('link', {
      name: /open kush dental clinic location in google maps/i,
    });

    // Contains text
    expect(addressLink).toHaveTextContent(/1st Floor, 522, near Ironhill Restaurant, Kaveri Layout, Marathahalli Village, Bengaluru/i);

    // Contains SVG location pin with gold brand color
    const pinIcon = addressLink.querySelector('svg');
    expect(pinIcon).toBeInTheDocument();
    expect(pinIcon).toHaveClass('text-[#DCA51B]');
  });

  it('is accessible to keyboard users with proper focus outline styling', () => {
    renderFooter();

    const addressLink = screen.getByRole('link', {
      name: /open kush dental clinic location in google maps/i,
    });

    addressLink.focus();
    expect(document.activeElement).toBe(addressLink);
    expect(addressLink.className).toContain('focus-visible:ring-2');
    expect(addressLink.className).toContain('focus-visible:ring-[#DCA51B]');
  });

  it('preserves phone, email, and legal links alongside the clinic address', () => {
    renderFooter();

    // Phone link
    const phoneLink = screen.getByRole('link', { name: '+91 93411 31921' });
    expect(phoneLink).toHaveAttribute('href', 'tel:+919341131921');

    // Email link
    const emailLink = screen.getByRole('link', { name: 'bhdental23@gmail.com' });
    expect(emailLink).toHaveAttribute('href', 'mailto:bhdental23@gmail.com');

    // Privacy Policy and Terms of Service links
    const privacyLink = screen.getByRole('link', { name: 'Privacy Policy' });
    expect(privacyLink).toHaveAttribute('href', '/privacy-policy');

    const termsLink = screen.getByRole('link', { name: 'Terms of Service' });
    expect(termsLink).toHaveAttribute('href', '/terms-of-service');
  });

  it('renders gracefully at mobile and desktop layout containers', () => {
    const { container } = renderFooter();

    // Check footer wrapper classes
    const footerElem = container.querySelector('footer');
    expect(footerElem).toBeInTheDocument();
    expect(footerElem).toHaveClass('px-4');
    expect(footerElem).toHaveClass('sm:px-6');
    expect(footerElem).toHaveClass('lg:px-12');

    // Address link has flex layout suitable for narrow screens without overflow
    const addressLink = screen.getByRole('link', {
      name: /open kush dental clinic location in google maps/i,
    });
    expect(addressLink).toHaveClass('flex');
    expect(addressLink).toHaveClass('items-start');
    expect(addressLink).toHaveClass('gap-3');
  });

  it('does not render footer on /staff routes', () => {
    const { container } = renderFooter('/staff/dashboard');
    expect(container.firstChild).toBeNull();
  });
});
