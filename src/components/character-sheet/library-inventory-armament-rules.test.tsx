// @vitest-environment happy-dom

import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import type { CoreRulesMap } from '@/types/core-rules';
import { LibraryInventoryPanel } from './library-inventory-panel';

const emptyRows = {
  weaponRows: [],
  shieldRows: [],
  armorRows: [],
  equipmentRows: [],
  weaponSort: { col: 'name', dir: 1 as const },
  shieldSort: { col: 'name', dir: 1 as const },
  armorSort: { col: 'name', dir: 1 as const },
  equipmentSort: { col: 'name', dir: 1 as const },
  onWeaponSort: () => {},
  onShieldSort: () => {},
  onArmorSort: () => {},
  onEquipmentSort: () => {},
};

describe('sheet Inventory Armament Proficiency display', () => {
  it('shows core_rules ARMAMENT_PROFICIENCY at martial prof 3, not the repo fallback', () => {
    const rules = {
      ARMAMENT_PROFICIENCY: {
        table: [{ martialProf: 3, armamentMax: 18 }],
      },
    } as Partial<CoreRulesMap>;

    render(
      <LibraryInventoryPanel
        currency={0}
        martialProficiency={3}
        rules={rules}
        showLibraryEditControls={false}
        {...emptyRows}
      />,
    );

    expect(screen.getByText('18 TP')).toBeTruthy();
    expect(screen.queryByText('15 TP')).toBeNull();
  });
});
