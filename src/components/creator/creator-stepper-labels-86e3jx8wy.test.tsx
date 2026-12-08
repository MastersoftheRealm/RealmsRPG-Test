import { readFileSync } from 'node:fs';
import path from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { AbilityScoreEditor } from '@/components/creator/ability-score-editor';

const root = path.join(import.meta.dirname, '..');

describe('creator stepper and load-modal labels (86e3jx8wy)', () => {
  it('ValueStepper derives ± titles from label when titles are omitted', () => {
    const source = readFileSync(path.join(root, 'patterns/select/value-stepper.tsx'), 'utf8');
    expect(source).toContain('stepperTitlesFromLabel');
    expect(source).toContain('Decrease ${subject}');
    expect(source).toContain('Increase ${subject}');
  });

  it('GridListRow selection toggle names the item for load/add modals', () => {
    const collapsed = readFileSync(
      path.join(root, 'patterns/list/grid-list-row-collapsed.tsx'),
      'utf8',
    );
    expect(collapsed).toContain('gridListRowSelectionLabel');
    expect(collapsed).toContain('Deselect ${itemName}');
    expect(collapsed).toContain('Select ${itemName}');
  });

  it('ability score editor steppers include the ability name', () => {
    const abilities = {
      strength: 1,
      vitality: 1,
      agility: 1,
      acuity: 1,
      intelligence: 1,
      charisma: 1,
    };
    const html = renderToStaticMarkup(
      <AbilityScoreEditor abilities={abilities} totalPoints={10} onAbilityChange={() => {}} />,
    );
    for (const name of ['Strength', 'Vitality', 'Agility', 'Acuity', 'Intelligence', 'Charisma']) {
      expect(html).toContain(`Decrease ${name} ability score`);
      expect(html).toContain(`Increase ${name} ability score`);
    }
  });
});
