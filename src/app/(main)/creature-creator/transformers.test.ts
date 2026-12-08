import { describe, expect, it } from 'vitest';
import type { UserPower } from '@/hooks/use-user-library';
import type { CodexCreatureFeat } from '@/types/codex';
import {
  displayItemToCreaturePower,
  transformCreatureFeatToDisplayItem,
  transformUserPowerToDisplayItem,
} from './transformers';

function creatureFeat(
  partial: Partial<CodexCreatureFeat> & Pick<CodexCreatureFeat, 'id' | 'name'>,
): CodexCreatureFeat {
  return { description: '', points: 1, ...partial };
}

describe('transformCreatureFeatToDisplayItem mechanic flag', () => {
  it('hides a creature feat only when mechanic is true', () => {
    expect(
      transformCreatureFeatToDisplayItem(
        creatureFeat({ id: '36', name: 'Speedy', mechanic: true }),
      ),
    ).toBeNull();
    expect(
      transformCreatureFeatToDisplayItem(
        creatureFeat({ id: '36', name: 'Speedy', mechanic: false }),
      )?.name,
    ).toBe('Speedy');
    expect(
      transformCreatureFeatToDisplayItem(creatureFeat({ id: '18', name: 'Bounding' }))?.name,
    ).toBe('Bounding');
  });
});

describe('transformUserPowerToDisplayItem variants (86e3kfkc2)', () => {
  it('stores variant chips on the creature power so the row can expand', () => {
    const item = transformUserPowerToDisplayItem(
      {
        id: 'burst',
        docId: 'burst',
        name: 'Burst',
        description: 'Cold.',
        parts: [],
        composition: {
          structure: 'choice',
          variants: [
            { id: 'fire', label: 'Fire', damage: [{ amount: 1, size: 10, type: 'fire' }] },
            { id: 'ice', label: 'Ice', damage: [{ amount: 1, size: 10, type: 'ice' }] },
          ],
        },
      } as UserPower,
      [],
    );
    const power = displayItemToCreaturePower(item);
    expect(power.instanceId).toBeTruthy();
    expect(power.sourceId).toBe('burst');
    expect(power.variantLabel).toMatch(/Choice/);
    expect(power.variantChips?.map((chip) => chip.name)).toEqual(['Fire', 'Ice']);
    expect(power.parts).toEqual([]);
    expect(power.composition?.structure).toBe('choice');
  });

  it('saves parts and composition so a later unmatched row can recompute', () => {
    const item = transformUserPowerToDisplayItem(
      {
        id: 'daze',
        docId: 'daze',
        name: 'Daze',
        description: '',
        parts: [{ id: 339, name: 'Daze', applyDuration: true }],
        actionType: 'quick',
        duration: { type: 'rounds', value: 2 },
        composition: {
          structure: 'modify',
          variants: [{ id: 'extra', label: 'Extra' }],
        },
      } as UserPower,
      [],
    );
    const power = displayItemToCreaturePower(item);
    expect(power.parts).toEqual([{ id: 339, name: 'Daze', applyDuration: true }]);
    expect(power.composition?.structure).toBe('modify');
    expect(power.actionType).toBe('quick');
    expect(power.durationValue).toEqual({ type: 'rounds', value: 2 });
    expect(power.action).toBeTruthy();
    expect(power.duration).toBeTruthy();
  });

  it('shows a partless power as its saved quick action and 2 rounds', () => {
    const item = transformUserPowerToDisplayItem(
      {
        id: 'glance',
        docId: 'glance',
        name: 'Glance',
        parts: [],
        actionType: 'quick',
        duration: { type: 'rounds', value: 2 },
      } as UserPower,
      [],
    );
    expect(item.stats?.find((stat) => stat.label === 'Action')?.value).toBe('Quick action');
    expect(item.details?.find((detail) => detail.label === 'Duration')?.value).toBe('2 Rounds');
  });
});
