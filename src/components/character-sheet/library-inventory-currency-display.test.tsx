// @vitest-environment happy-dom

import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import type { CoreRulesMap } from '@/types/core-rules';
import type { LibrarySectionProps, SheetLibraryModel } from './library-section';
import { LibraryInventoryPanel } from './library-inventory-panel';

// Knip: reference library-section barrel re-exports from tests (removed batch-22 readFile pins).
// eslint-disable-next-line @typescript-eslint/no-unused-vars -- knip barrel ref
type _LibrarySectionBarrelRefs = [LibrarySectionProps, SheetLibraryModel];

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

describe('sheet Currency grouped thousands (86e3jwn5g)', () => {
  it('formats inventory currency with grouped thousands', () => {
    const rules = {} as Partial<CoreRulesMap>;

    render(
      <LibraryInventoryPanel
        currency={12500}
        rules={rules}
        showLibraryEditControls={false}
        {...emptyRows}
      />,
    );

    const currency = screen.getByLabelText('Currency') as HTMLInputElement;
    expect(currency.value).toBe('12,500');
  });
});
