/** @vitest-environment happy-dom */
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { EncounterPageHeader } from './EncounterPageHeader';

const authState = vi.hoisted(() => ({
  user: null as { id: string } | null,
  initialized: true,
}));

vi.mock('@/hooks', () => ({
  useAuth: () => ({
    user: authState.user,
    initialized: authState.initialized,
  }),
}));

vi.mock('next/link', () => ({
  default: ({ children, href }: { children: React.ReactNode; href: string }) => (
    <a href={href}>{children}</a>
  ),
}));

const baseProps = {
  encounterId: 'local-encounter-1',
  encounterType: 'Combat' as const,
  name: 'Test encounter',
  isEditingName: false,
  nameInput: 'Test encounter',
  onNameInputChange: () => undefined,
  onStartEditingName: () => undefined,
  onCommitName: () => undefined,
  onCancelEdit: () => undefined,
  isSaving: false,
  hasUnsavedChanges: false,
};

/**
 * Repro (86e3jrra6): signed-out guest encounters persist in localStorage but the
 * encounter header still showed "Saved to cloud".
 */
describe('EncounterPageHeader guest save status (86e3jrra6)', () => {
  it('shows Saved locally when persistence is guest localStorage', () => {
    authState.user = null;
    authState.initialized = true;

    render(<EncounterPageHeader {...baseProps} />);

    expect(screen.getByText('Saved locally')).toBeTruthy();
  });

  it('shows Saved to cloud when a signed-in user saves to account storage', () => {
    authState.user = { id: 'user-1' };
    authState.initialized = true;

    render(<EncounterPageHeader {...baseProps} encounterId="cloud-encounter-1" />);

    expect(screen.getByText('Saved to cloud')).toBeTruthy();
  });

  it('shows Saved locally for a signed-in leftover local- encounter', () => {
    authState.user = { id: 'user-1' };
    authState.initialized = true;

    render(<EncounterPageHeader {...baseProps} encounterId="local-leftover-1" />);

    expect(screen.getByText('Saved locally')).toBeTruthy();
    expect(screen.queryByText('Saved to cloud')).toBeNull();
  });
});
