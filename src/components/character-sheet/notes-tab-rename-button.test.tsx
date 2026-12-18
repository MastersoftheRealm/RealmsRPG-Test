// @vitest-environment happy-dom

import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_ABILITIES } from '@/types';
import { NotesTab } from './notes-tab';

vi.mock('@/hooks', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/hooks')>();
  return {
    ...actual,
    useGameRules: () => ({
      rules: { SIZES: { categories: [] } },
    }),
  };
});

describe('notes tab rename control (86e3jw5mb)', () => {
  it('exposes note rename via a focusable Edit name control', () => {
    render(
      <NotesTab
        weight={70}
        height={170}
        appearance=""
        archetypeDesc=""
        notes=""
        abilities={DEFAULT_ABILITIES}
        isEditMode
        namedNotes={[{ id: 'n1', name: 'Quest log', content: 'Find the sigil' }]}
        onUpdateNote={vi.fn()}
      />,
    );

    const editName = screen.getByRole('button', { name: 'Edit name' });
    expect(editName).toBeTruthy();

    fireEvent.click(editName);
    expect(screen.getByDisplayValue('Quest log')).toBeTruthy();
  });
});
