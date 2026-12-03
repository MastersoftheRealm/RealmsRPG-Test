import { describe, expect, it } from 'vitest';
import type { TechniquePart } from '@/hooks/codex-types';
import { PART_IDS } from '@/lib/id-constants';
import { buildOfficialTechniqueRows, officialTechniqueRowColumns } from './official-technique-list';
import { glrSurfaceDetailSections } from '@/lib/chip/list-row-metadata';

const noAttackOnly: TechniquePart[] = [
  {
    id: String(PART_IDS.NO_ATTACK),
    name: 'No Attack',
    description: '',
    category: 'Attack',
    base_en: 0,
    base_tp: 0,
  },
];

describe('official technique list TP and EN columns (TASK-915 PR A)', () => {
  it('shows computed 0 TP and 1 EN for a zero-TP official row', () => {
    const row = buildOfficialTechniqueRows(
      [
        {
          id: 'no-atk',
          docId: 'no-atk',
          name: 'No Attack Only',
          description: '',
          actionType: 'basic',
          parts: [{ id: PART_IDS.NO_ATTACK, name: 'No Attack' }],
        },
      ],
      noAttackOnly,
    )[0]!;

    expect(row.tp).toBe(0);
    expect(row.energy).toBe(1);

    const tpColumn = officialTechniqueRowColumns(row).find(
      (col) => col.key.trim().toLowerCase() === 'tp',
    );
    expect(tpColumn?.value).toBe(0);

    const sheetFacts = glrSurfaceDetailSections('character-sheet-technique-play', {
      trainingPoints: row.tp,
    });
    const names = sheetFacts.flatMap((section) => (section.chips ?? []).map((chip) => chip.name));
    expect(names.some((name) => /training points\s+0/i.test(name))).toBe(true);
  });
});
