// @vitest-environment happy-dom

import type { ImgHTMLAttributes } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import type { Character } from '@/types';
import { CharacterSheetProvider, type CharacterSheetContextValue } from './character-sheet-context';
import { buildReadOnlySheetContextValue } from './read-only-sheet';
import { SheetHeaderIdentity } from './sheet-header-identity';

vi.mock('next/image', () => ({
  default: (props: ImgHTMLAttributes<HTMLImageElement>) => (
    // eslint-disable-next-line @next/next/no-img-element
    <img alt={props.alt ?? ''} src={typeof props.src === 'string' ? props.src : ''} />
  ),
}));

const martialCharacter: Character = {
  id: 'martial-sheet',
  userId: 'owner-user',
  name: 'Warrior Demo',
  level: 1,
  experience: 0,
  abilities: {
    strength: 0,
    vitality: 0,
    agility: 0,
    acuity: 0,
    intelligence: 0,
    charisma: 0,
  },
  skills: [],
  healthPoints: 0,
  energyPoints: 0,
  mart_prof: 0,
  pow_prof: 0,
  archetypeFeats: [],
  feats: [],
  archetype: { id: 'warrior-path', type: 'martial' },
  mart_abil: 'strength',
};

function sheetContext(): CharacterSheetContextValue {
  const base = buildReadOnlySheetContextValue({
    character: martialCharacter,
    skills: [],
    pointBudgets: null,
    enrichedData: null,
    libraryModel: null,
    characterSpeciesSkills: [],
    libraryActiveTab: 'powers',
    setLibraryActiveTab: vi.fn(),
  });
  return { ...base, isOwner: true };
}

describe('SheetHeaderIdentity ability labels', () => {
  it('renders martial ability with formatAbilityLabel (Strength, not strength)', () => {
    render(
      <CharacterSheetProvider value={sheetContext()}>
        <SheetHeaderIdentity
          character={martialCharacter}
          isEditMode
          healthColor="green"
          onNameChange={vi.fn()}
          onExperienceChange={vi.fn()}
          onEditSpecies={vi.fn()}
          onEditArchetype={vi.fn()}
          onPortraitChange={vi.fn()}
        />
      </CharacterSheetProvider>,
    );

    const strengthNode = screen.getByText('Strength');
    expect(strengthNode.tagName).toBe('SPAN');
    expect(strengthNode.className).toContain('text-martial-fg');
    expect(screen.queryByText('strength')).toBeNull();
  });
});
