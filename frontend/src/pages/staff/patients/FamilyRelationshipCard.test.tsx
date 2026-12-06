import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import '@testing-library/jest-dom';
import { FamilyRelationshipCard, type FamilyGroup } from './FamilyRelationshipCard';

describe('FamilyRelationshipCard', () => {
  const mockFamily: FamilyGroup = {
    id: 'fam-1',
    canonicalPhone: '+917972837579',
    headPatientId: 'p-head',
    members: [
      {
        id: 'p-head',
        displayId: '1001',
        fullName: 'Prassana',
        phone: '+917972837579',
        isFamilyHead: true,
      },
      {
        id: 'p-member',
        displayId: '1002',
        fullName: 'prassana mother',
        phone: '+917972837579',
        isFamilyHead: false,
      },
    ],
  };

  it('renders family relationship card for a family member with Family Head details', () => {
    const handleNavigate = vi.fn();

    render(
      <FamilyRelationshipCard
        currentPatientId="p-member"
        isFamilyHead={false}
        familyId="fam-1"
        family={mockFamily}
        onNavigateToHead={handleNavigate}
      />
    );

    expect(screen.getByTestId('family-relationship-card')).toBeInTheDocument();
    expect(screen.getByText(/belongs to this family/i)).toBeInTheDocument();
    expect(screen.getByText('Prassana')).toBeInTheDocument();
    expect(screen.getByText(/Family Head/)).toBeInTheDocument();
    expect(screen.getByText('View profile')).toBeInTheDocument();
  });

  it('calls onNavigateToHead with Family Head ID when clicked or Enter key is pressed', () => {
    const handleNavigate = vi.fn();

    render(
      <FamilyRelationshipCard
        currentPatientId="p-member"
        isFamilyHead={false}
        familyId="fam-1"
        family={mockFamily}
        onNavigateToHead={handleNavigate}
      />
    );

    const card = screen.getByTestId('family-relationship-card');
    fireEvent.click(card);
    expect(handleNavigate).toHaveBeenCalledWith('p-head');

    handleNavigate.mockClear();
    fireEvent.keyDown(card, { key: 'Enter' });
    expect(handleNavigate).toHaveBeenCalledWith('p-head');
  });

  it('renders Family Head indicator when current patient is the Family Head', () => {
    const handleNavigate = vi.fn();

    render(
      <FamilyRelationshipCard
        currentPatientId="p-head"
        isFamilyHead={true}
        familyId="fam-1"
        family={mockFamily}
        onNavigateToHead={handleNavigate}
      />
    );

    expect(screen.getByTestId('family-head-indicator')).toBeInTheDocument();
    expect(screen.getByText('Family Head')).toBeInTheDocument();
    expect(screen.queryByTestId('family-relationship-card')).not.toBeInTheDocument();
    expect(screen.queryByText('BELONGS TO THIS FAMILY')).not.toBeInTheDocument();
  });

  it('does not render anything when patient has no family relationship', () => {
    const { container } = render(
      <FamilyRelationshipCard
        currentPatientId="p-solo"
        isFamilyHead={false}
        familyId={null}
        family={null}
      />
    );

    expect(container.firstChild).toBeNull();
  });

  it('handles unresolved/missing Family Head data safely with a neutral fallback', () => {
    const brokenFamily: FamilyGroup = {
      id: 'fam-broken',
      canonicalPhone: '+919999999999',
      headPatientId: 'non-existent',
      members: [],
    };

    render(
      <FamilyRelationshipCard
        currentPatientId="p-orphan"
        isFamilyHead={false}
        familyId="fam-broken"
        family={brokenFamily}
      />
    );

    expect(screen.getByTestId('family-member-fallback')).toBeInTheDocument();
    expect(screen.getByText('Family Member')).toBeInTheDocument();
    expect(screen.getByText('Family record linked')).toBeInTheDocument();
    expect(screen.queryByTestId('family-relationship-card')).not.toBeInTheDocument();
  });

  it('displays loading indicator when family data is loading', () => {
    render(
      <FamilyRelationshipCard
        currentPatientId="p-member"
        isFamilyHead={false}
        familyId="fam-1"
        isLoading={true}
      />
    );

    expect(screen.getByTestId('family-card-loading')).toBeInTheDocument();
    expect(screen.getByText('Loading family...')).toBeInTheDocument();
  });
});
