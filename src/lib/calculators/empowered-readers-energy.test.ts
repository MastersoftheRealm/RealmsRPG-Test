import { describe, expect, it } from 'vitest';
import type { PowerPart, TechniquePart } from '@/hooks/codex-types';
import { buildEmpoweredPowerSelectableItem } from '@/hooks/add-library-item/build-empowered-selectable-item';
import { enrichTechniques } from '@/lib/data-enrichment/enrich-techniques';
import { buildOfficialTechniqueRows } from '@/lib/library/official-technique-list';
import { buildEmpoweredTechniqueSelectableItems } from '@/app/(main)/creature-creator/creature-creator-library-selectables';
import type { UserTechnique } from '@/hooks/use-user-library';
import type { LibraryTechnique } from '@/types/library';

function powerPart(partial: Partial<PowerPart> & Pick<PowerPart, 'id' | 'name'>): PowerPart {
  return {
    description: partial.name,
    category: 'Test',
    mechanic: false,
    base_en: partial.base_en ?? 4,
    base_tp: 0,
    percentage: false,
    duration: false,
    ...partial,
  };
}

function techniquePart(
  partial: Partial<TechniquePart> & Pick<TechniquePart, 'id' | 'name'>,
): TechniquePart {
  return {
    description: partial.name,
    category: 'Test',
    base_en: partial.base_en ?? 3,
    base_tp: 0,
    mechanic: false,
    percentage: false,
    ...partial,
  };
}

const staleRow: UserTechnique & { docId: string } = {
  id: 'et-1',
  docId: 'doc-et-1',
  name: 'Stale Quick',
  empoweredTechnique: true,
  actionType: 'quick',
  totals: { energy: 1, trainingPoints: 0 },
  power: {
    parts: [{ id: '1', name: 'Spark' }],
    mechanics: [],
    damage: [],
  },
  technique: { parts: [{ id: '2', name: 'Strike' }] },
  parts: [],
};

describe('empowered library readers ignore stored totals.energy', () => {
  const powerParts = [powerPart({ id: '1', name: 'Spark' })];
  const techniqueParts = [techniquePart({ id: '2', name: 'Strike' })];

  it('buildEmpoweredPowerSelectableItem recomputes energy', () => {
    const item = buildEmpoweredPowerSelectableItem(staleRow, {
      powerPartsDb: powerParts,
      techniquePartsDb: techniqueParts,
    });
    const energyCol = item.columns?.find((c) => c.key === 'Energy');
    expect(energyCol?.value).not.toBe('1');
    expect(energyCol?.value).not.toBe('0');
  });

  it('enrichTechniques does not fall back to totals.energy', () => {
    const enriched = enrichTechniques(
      [{ id: staleRow.id, name: staleRow.name }],
      [staleRow],
      techniqueParts,
      undefined,
      powerParts,
    );
    expect(enriched[0]?.cost).not.toBe(1);
  });

  it('buildOfficialTechniqueRows empowered mode recomputes', () => {
    const libRow = staleRow as unknown as LibraryTechnique;
    const rows = buildOfficialTechniqueRows([libRow], techniqueParts, 'empowered', powerParts);
    expect(rows[0]?.energy).not.toBe(1);
  });

  it('creature empowered selectables recomputes', () => {
    const rows = buildEmpoweredTechniqueSelectableItems([staleRow], powerParts, techniqueParts);
    const energyCol = rows[0]?.columns?.find((c) => c.key === 'Energy');
    expect(energyCol?.value).not.toBe('1');
    expect((rows[0]?.data as { sourceData?: { energy?: unknown } })?.sourceData?.energy).not.toBe(
      1,
    );
  });

  it('shows dash when codex is empty', () => {
    const item = buildEmpoweredPowerSelectableItem(staleRow, {
      powerPartsDb: [],
      techniquePartsDb: [],
    });
    expect(item.columns?.find((c) => c.key === 'Energy')?.value).toBe('—');
  });
});
