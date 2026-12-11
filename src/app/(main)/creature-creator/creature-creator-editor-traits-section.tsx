/**
 * Creature Creator — resistances, weaknesses, immunities, condition immunities, languages (TASK-610)
 */

'use client';

import { useState } from 'react';
import { Button, Input } from '@/components/ui';
import { CollapsibleSection } from '@/components/creator';
import { CONDITIONS } from '@/lib/game/creator-constants';
import { DAMAGE_TYPES } from './creature-creator-constants';
import { takenDamageModifiers } from './creature-damage-modifiers';
import { ChipList, AddItemDropdown } from './CreatureCreatorHelpers';
import { appendCreatureLanguage } from './creature-trait-labels';
import type { CreatureCreatorEditorProps } from './creature-creator-editor';

type TraitsSectionProps = Pick<
  CreatureCreatorEditorProps,
  'creature' | 'stats' | 'addToArray' | 'removeFromArray'
>;

export function CreatureCreatorEditorTraitsSection({
  creature,
  stats,
  addToArray,
  removeFromArray,
}: TraitsSectionProps) {
  const [newLanguage, setNewLanguage] = useState('');
  const takenDamageTypes = takenDamageModifiers(creature);

  const addLanguage = () => {
    const next = appendCreatureLanguage(creature.languages, newLanguage);
    if (!next) return;
    const added = next[next.length - 1];
    if (added) addToArray('languages', added);
    setNewLanguage('');
  };

  const traitChipCount =
    creature.resistances.length +
    creature.weaknesses.length +
    creature.immunities.length +
    creature.conditionImmunities.length +
    creature.languages.length;

  return (
    <CollapsibleSection
      title="Traits & languages"
      subtitle="Damage modifiers, condition immunities, and spoken languages"
      itemCount={traitChipCount}
      collapsedSummary={
        traitChipCount > 0 ? `${traitChipCount} entries` : 'Resistances, conditions, languages'
      }
    >
      <div className="space-y-4">
        <section>
          <h3 className="mb-1 font-bold text-primary-fg">Resistances, weaknesses & immunities</h3>
          <p className="mb-3 text-sm text-text-muted">
            Each type costs feat points as shown. Resistances and immunities cost points; weaknesses
            grant points.
          </p>
          <div className="grid gap-4 md:grid-cols-3">
            <div>
              <label className="mb-2 block text-sm font-medium text-text-secondary">
                Resistances{' '}
                <span className="font-normal text-primary-link-fg">
                  (+{stats.resistanceFeatCost} pt each)
                </span>
              </label>
              <ChipList
                items={creature.resistances}
                onRemove={(item) => removeFromArray('resistances', item)}
                color="bg-success-light text-success-fg"
                costLabel={() => `+${stats.resistanceFeatCost} pt`}
                removeLabel={(item) => `Remove ${item} resistance`}
              />
              <AddItemDropdown
                options={DAMAGE_TYPES}
                selectedItems={takenDamageTypes}
                onAdd={(item) => addToArray('resistances', item)}
                placeholder="Add resistance..."
                costForOption={() => stats.resistanceFeatCost}
              />
            </div>
            <div>
              <label className="mb-2 block text-sm font-medium text-text-secondary">
                Weaknesses{' '}
                <span className="font-normal text-primary-link-fg">
                  ({stats.weaknessFeatCost} pt each)
                </span>
              </label>
              <ChipList
                items={creature.weaknesses}
                onRemove={(item) => removeFromArray('weaknesses', item)}
                color="bg-danger-light text-danger-fg"
                costLabel={() => `${stats.weaknessFeatCost} pt`}
                removeLabel={(item) => `Remove ${item} weakness`}
              />
              <AddItemDropdown
                options={DAMAGE_TYPES}
                selectedItems={takenDamageTypes}
                onAdd={(item) => addToArray('weaknesses', item)}
                placeholder="Add weakness..."
                costForOption={() => stats.weaknessFeatCost}
              />
            </div>
            <div>
              <label className="mb-2 block text-sm font-medium text-text-secondary">
                Immunities{' '}
                <span className="font-normal text-primary-link-fg">
                  (+{stats.immunityFeatCost} pt each)
                </span>
              </label>
              <ChipList
                items={creature.immunities}
                onRemove={(item) => removeFromArray('immunities', item)}
                color="bg-info-light text-info-fg"
                costLabel={() => `+${stats.immunityFeatCost} pt`}
                removeLabel={(item) => `Remove ${item} immunity`}
              />
              <AddItemDropdown
                options={DAMAGE_TYPES}
                selectedItems={takenDamageTypes}
                onAdd={(item) => addToArray('immunities', item)}
                placeholder="Add immunity..."
                costForOption={() => stats.immunityFeatCost}
              />
            </div>
          </div>
        </section>

        <section className="space-y-2 border-t border-border-light pt-4">
          <h3 className="font-bold text-primary-fg">
            Condition immunities{' '}
            <span className="text-sm font-normal text-primary-link-fg">
              (+{stats.conditionImmunityFeatCost} pt each)
            </span>
          </h3>
          <ChipList
            items={creature.conditionImmunities}
            onRemove={(item) => removeFromArray('conditionImmunities', item)}
            color="bg-info-light text-info-fg"
            costLabel={() => `+${stats.conditionImmunityFeatCost} pt`}
            removeLabel={(item) => `Remove ${item} condition immunity`}
          />
          <AddItemDropdown
            options={CONDITIONS}
            selectedItems={creature.conditionImmunities}
            onAdd={(item) => addToArray('conditionImmunities', item)}
            placeholder="Add condition immunity..."
            costForOption={() => stats.conditionImmunityFeatCost}
          />
        </section>

        <section className="space-y-2 border-t border-border-light pt-4">
          <h3 className="font-bold text-primary-fg">Languages</h3>
          <ChipList
            items={creature.languages}
            onRemove={(item) => removeFromArray('languages', item)}
            color="bg-info-light text-info-fg"
            removeLabel={(item) => `Remove ${item} language`}
          />
          <div className="flex gap-2">
            <Input
              type="text"
              value={newLanguage}
              onChange={(e) => setNewLanguage(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && addLanguage()}
              placeholder="Enter language..."
              className="flex-1"
            />
            <Button onClick={addLanguage} disabled={!newLanguage.trim()} size="sm">
              Add
            </Button>
          </div>
        </section>
      </div>
    </CollapsibleSection>
  );
}
