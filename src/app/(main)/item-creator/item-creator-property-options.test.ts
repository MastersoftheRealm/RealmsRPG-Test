import { describe, expect, it } from 'vitest';
import {
  ADD_PROPERTY_SHIELD_DISABLED_REASON,
  addPropertyDisabledReason,
  findAddableItemProperty,
  propertyOptionsForCard,
  selectedPropertiesForArmament,
} from './item-creator-property-options';

const properties = [
  { id: 1, name: 'Critical Range' },
  { id: 2, name: 'Finesse' },
  { id: 3, name: 'Vicious' },
];

describe('property dropdown excludes used properties (86e3jww87)', () => {
  it('hides a property that another card already uses', () => {
    const options = propertyOptionsForCard(properties, 2, [1]);
    expect(options.map((property) => property.name)).toEqual(['Finesse', 'Vicious']);
  });

  it('keeps the current property when another card has the same one', () => {
    const options = propertyOptionsForCard(properties, 1, [1]);
    expect(options.map((property) => property.id)).toEqual([1, 2, 3]);
  });

  it('still lists every property on the first card', () => {
    const options = propertyOptionsForCard(properties, 1, []);
    expect(options).toHaveLength(3);
  });
});

describe('Add Property stops when every property is used (86e3jww88)', () => {
  const catalog = [
    { id: 9001, name: 'Critical Range', type: 'weapon' },
    { id: 9002, name: 'Finesse', type: 'weapon' },
  ];

  it('returns the next unused property', () => {
    expect(findAddableItemProperty(catalog, 'Weapon', [9001])?.name).toBe('Finesse');
  });

  it('returns null instead of repeating Critical Range once all properties are used', () => {
    expect(findAddableItemProperty(catalog, 'Weapon', [9001, '9002'])).toBeNull();
    expect(findAddableItemProperty(catalog, 'Weapon', ['9001', 9002])).toBeNull();
  });
});

describe('armament type switch keeps weapon properties (86e3jww8e)', () => {
  const graze = {
    property: { id: 28, name: 'Graze', type: 'weapon' as const },
    op_1_lvl: 2,
  };
  const plated = {
    property: { id: 19, name: 'Bludgeoning Vulnerability', type: 'armor' as const },
    op_1_lvl: 0,
  };

  it('hides a weapon property on armor without removing it from the stored list', () => {
    const stored = [graze, plated];
    expect(selectedPropertiesForArmament(stored, 'Armor')).toEqual([plated]);
    expect(selectedPropertiesForArmament(stored, 'Weapon')).toEqual([graze]);
    expect(stored).toEqual([graze, plated]);
  });
});

describe('Add Property on shields (86e3jpr0m)', () => {
  it('always disables with shield-specific copy', () => {
    const catalog = [{ id: 39, name: 'Shield Amount', type: 'shield' }];
    expect(addPropertyDisabledReason(catalog, 'Shield', [])).toBe(
      ADD_PROPERTY_SHIELD_DISABLED_REASON,
    );
  });
});
