/** @vitest-environment happy-dom */
import React from 'react';
import { act, renderHook } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, expect, it, vi } from 'vitest';
import type { ItemProperty } from '@/hooks';
import { emptyItemCreatorFormState, type ItemCreatorFormState } from './item-creator-bootstrap';
import { useItemCreatorWorkspace } from './use-item-creator-workspace';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: vi.fn() }),
}));

vi.mock('@/components/ui', () => ({
  useToast: () => ({ showToast: vi.fn() }),
}));

vi.mock('@/hooks/use-admin', () => ({
  useAdmin: () => ({ isAdmin: false }),
}));

vi.mock('@/stores/auth-store', () => ({
  useAuthStore: () => ({ user: { uid: 'user-1' } }),
}));

vi.mock('@/services/library-service', () => ({
  saveToLibrary: vi.fn(async () => 'saved-1'),
  saveToOfficialLibrary: vi.fn(),
  findLibraryItemsByName: vi.fn(async () => []),
  findOfficialLibraryItemByName: vi.fn(),
}));

const itemProperties = [] as ItemProperty[];

function filledShieldFormState(): ItemCreatorFormState {
  const base = emptyItemCreatorFormState();
  return {
    ...base,
    name: 'QA Shield',
    description: 'Filled shield draft',
    armamentType: 'Shield',
    selectedProperties: [],
    damage: { amount: 2, size: 6, type: 'piercing' },
    isTwoHanded: true,
    rangeType: 'ranged',
    rangeSpaces: 3,
    attackAbility: 'agility',
    damageReduction: 5,
    agilityReduction: 2,
    criticalRangeIncrease: 1,
    shieldDR: { amount: 2, size: 8 },
    hasShieldDamage: true,
    shieldDamage: { amount: 3, size: 6 },
    abilityRequirement: { id: 6, name: 'Weapon Strength Requirement', level: 2 },
    imageId: 'img-1',
    imageUrl: 'https://example.test/shield.png',
  };
}

function wrapper(queryClient: QueryClient) {
  return function Wrapper({ children }: { children: React.ReactNode }) {
    return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
  };
}

describe('useItemCreatorWorkspace handleReset (VC103-01)', () => {
  it('clears a filled shield form to empty weapon defaults', () => {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const { result } = renderHook(
      () =>
        useItemCreatorWorkspace({
          initialFormState: filledShieldFormState(),
          editItemId: null,
          editReplacesDraft: false,
          requestedType: null,
          itemProperties,
          closeLoadModal: () => {},
        }),
      { wrapper: wrapper(queryClient) },
    );

    act(() => {
      result.current.handleReset();
    });

    expect(result.current.name).toBe('');
    expect(result.current.description).toBe('');
    expect(result.current.armamentType).toBe('Weapon');
    expect(result.current.selectedProperties).toEqual([]);
    expect(result.current.damage).toEqual({ amount: 1, size: 4, type: 'slashing' });
    expect(result.current.isTwoHanded).toBe(false);
    expect(result.current.rangeType).toBe('melee');
    expect(result.current.rangeSpaces).toBe(0);
    expect(result.current.attackAbility).toBe('strength');
    expect(result.current.damageReduction).toBe(0);
    expect(result.current.agilityReduction).toBe(0);
    expect(result.current.criticalRangeIncrease).toBe(0);
    expect(result.current.shieldDR).toEqual({ amount: 1, size: 4 });
    expect(result.current.hasShieldDamage).toBe(false);
    expect(result.current.shieldDamage).toEqual({ amount: 1, size: 4 });
    expect(result.current.abilityRequirement).toBeNull();
    expect(result.current.imageId).toBeNull();
    expect(result.current.imageUrl).toBeNull();
  });
});

describe('changeArmamentType keeps stored properties (86e3jww8e)', () => {
  const graze = {
    property: { id: '28', name: 'Graze', type: 'weapon' as const, description: '' },
    op_1_lvl: 2,
  };
  const plated = {
    property: {
      id: '19',
      name: 'Bludgeoning Vulnerability',
      type: 'armor' as const,
      description: '',
    },
    op_1_lvl: 0,
  };

  function weaponWithMixedProperties(): ItemCreatorFormState {
    const base = emptyItemCreatorFormState();
    return {
      ...base,
      armamentType: 'Weapon',
      selectedProperties: [graze, plated],
    };
  }

  it('shows weapon properties again after switching to armor and back to weapon', () => {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const { result } = renderHook(
      () =>
        useItemCreatorWorkspace({
          initialFormState: weaponWithMixedProperties(),
          editItemId: null,
          editReplacesDraft: false,
          requestedType: null,
          itemProperties: [],
          closeLoadModal: () => {},
        }),
      { wrapper: wrapper(queryClient) },
    );

    expect(result.current.selectedProperties.map((p) => p.property.name)).toEqual(['Graze']);

    act(() => {
      result.current.changeArmamentType('Armor');
    });
    expect(result.current.selectedProperties.map((p) => p.property.name)).toEqual([
      'Bludgeoning Vulnerability',
    ]);

    act(() => {
      result.current.changeArmamentType('Weapon');
    });
    expect(result.current.selectedProperties.map((p) => p.property.name)).toEqual(['Graze']);
  });
});
