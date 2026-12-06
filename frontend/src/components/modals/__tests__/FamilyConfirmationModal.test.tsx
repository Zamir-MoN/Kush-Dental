import { render, screen, fireEvent } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { describe, it, expect, vi } from 'vitest';
import { FamilyConfirmationModal } from '../FamilyConfirmationModal';
import type { FamilyConfirmationData } from '../FamilyConfirmationModal';

describe('FamilyConfirmationModal', () => {
  const sampleData: FamilyConfirmationData = {
    targetType: 'lead',
    targetId: 'lead-123',
    familyHeadName: 'XYZ (Father)',
    patientName: 'ABC (Son)',
    phone: '1234567891',
    familyId: 'fam-uuid-456',
  };

  it('renders modal with correct family details when isOpen is true', () => {
    render(
      <FamilyConfirmationModal
        isOpen={true}
        data={sampleData}
        isSubmitting={false}
        error={null}
        onConfirm={vi.fn()}
        onCancel={vi.fn()}
      />
    );

    expect(screen.getByText('Existing Family Found')).toBeInTheDocument();
    expect(screen.getAllByText('XYZ (Father)').length).toBeGreaterThan(0);
    expect(screen.getAllByText('ABC (Son)').length).toBeGreaterThan(0);
    expect(screen.getAllByText('1234567891').length).toBeGreaterThan(0);
    expect(screen.getByText(/Do you want to add/i)).toBeInTheDocument();
    expect(screen.getByText(/'s existing family\?/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Yes, Add to Existing Family/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Cancel \/ Review/i })).toBeInTheDocument();
  });

  it('does not render when isOpen is false', () => {
    const { container } = render(
      <FamilyConfirmationModal
        isOpen={false}
        data={sampleData}
        isSubmitting={false}
        error={null}
        onConfirm={vi.fn()}
        onCancel={vi.fn()}
      />
    );

    expect(container).toBeEmptyDOMElement();
  });

  it('calls onConfirm when confirm button is clicked', () => {
    const onConfirmMock = vi.fn();
    render(
      <FamilyConfirmationModal
        isOpen={true}
        data={sampleData}
        isSubmitting={false}
        error={null}
        onConfirm={onConfirmMock}
        onCancel={vi.fn()}
      />
    );

    const confirmBtn = screen.getByRole('button', { name: /Yes, Add to Existing Family/i });
    fireEvent.click(confirmBtn);

    expect(onConfirmMock).toHaveBeenCalledTimes(1);
  });

  it('calls onCancel when cancel button is clicked', () => {
    const onCancelMock = vi.fn();
    render(
      <FamilyConfirmationModal
        isOpen={true}
        data={sampleData}
        isSubmitting={false}
        error={null}
        onConfirm={vi.fn()}
        onCancel={onCancelMock}
      />
    );

    const cancelBtn = screen.getByRole('button', { name: /Cancel \/ Review/i });
    fireEvent.click(cancelBtn);

    expect(onCancelMock).toHaveBeenCalledTimes(1);
  });

  it('shows loading spinner and disables buttons when isSubmitting is true', () => {
    render(
      <FamilyConfirmationModal
        isOpen={true}
        data={sampleData}
        isSubmitting={true}
        error={null}
        onConfirm={vi.fn()}
        onCancel={vi.fn()}
      />
    );

    expect(screen.getByText(/Adding to Family\.\.\./i)).toBeInTheDocument();
    const buttons = screen.getAllByRole('button');
    buttons.forEach((btn) => {
      expect(btn).toBeDisabled();
    });
  });

  it('displays error message when error is provided', () => {
    render(
      <FamilyConfirmationModal
        isOpen={true}
        data={sampleData}
        isSubmitting={false}
        error="Conflict: Another staff member just modified this family."
        onConfirm={vi.fn()}
        onCancel={vi.fn()}
      />
    );

    expect(screen.getByText('Conflict: Another staff member just modified this family.')).toBeInTheDocument();
  });
});
