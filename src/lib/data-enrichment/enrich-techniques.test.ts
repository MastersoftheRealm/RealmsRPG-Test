import { describe, expect, it } from 'vitest';
import type { UserTechnique } from '@/hooks/use-user-library';
import type { CharacterTechnique } from '@/types';
import { enrichItems } from './enrich-items';
import { enrichTechniques } from './enrich-techniques';
import type { CodexEquipmentItem } from './types';

describe('enrichTechniques library id', () => {
  it('uses the official row when the ref id is official and My Library has another row with the same name', () => {
    const user = {
      id: 'u1',
      name: 'Fireball',
      description: 'user-library-technique',
      parts: [],
    } as unknown as UserTechnique;
    const official = {
      id: 't1',
      name: 'Fireball',
      description: 'official-library-technique',
      parts: [],
    } as unknown as UserTechnique;

    const [enriched] = enrichTechniques(
      [{ id: 't1', name: 'Fireball' } as CharacterTechnique],
      [user],
      [],
      [official],
    );

    expect(enriched?.libraryItem?.id).toBe('t1');
    expect(enriched?.description).toBe('official-library-technique');
  });

  it('keeps the user row when both libraries only match by the same name', () => {
    const user = {
      id: 'u1',
      name: 'Fireball',
      description: 'user-library-technique',
      parts: [],
    } as unknown as UserTechnique;
    const official = {
      id: 't1',
      name: 'Fireball',
      description: 'official-library-technique',
      parts: [],
    } as unknown as UserTechnique;

    const [enriched] = enrichTechniques(
      [{ id: 'missing', name: 'Fireball' } as CharacterTechnique],
      [user],
      [],
      [official],
    );

    expect(enriched?.libraryItem?.id).toBe('u1');
    expect(enriched?.description).toBe('user-library-technique');
  });
});

describe('enrichTechniques stored ref id (Remove on name-matched row)', () => {
  it('returns the character stored id when the library row matched by name has a different id', () => {
    const libraryRow = {
      id: 'lib-9',
      name: 'Strike',
      parts: [],
    } as unknown as UserTechnique;

    const [enriched] = enrichTechniques(
      [{ id: 'stored-1', name: 'Strike' } as CharacterTechnique],
      [libraryRow],
    );

    expect(enriched?.libraryItem?.id).toBe('lib-9');
    expect(enriched?.id).toBe('stored-1');
  });
});

describe('enrichItems codex fallback stored ref id', () => {
  it('returns the character stored id when codex equipment matched by name has a different id', () => {
    const codex: CodexEquipmentItem[] = [{ id: 'codex-7', name: 'Strike' } as CodexEquipmentItem];

    const [enriched] = enrichItems([{ id: 'stored-1', name: 'Strike' }], [], 'equipment', codex);

    expect(enriched?.id).toBe('stored-1');
  });
});
