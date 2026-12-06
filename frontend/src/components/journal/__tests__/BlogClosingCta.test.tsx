import { describe, it, expect } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { BlogNewsletter, BlogClosingCta } from '../BlogNewsletter';

describe('Blog Closing Section (formerly Newsletter Subscription)', () => {
  const renderComponent = () => {
    return render(
      <MemoryRouter>
        <BlogNewsletter />
      </MemoryRouter>
    );
  };

  it('renders the new blog-focused closing heading and supporting paragraph', () => {
    renderComponent();

    // Verify new educational heading
    expect(screen.getByRole('heading', { level: 3 })).toHaveTextContent(
      /ideas for healthier,\s*more confident smiles\./i
    );

    // Verify new supporting description
    expect(
      screen.getByText(
        /explore practical oral-health guidance, modern treatment insights, and preventive care advice from the kush dental team/i
      )
    ).toBeInTheDocument();
  });

  it('renders the "Explore Our Services" CTA button linking to /services', () => {
    renderComponent();

    const ctaLink = screen.getByRole('link', { name: /explore our services/i });
    expect(ctaLink).toBeInTheDocument();
    expect(ctaLink).toHaveAttribute('href', '/services');
  });

  it('does NOT render any newsletter email input or subscription form', () => {
    renderComponent();

    // No email input
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/email/i)).not.toBeInTheDocument();
    expect(screen.queryByPlaceholderText(/email/i)).not.toBeInTheDocument();

    // No form tag
    const { container } = render(
      <MemoryRouter>
        <BlogNewsletter />
      </MemoryRouter>
    );
    expect(container.querySelector('form')).toBeNull();
    expect(container.querySelector('input')).toBeNull();
  });

  it('does NOT render a Subscribe button or subscription disclaimers', () => {
    renderComponent();

    // No Subscribe button
    expect(screen.queryByRole('button', { name: /subscribe/i })).not.toBeInTheDocument();
    expect(screen.queryByText(/^subscribe$/i)).not.toBeInTheDocument();

    // No spam / unsubscribe text
    expect(screen.queryByText(/no spam/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/unsubscribe at any time/i)).not.toBeInTheDocument();

    // No old promotional newsletter copy
    expect(screen.queryByText(/join 2,400\+/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/stay ahead of modern/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/monthly digest/i)).not.toBeInTheDocument();
  });

  it('exports BlogClosingCta as an alias for backward compatibility', () => {
    expect(BlogClosingCta).toBe(BlogNewsletter);
  });
});
