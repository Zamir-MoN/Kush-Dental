import { render, screen } from '@testing-library/react';
import { BrowserRouter } from 'react-router-dom';
import { vi, describe, test, expect } from 'vitest';
import { BlogCreate } from '../BlogCreate';
import { useAuth } from '../../../context/AuthContext';

vi.mock('gsap', () => ({
  default: {
    registerPlugin: vi.fn(),
  },
  gsap: {
    registerPlugin: vi.fn(),
  },
}));

vi.mock('gsap/ScrollTrigger', () => ({
  ScrollTrigger: vi.fn(),
}));

vi.mock('../../../lib/apiClient', () => ({
  apiClient: vi.fn()
}));

vi.mock('../../../context/AuthContext', () => ({
  useAuth: vi.fn()
}));

vi.mock('../../../components/journal/RichTextEditor', () => ({
  RichTextEditor: () => <div data-testid="rich-text-editor" />
}));

describe('BlogAIGeneration', () => {
  test('renders BlogCreate and AI buttons for DOCTOR', () => {
    vi.mocked(useAuth).mockReturnValue({
      user: { id: '1', email: 'doctor@kushdental.com', role: 'DOCTOR' },
      login: vi.fn(),
      logout: vi.fn(),
      isLoading: false,
      isAuthenticated: true,
      setAuthenticatedUser: vi.fn()
    });

    render(
      <BrowserRouter>
        <BlogCreate />
      </BrowserRouter>
    );
    expect(screen.getByText('Create Blog Post')).toBeTruthy();
    expect(screen.getAllByText('Generate with AI').length).toBeGreaterThanOrEqual(1);
  });

  test('renders BlogCreate and AI buttons for STAFF', () => {
    vi.mocked(useAuth).mockReturnValue({
      user: { id: '2', email: 'staff@kushdental.com', role: 'STAFF' },
      login: vi.fn(),
      logout: vi.fn(),
      isLoading: false,
      isAuthenticated: true,
      setAuthenticatedUser: vi.fn()
    });

    render(
      <BrowserRouter>
        <BlogCreate />
      </BrowserRouter>
    );
    expect(screen.getByText('Create Blog Post')).toBeTruthy();
    expect(screen.getAllByText('Generate with AI').length).toBeGreaterThanOrEqual(1);
  });
});
