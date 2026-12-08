import { describe, expect, it } from 'vitest';
import type { Trait } from '@/types/codex';
import { resolveTraitIds } from './codex-types';

function trait(id: string, name: string): Trait {
  return { id, name, description: name };
}

describe('resolveTraitIds', () => {
  it('resolves a numeric id string to the trait with that id', () => {
    const traits = [trait('11', 'Trait Eleven'), trait('12', 'Trait Twelve')];
    const resolved = resolveTraitIds(['12'], traits);
    expect(resolved).toEqual([trait('12', 'Trait Twelve')]);
  });

  it('keeps a placeholder row when the id is missing', () => {
    const resolved = resolveTraitIds(['99'], [trait('12', 'Trait Twelve')]);
    expect(resolved).toEqual([{ id: '99', name: '99', description: 'Trait not found' }]);
  });
});
