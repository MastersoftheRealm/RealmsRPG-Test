// @vitest-environment happy-dom

import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { EmpoweredSectionCosts } from './empowered-technique-cost-derivation';
import { EmpoweredTechniqueEditorActionProfile } from './empowered-technique-editor-action-profile';
import { EmpoweredTechniqueEditorPowerDamage } from './empowered-technique-editor-power-damage';
import { EmpoweredTechniqueEditorPowerParts } from './empowered-technique-editor-power-parts';
import { EmpoweredTechniqueEditorTechniqueParts } from './empowered-technique-editor-technique-parts';

const noop = () => {};

const sectionCosts: EmpoweredSectionCosts = {
  action: { energyRaw: 0, totalTP: 0 },
  weapon: { energyRaw: 0, totalTP: 0 },
  range: { energyRaw: 0, totalTP: 0 },
  area: { energyRaw: 0, totalTP: 0 },
  duration: { energyRaw: 0, totalTP: 0 },
  powerDamage: { energyRaw: 0, totalTP: 0 },
  powerParts: { energyRaw: 0, totalTP: 0 },
  powerMechanics: { energyRaw: 0, totalTP: 0 },
  techniqueParts: { energyRaw: 0, totalTP: 0 },
  techniqueDamage: { energyRaw: 0, totalTP: 0 },
};

function expectActionsOnOwnRow(container: HTMLElement): void {
  const slots = container.querySelectorAll('[class*="max-lg:order-last"]');
  expect(slots.length).toBeGreaterThan(0);
}

describe('empowered technique section header layout (86e3jxfcb)', () => {
  it('places rightSlot actions on their own row below lg', () => {
    expectActionsOnOwnRow(
      render(
        <EmpoweredTechniqueEditorActionProfile
          actionDisplay="Standard"
          actionType="action"
          onActionTypeChange={noop}
          isReaction={false}
          onIsReactionChange={noop}
          attackMode="weapon"
          onAttackModeChange={noop}
          sectionCosts={sectionCosts}
        />,
      ).container,
    );

    expectActionsOnOwnRow(
      render(
        <EmpoweredTechniqueEditorPowerDamage
          powerDamages={[{ amount: 0, size: 6, type: 'none', applyDuration: false }]}
          onPowerDamagesChange={noop}
          powerDamageSummary="None"
          sectionCosts={sectionCosts}
          partsDb={[]}
        />,
      ).container,
    );

    expectActionsOnOwnRow(
      render(
        <EmpoweredTechniqueEditorPowerParts
          selectedPowerParts={[]}
          nonMechanicPowerParts={[]}
          onAddPowerPart={noop}
          onRemovePowerPart={noop}
          onUpdatePowerPart={noop}
          selectedPowerAdvancedParts={[]}
          powerMechanicsForList={[]}
          onAddPowerMechanicPart={noop}
          onRemovePowerAdvancedPart={noop}
          onUpdatePowerAdvancedPart={noop}
          sectionCosts={sectionCosts}
        />,
      ).container,
    );

    expectActionsOnOwnRow(
      render(
        <EmpoweredTechniqueEditorTechniqueParts
          selectedTechniqueParts={[]}
          nonMechanicTechniqueParts={[]}
          onAddTechniquePart={noop}
          onRemoveTechniquePart={noop}
          onUpdateTechniquePart={noop}
          techniqueDamage={{ amount: 0, size: 6 }}
          onTechniqueDamageChange={noop}
          techniqueDamageSummary="None"
          sectionCosts={sectionCosts}
          attackMode="weapon"
        />,
      ).container,
    );
  });
});
