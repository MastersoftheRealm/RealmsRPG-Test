import { describe, expect, it } from 'vitest';
import type { UserTechnique } from '@/hooks/use-user-library';
import type { CharacterTechnique } from '@/types';
import { enrichTechniques } from './enrich-techniques';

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
